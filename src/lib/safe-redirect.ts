// Only same-origin relative paths are allowed as post-login destinations, so
// ?next= can't be abused as an open redirect ("//evil.com", "/\\evil.com").
export function safeNextPath(next: unknown, fallback = "/dashboard"): string {
  if (typeof next !== "string" || !next.startsWith("/")) return fallback;
  if (next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
