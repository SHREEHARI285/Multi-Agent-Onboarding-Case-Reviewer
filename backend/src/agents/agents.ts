import type { Agent, Agents } from './agent.interface.ts'
import type { AIProvider } from '../ai/provider.interface.ts'
import type { AgentName } from '../schemas/contracts.ts'
import {
  documentInput, documentOutput, identityInput, identityOutput, riskInput, riskOutput,
  recommendationInput, recommendationOutput
} from '../schemas/contracts.ts'

export function createAgents(provider: AIProvider): Agents {
  function define<N extends AgentName>(
    id: N, goal: string, inputSchema: Agent<N>['inputSchema'], outputSchema: Agent<N>['outputSchema']
  ): Agent<N> {
    return {
      id, goal, inputSchema, outputSchema, capabilities: ['READ_STRUCTURED_INPUT', 'CALL_AI_PROVIDER'],
      execute: (input, context) => provider.evaluate(id, input, context)
    }
  }
  return {
    DOCUMENT_COMPLETENESS: define('DOCUMENT_COMPLETENESS', 'Check required synthetic documents.', documentInput, documentOutput),
    IDENTITY_CONSISTENCY: define('IDENTITY_CONSISTENCY', 'Compare synthetic case claims across documents.', identityInput, identityOutput),
    RISK_INDICATOR: define('RISK_INDICATOR', 'Evaluate explicit demonstration risk policy.', riskInput, riskOutput),
    RECOMMENDATION: define('RECOMMENDATION', 'Summarize validated findings into advisory output.', recommendationInput, recommendationOutput)
  }
}
