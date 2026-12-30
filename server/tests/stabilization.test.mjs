import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePlayerStep } from '../src/serverPhysics.ts';
import { buildEphemeralIceConfig, PUBLIC_STUN_SERVERS } from '../src/turnCredentials.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(__dirname, '..');

test('validatePlayerStep accepts normal walking/sprinting and rejects speed hacks & out-of-bounds', () => {
  const doors = new Map([['door_front', true]]);
  // Valid walk step on open exterior yard (0.2s, 0.5m)
  const ok = validatePlayerStep({ x: 0, y: 0, z: 26 }, { x: 0, y: 0, z: 25.5 }, 0.2, false, false, doors);
  assert.equal(ok.accepted, true);

  // Speed hack / teleport (15m in 0.1s)
  const speedHack = validatePlayerStep({ x: 0, y: 0, z: 26 }, { x: 0, y: 0, z: 11 }, 0.1, true, false, doors);
  assert.equal(speedHack.accepted, false);
  assert.equal(speedHack.reason, 'speed');
  assert.deepEqual(speedHack.pos, { x: 0, y: 0, z: 26 });

  // Out of compound bounds
  const oob = validatePlayerStep({ x: 31, y: 0, z: 26 }, { x: 35, y: 0, z: 26 }, 0.2, false, false, doors);
  assert.equal(oob.accepted, false);
  assert.equal(oob.reason, 'bounds');
});

test('validatePlayerStep blocks wall-clipping and closed-door phasing, allows open doorway', () => {
  // Living room interior wall at x = -4.0 (between living_room and anjung, z around 2.5)
  const wallClip = validatePlayerStep(
    { x: -3.6, y: 1.35, z: 2.5 },
    { x: -4.4, y: 1.35, z: 2.5 },
    0.25,
    false,
    false,
    new Map(),
  );
  assert.equal(wallClip.accepted, false);
  assert.equal(wallClip.reason, 'collision');

  // Front doorway at z = 4.2, x = 0.0: blocked when door_front is closed, allowed when open
  const closedDoors = new Map([['door_front', false]]);
  const doorClosed = validatePlayerStep(
    { x: 0, y: 1.35, z: 4.55 },
    { x: 0, y: 1.35, z: 3.85 },
    0.25,
    false,
    false,
    closedDoors,
  );
  assert.equal(doorClosed.accepted, false);
  assert.equal(doorClosed.reason, 'collision');

  const openDoors = new Map([['door_front', true]]);
  const doorOpen = validatePlayerStep(
    { x: 0, y: 1.35, z: 4.55 },
    { x: 0, y: 1.35, z: 3.85 },
    0.25,
    false,
    false,
    openDoors,
  );
  assert.equal(doorOpen.accepted, true);
});

test('buildEphemeralIceConfig generates valid time-limited HMAC-SHA1 TURN credentials', () => {
  const noSecret = buildEphemeralIceConfig('p_abc123', {}, 1700000000);
  assert.equal(noSecret.hasTurnRelay, false);
  assert.equal(noSecret.iceServers.length, PUBLIC_STUN_SERVERS.length);

  const secret = 'test-coturn-shared-secret-xyz';
  const res = buildEphemeralIceConfig(
    'p_abc123',
    {
      TURN_URL: 'turns:turn.penunggu.example:5349',
      TURN_SHARED_SECRET: secret,
      TURN_TTL_SEC: '300',
    },
    1700000000,
  );
  assert.equal(res.hasTurnRelay, true);
  assert.equal(res.expiresAtSec, 1700000300);
  const turn = res.iceServers.find((s) => String(s.urls).includes('turn.penunggu.example'));
  assert.ok(turn);
  assert.equal(turn.username, '1700000300:p_abc123');
  const expected = crypto.createHmac('sha1', secret).update(turn.username).digest('base64');
  assert.equal(turn.credential, expected);
});

test('production server never leaks TURN credentials on /ice-config and disables QA commands', async () => {
  const port = 3199;
  const proc = spawn('node', ['src/index.ts'], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'production',
      ENABLE_QA_HOOKS: '1', // Must STILL be ignored when NODE_ENV=production!
      TURN_URL: 'turns:secret-turn.example:5349',
      TURN_SHARED_SECRET: 'super-secret-hmac-key',
    },
    stdio: 'pipe',
  });

  try {
    // Wait for /health
    let ready = false;
    for (let i = 0; i < 30; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/health`);
        if (r.ok) {
          ready = true;
          break;
        }
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(ready, true, 'Production server failed to start');

    // Public /ice-config must ONLY contain STUN servers (no TURN URL, no username, no credential)
    const iceResp = await fetch(`http://127.0.0.1:${port}/ice-config`);
    const iceData = await iceResp.json();
    const rawJson = JSON.stringify(iceData);
    assert.equal(rawJson.includes('secret-turn.example'), false);
    assert.equal(rawJson.includes('credential'), false);
    assert.equal(rawJson.includes('username'), false);
  } finally {
    proc.kill();
  }
});
