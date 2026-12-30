/**
 * Only same-site absolute paths survive, so `?next=//evil.test` or a
 * backslash variant cannot bounce a signed-in user to another host.
 */
export function safeNext(value: unknown, fallback = "/app"): string {
  const next = typeof value === "string" ? value.trim() : "";
  if (!next.startsWith("/")) return fallback;
  if (next.startsWith("//")) return fallback;
  if (next.includes("\\")) return fallback;
  return next;
}
