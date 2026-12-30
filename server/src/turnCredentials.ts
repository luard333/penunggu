import crypto from 'node:crypto';
import type { IceServerConfig } from '../../src/net/protocol.ts';

export const PUBLIC_STUN_SERVERS: IceServerConfig[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export interface EphemeralTurnResult {
  iceServers: IceServerConfig[];
  expiresAtSec: number | null;
  hasTurnRelay: boolean;
}

/**
 * Generates Coturn / RFC 8489 compatible time-limited HMAC-SHA1 TURN credentials.
 * Never exposes long-lived static credentials on unauthenticated HTTP endpoints.
 *
 * Env variables:
 *   TURN_URL           - Comma-separated TURN/TURNS URLs (e.g. "turns:turn.example.com:5349")
 *   TURN_SHARED_SECRET - Shared HMAC secret matching Coturn `static-auth-secret`
 *   TURN_TTL_SEC       - Credential lifetime in seconds (default 600s = 10 min, clamped 60..3600)
 */
export function buildEphemeralIceConfig(
  playerId: string,
  env: Record<string, string | undefined> = process.env,
  nowSec = Math.floor(Date.now() / 1000),
): EphemeralTurnResult {
  const servers: IceServerConfig[] = [...PUBLIC_STUN_SERVERS];
  const turnUrls = (env.TURN_URL ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const sharedSecret = (env.TURN_SHARED_SECRET ?? '').trim();

  if (turnUrls.length === 0 || !sharedSecret) {
    return { iceServers: servers, expiresAtSec: null, hasTurnRelay: false };
  }

  const rawTtl = Number(env.TURN_TTL_SEC ?? 600);
  const ttlSec = Math.max(60, Math.min(3600, Number.isFinite(rawTtl) ? Math.floor(rawTtl) : 600));
  const expiresAtSec = nowSec + ttlSec;
  const safeId = playerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'player';
  const username = `${expiresAtSec}:${safeId}`;
  const credential = crypto.createHmac('sha1', sharedSecret).update(username).digest('base64');

  servers.push({
    urls: turnUrls,
    username,
    credential,
  });

  return { iceServers: servers, expiresAtSec, hasTurnRelay: true };
}
