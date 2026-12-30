/**
 * Lightweight per-socket token bucket rate limiter to protect against event spam.
 */
export class SocketRateLimiter {
  private buckets = new Map<string, { tokens: number; lastRefillMs: number }>();

  allow(key: string, maxTokens: number, refillPerSec: number, cost = 1): boolean {
    const now = Date.now();
    let b = this.buckets.get(key);
    if (!b) {
      b = { tokens: maxTokens, lastRefillMs: now };
      this.buckets.set(key, b);
    }
    const elapsedSec = Math.max(0, (now - b.lastRefillMs) / 1000);
    b.tokens = Math.min(maxTokens, b.tokens + elapsedSec * refillPerSec);
    b.lastRefillMs = now;
    if (b.tokens < cost) return false;
    b.tokens -= cost;
    return true;
  }

  clearPrefix(prefix: string): void {
    for (const k of this.buckets.keys()) {
      if (k.startsWith(prefix)) this.buckets.delete(k);
    }
  }
}

export function sanitizeDisplayName(raw: unknown, fallback = 'Investigator'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[^a-zA-Z0-9 _\-'.]/g, '').trim().slice(0, 18);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}
