const WINDOW_MS = 30_000;
const recent = new Map<string, number>();

/**
 * Returns true the first time a notification key is seen inside the window.
 * Guards against duplicate event deliveries sending the same embed twice.
 */
export function claimNotification(key: string): boolean {
  const now = Date.now();

  for (const [entry, sentAt] of recent) {
    if (now - sentAt >= WINDOW_MS) recent.delete(entry);
  }

  const previous = recent.get(key);
  if (previous !== undefined && now - previous < WINDOW_MS) return false;

  recent.set(key, now);
  return true;
}
