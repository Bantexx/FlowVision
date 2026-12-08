export class ApiError extends Error {
  constructor(message: string, public code: string, public dependencies: string[] = []) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function api<T>(path: string, method = 'GET', body?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/projects' + path, {
    method,
    signal,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}))
    throw new ApiError(problem.detail ?? 'Запрос завершился ошибкой (' + response.status + ').',
      problem.code ?? String(response.status), problem.dependencies)
  }
  return response.json()
}
