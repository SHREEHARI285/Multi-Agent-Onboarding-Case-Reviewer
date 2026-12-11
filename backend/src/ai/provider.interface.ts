import type { AgentContext, InputFor, OutputFor } from '../agents/agent.interface.ts'
import type { AgentName } from '../schemas/contracts.ts'

export interface AIProvider {
  evaluate<N extends AgentName>(agent: N, input: InputFor[N], context: AgentContext): Promise<OutputFor<N>>
}
