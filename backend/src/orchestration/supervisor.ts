import { performance } from 'node:perf_hooks'
import { AgentError } from '../agents/agent.interface.ts'
import type { Agent, Agents, InputFor, OutputFor } from '../agents/agent.interface.ts'
import { documentRule, identityRule, recommendationRule, riskRule, specialistsAreClear } from '../agents/demo-policy.ts'
import { ApiError, now } from '../errors.ts'
import type { CaseRepository } from '../repositories/case.repository.ts'
import type { ReviewRepository } from '../repositories/review.repository.ts'
import type { AgentName, AgentOutput, AutonomyMode, DecisionRequest, OnboardingCase } from '../schemas/contracts.ts'
import { agentName, agentOutput, decisionRequest, inputByAgent } from '../schemas/contracts.ts'
import { applyAutonomy } from './workflow-state.ts'
import { defaultTiming, maxAttempts, withTimeout } from './retry-policy.ts'
import type { WorkflowTiming } from './retry-policy.ts'

function validateEvidence(output: AgentOutput, onboardingCase: OnboardingCase) {
  const references = [...output.evidence, ...output.findings.flatMap(finding => finding.evidence)]
  if (references.some(ref => ref.source === 'DOCUMENT' && !onboardingCase.documents.some(doc => doc.id === ref.documentId))) {
    throw new AgentError('INVALID_OUTPUT')
  }
}

function isOutputFor<N extends AgentName>(output: AgentOutput, name: N): output is OutputFor<N> {
  return output.agentName === name
}

function approvalAllowed(onboardingCase: OnboardingCase, timestamp: string) {
  // Check approval eligibility against the source fixture as well as the agent reports.
  const completeness = documentRule({ onboardingCase }, timestamp)
  const identity = identityRule({ onboardingCase, completeness }, timestamp)
  const risk = riskRule({ onboardingCase, completeness, identity }, timestamp)
  return specialistsAreClear({ completeness, identity, risk })
}

export function createSupervisor(
  cases: CaseRepository, reviews: ReviewRepository, agents: Agents, timing: WorkflowTiming = defaultTiming
) {
  async function start(caseId: string, mode: AutonomyMode) {
    const onboardingCase = cases.get(caseId)
    const run = reviews.start(onboardingCase.id, mode)
    const deadline = performance.now() + timing.workflowMs
    const remaining = () => deadline - performance.now()
    const findingIds = new Set<string>()
    const attempted = new Set<AgentName>()
    let failure: AgentError | undefined

    async function step<N extends AgentName>(
      agent: Agent<N>, input: InputFor[N], check?: (output: OutputFor<N>) => void
    ): Promise<OutputFor<N> | undefined> {
      const canonicalInput = inputByAgent[agent.id].safeParse(input)
      const parsed = agent.inputSchema.safeParse(canonicalInput.data)
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        attempted.add(agent.id)
        const execution = reviews.executeStart(run.id, agent.id, attempt, parsed.success ? parsed.data : null)
        let output: OutputFor<N>
        try {
          if (!canonicalInput.success || !parsed.success) throw new AgentError('INVALID_INPUT')
          if (remaining() <= 0) throw new AgentError('TIMEOUT')
          const value = await withTimeout(Math.min(timing.attemptMs, remaining()), signal =>
            agent.execute(parsed.data, { signal, timestamp: now() }))
          const canonical = agentOutput.safeParse(value)
          const result = agent.outputSchema.safeParse(value)
          if (!canonical.success || !result.success || !isOutputFor(canonical.data, agent.id)) throw new AgentError('INVALID_OUTPUT')
          output = canonical.data
          validateEvidence(output, onboardingCase)
          const ids = output.findings.map(item => item.id)
          if (new Set(ids).size !== ids.length || (agent.id !== 'RECOMMENDATION' && ids.some(id => findingIds.has(id)))) {
            throw new AgentError('INVALID_OUTPUT')
          }
          check?.(output)
          if (remaining() <= 0) throw new AgentError('TIMEOUT')
        } catch (error) {
          const classified = error instanceof AgentError ? error : new AgentError('AGENT_FAILURE')
          reviews.executeEnd(run.id, execution, agent.id, attempt, classified.code)
          if (classified.retryable && attempt < maxAttempts && remaining() > 0) {
            reviews.audit.append(run.id, 'AGENT_RETRY_SCHEDULED', { actor: 'SUPERVISOR', agent: agent.id, attempt: attempt + 1 })
            continue
          }
          failure = classified
          return undefined
        }
        reviews.executeEnd(run.id, execution, agent.id, attempt, output)
        for (const finding of output.findings) findingIds.add(finding.id)
        return output
      }
      throw new Error('Agent attempt loop terminated unexpectedly')
    }

    try {
      const completeness = await step(agents.DOCUMENT_COMPLETENESS, { onboardingCase })
      const identity = completeness && await step(agents.IDENTITY_CONSISTENCY, { onboardingCase, completeness })
      const risk = completeness && identity && await step(agents.RISK_INDICATOR, { onboardingCase, completeness, identity })
      const handoff = completeness && identity && risk ? { completeness, identity, risk } : undefined
      const result = handoff && await step(agents.RECOMMENDATION, handoff, output => {
        const expected = recommendationRule(handoff, output.timestamp)
        const cited = new Set(output.supportingFindingIds)
        const evidence = new Set(expected.evidence.map(entry => JSON.stringify(entry)))
        if (output.recommendation !== expected.recommendation ||
          (output.recommendation === 'APPROVE' && !approvalAllowed(onboardingCase, output.timestamp)) ||
          (output.recommendation === 'REJECT' && !onboardingCase.riskIndicators.confirmedProhibitedActivity) ||
          cited.size !== output.supportingFindingIds.length || cited.size !== findingIds.size ||
          [...cited].some(id => !findingIds.has(id)) ||
          output.evidence.length !== evidence.size ||
          new Set(output.evidence.map(entry => JSON.stringify(entry))).size !== evidence.size ||
          output.evidence.some(entry => !evidence.has(JSON.stringify(entry))) ||
          output.findings.length !== expected.findings.length ||
          output.findings.some(item => !expected.findings.some(source => JSON.stringify(source) === JSON.stringify(item)))) {
          throw new AgentError('INVALID_OUTPUT')
        }
      })
      if (!result) {
        for (const name of agentName.options) {
          if (!attempted.has(name)) reviews.executeStart(run.id, name, 1, null, 'DEPENDENCY_UNAVAILABLE')
        }
      }
      const clean = result?.recommendation === 'APPROVE'
      return reviews.route(run.id, applyAutonomy(mode, clean), {
        recommendation: result?.recommendation ?? 'MANUAL_REVIEW',
        finalReason: result?.explanation ?? `Required agent output unavailable (${failure?.code ?? 'INCOMPLETE_WORKFLOW'}). Human review required.`,
        riskLevel: risk?.riskLevel ?? null, finalOutcome: clean && mode === 'HUMAN_REVIEW_ON_EXCEPTION' ? 'APPROVE' : null
      }, !result)
    } catch (error) {
      console.error('BankGuard workflow failure', { runId: run.id, error })
      try {
        reviews.fail(run.id, 'WORKFLOW_FAILURE')
      } catch (persistenceError) {
        console.error('BankGuard could not persist workflow failure', { runId: run.id, error: persistenceError })
      }
      throw new ApiError(500, 'WORKFLOW_FAILURE', 'The review workflow could not be completed.', { reviewId: run.id })
    }
  }

  return { start, decide: (id: string, input: DecisionRequest) => reviews.decide(id, decisionRequest.parse(input)) }
}
