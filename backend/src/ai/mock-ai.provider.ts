import type { AgentContext, InputFor, OutputFor } from '../agents/agent.interface.ts'
import type { AgentName } from '../schemas/contracts.ts'
import { documentRule, identityRule, recommendationRule, riskRule } from '../agents/demo-policy.ts'
import type { AIProvider } from './provider.interface.ts'

const rules: { [N in AgentName]: (input: InputFor[N], timestamp: string) => OutputFor<N> } = {
  DOCUMENT_COMPLETENESS: documentRule, IDENTITY_CONSISTENCY: identityRule,
  RISK_INDICATOR: riskRule, RECOMMENDATION: recommendationRule
}

// Simulated AI. Results depend only on structured inputs and the supplied timestamp.
export class MockAIProvider implements AIProvider {
  async evaluate<N extends AgentName>(agent: N, input: InputFor[N], context: AgentContext): Promise<OutputFor<N>> {
    context.signal.throwIfAborted()
    return rules[agent](input, context.timestamp)
  }
}
