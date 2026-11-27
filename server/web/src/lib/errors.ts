export function errorMessage(error: unknown, fallback = '未知异常'): string {
  if (error instanceof Error && error.message) return error.message
  if (typeof error === 'string' && error) return error
  return fallback
}
