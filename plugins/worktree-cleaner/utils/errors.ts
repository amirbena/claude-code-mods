export function errorText(error: unknown, maxChars: number): string {
  return String(error).slice(0, maxChars)
}
