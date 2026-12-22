export type ApiResult<T> = { success: boolean; data: T; message?: string; meta?: { page: number; limit: number; total: number; pages: number } }

export async function api<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init.headers },
  })
  const result = await response.json().catch(() => ({})) as ApiResult<T>
  if (!response.ok || result.success === false) throw new Error(result.message || `Request failed (${response.status})`)
  return result
}
