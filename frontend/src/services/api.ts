export type ApiResult<T> = { success: boolean; data: T; message?: string; meta?: { page: number; limit: number; total: number; pages: number } }

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

export async function api<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  const response = await fetch(`${apiBaseUrl}/api${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init.headers },
  })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('The API did not return JSON. Check the backend deployment and VITE_API_BASE_URL.')
  }
  const result = await response.json().catch(() => ({})) as ApiResult<T>
  if (!response.ok || result.success !== true) throw new Error(result.message || `Request failed (${response.status})`)
  return result
}
