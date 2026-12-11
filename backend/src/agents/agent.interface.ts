import type { z } from 'zod'
import type { AgentInput, AgentOutput, AgentName } from '../schemas/contracts.ts'

export type InputFor = {
  DOCUMENT_COMPLETENESS: z.infer<typeof import('../schemas/contracts.ts').documentInput>
  IDENTITY_CONSISTENCY: z.infer<typeof import('../schemas/contracts.ts').identityInput>
  RISK_INDICATOR: z.infer<typeof import('../schemas/contracts.ts').riskInput>
  RECOMMENDATION: z.infer<typeof import('../schemas/contracts.ts').recommendationInput>
}
export type OutputFor<N extends AgentName> = Extract<AgentOutput, { agentName: N }>
export type AgentContext = { signal: AbortSignal; timestamp: string }
export interface Agent<N extends AgentName> {
  id: N
  goal: string
  capabilities: readonly ['READ_STRUCTURED_INPUT', 'CALL_AI_PROVIDER']
  inputSchema: z.ZodType<InputFor[N]>
  outputSchema: z.ZodType<OutputFor<N>>
  execute(input: InputFor[N], context: AgentContext): Promise<OutputFor<N>>
}
export type Agents = { [N in AgentName]: Agent<N> }
export type Rule<I extends AgentInput, O extends AgentOutput> = (input: I, timestamp: string) => O

// Only explicitly classified failures can be retried.
export class AgentError extends Error {
  readonly code: 'TRANSIENT_PROVIDER' | 'TIMEOUT' | 'INVALID_INPUT' | 'INVALID_OUTPUT' | 'AGENT_FAILURE'
  constructor(code: AgentError['code']) {
    super(code)
    this.code = code
  }
  get retryable() {
    return this.code === 'TRANSIENT_PROVIDER' || this.code === 'TIMEOUT'
  }
}
