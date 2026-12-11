import { useEffect, useState } from 'react'
import { messageOf } from './api'

type Resource<T> = { value?: T; error?: string }

export function useResource<T>(id: string | undefined, get: (id: string, signal: AbortSignal) => Promise<T>, cached?: T) {
  const [result, setResult] = useState<{ id: string; state: Resource<T> }>({ id: '', state: {} })
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!id || cached) return
    const controller = new AbortController()
    get(id, controller.signal).then(
      value => { if (!controller.signal.aborted) setResult({ id, state: { value } }) },
      error => { if (!controller.signal.aborted) setResult({ id, state: { error: messageOf(error) } }) }
    )
    return () => controller.abort()
  }, [id, get, attempt, cached])
  const state = cached ? { value: cached } : result.id === id ? result.state : {}
  return {
    ...state, retry: () => { setResult({ id: '', state: {} }); retry(count => count + 1) }
  }
}
