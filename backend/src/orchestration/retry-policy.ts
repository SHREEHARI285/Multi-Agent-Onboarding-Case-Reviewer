import { AgentError } from '../agents/agent.interface.ts'

export const maxAttempts = 2
export const defaultTiming = { attemptMs: 1000, workflowMs: 10000 }
export type WorkflowTiming = typeof defaultTiming

export async function withTimeout<T>(ms: number, operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const error = new AgentError('TIMEOUT')
          reject(error)
          controller.abort(error)
        }, ms)
      }),
      Promise.resolve().then(() => operation(controller.signal))
    ])
  } finally {
    clearTimeout(timer)
  }
}
