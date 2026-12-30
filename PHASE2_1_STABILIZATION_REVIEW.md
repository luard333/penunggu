# PENUNGGU — Phase 2.1 Stabilization Patch Review

**Date:** 2026-12-30  
**Scope:** Focused pre-Phase-3 stabilization patch addressing all 10 audited source-code, voice, security, physics, character, and testing issues without adding new maps or ghost species.

---

## 1. Summary of All 10 Fixes

| # | Issue Audited | Fix Implemented | Primary Files |
|---|---|---|---|
| **1** | Input analysis coupled to outgoing track disable (broke VAD) | Separated raw mic `localSource -> localAnalyser` (always live) from gated outgoing WebRTC bus `localSource -> txGateGain -> txDest`; VAD activates cleanly while TX gate starts closed | `src/audio/voiceChat.ts` |
| **2** | Mic test could transmit private audio to teammates | `setMicTest(true)` forces `txGateGain = 0` & `activeChannel = 'none'`, routing audio strictly to isolated `localTestGain -> ctx.destination` | `src/audio/voiceChat.ts` |
| **3** | Outgoing audio not immediately muted on focus loss / exit / disable | Added `setFocusMuted()` wired to `visibilitychange` + `window.blur`/`focus`, plus `beforeunload` & room-exit `voice.shutdown()` clearing PTT and zeroing `txGateGain` immediately | `src/audio/voiceChat.ts`, `src/game/gameApp.ts` |
| **4** | Dead-player voice only muted at receiver volume | Enforced transport-level peer isolation (`syncPeerRoster` tears down WebRTC peers between living and dead players) AND server-side signaling block (`rtc_offer`/`rtc_answer`/`rtc_ice` dropped if `sender.alive !== target.alive`) | `src/audio/voiceChat.ts`, `server/src/index.ts`, `src/game/gameApp.ts` |
| **5** | Missing server-side movement validation & reconciliation | Added `validatePlayerStep()` enforcing compound bounds, stance speed limits, and wall/closed-door collision checks; rejected moves emit `player_reconcile` snapping the client back to authoritative position | `server/src/serverPhysics.ts`, `server/src/gameRoom.ts`, `src/net/protocol.ts`, `src/net/multiplayerClient.ts`, `src/game/gameApp.ts` |
| **6** | Frontend QA hooks in production & server QA exposure | Gated `exposeQaHook()` behind `import.meta.env.DEV \|\| import.meta.env.VITE_ENABLE_QA === 'true'`; server `qa_command` disabled whenever `NODE_ENV === 'production'` (even if `ENABLE_QA_HOOKS=1`) | `src/game/gameApp.ts`, `server/src/index.ts`, `server/src/gameRoom.ts` |
| **7** | Exposed long-lived static TURN credentials on `/ice-config` | Removed static TURN credentials from public HTTP `/ice-config` (now STUN-only); added Coturn/RFC 8489 time-limited HMAC-SHA1 TURN credentials (`TURN_SHARED_SECRET`, `TURN_TTL_SEC`) issued only to authenticated room members via Socket.IO `request_ice_config` | `server/src/turnCredentials.ts`, `server/src/index.ts`, `src/net/multiplayerClient.ts` |
| **8** | WebRTC renegotiation, recovery & mic unplug handling | Implemented Polite/Impolite peer negotiation (`makingOffer`/`ignoreOffer`/`onnegotiationneeded`), ICE restart backoff recovery on `failed`/`disconnected`, and `track.onended` mic unplug cleanup | `src/audio/voiceChat.ts` |
| **9** | Character shoulder, waist & neck gaps + equipment grip alignment | Extended overlapped neck/collar, inset shoulder sleeves into torso clavicle, closed waist/belt caps over pelvis, regenerated all 8 High/Low LOD `.glb`s, and aligned `flGroup`/`toolSocket` forward along gaze | `scripts/generate_investigator_glbs.mjs`, `src/graphics/investigatorAvatars.ts`, `public/models/*.glb` |
| **10** | Reproducible automated tests missing from repo | Added `server/tests/stabilization.test.mjs` (`npm run test:server`) and `tests/e2e_stabilization.mjs` (`npm run test:e2e`) covering all stabilization fixes and full multiplayer flow | `server/tests/stabilization.test.mjs`, `tests/e2e_stabilization.mjs`, `package.json` |

---

## 2. Verification & Test Evidence

### Server Unit & Production Security Tests (`npm run test:server`) — **4/4 PASS (`528 ms`)**
- `validatePlayerStep`: accepts valid walk/sprint, rejects `15m/0.1s` speed hack (`reason: 'speed'`), rejects out-of-bounds (`reason: 'bounds'`), blocks interior wall clipping & closed-door phasing (`reason: 'collision'`), permits walking through open doorway.
- `buildEphemeralIceConfig`: generates valid Coturn HMAC-SHA1 `username` (`<expiry>:<playerId>`) & `credential` with bounded TTL (`60–3600s`).
- Live production server (`NODE_ENV=production` + `ENABLE_QA_HOOKS=1`): public `GET /ice-config` contains zero TURN credentials; `qa_command` is rejected.

### End-to-End Multiplayer Stabilization Suite (`npm run test:e2e`) — **8/8 PASS (`0` console/page errors)**
- `prodFrontendQaHooksRemoved: PASS` (`window.__PENUNGGU__ === undefined` on standard `npm run build`)
- `publicIceConfigNoTurnLeak: PASS`
- `vadActivationWithSeparatedGating: PASS` (`currentInputLevel: 0.179`, `activeChannel: 'proximity'`, `txGateOpen: true`)
- `micTestIsolationNoTxLeak: PASS` (`micTestActive: true`, `txGateOpen: false`, `activeChannel: 'none'`)
- `focusLossImmediateMute: PASS` (`focusMuted: true`, `txGateOpen: false`, `activeChannel: 'none'`)
- `serverMovementReconciliation: PASS` (illegal teleport reconciled back to `(-0.95, 0, 27.1)`, `distFromBefore: 0`)
- `deadPlayerTransportPeerIsolation: PASS` (`beforeDeathPeers: 1` → `afterDeathPeers: 0`)
- `multiplayerMissionCompletion: PASS` (`screen === 'results'`)
- Character visual verification screenshot: `test-results/stabilization_characters_fixed.png` (clean waist/shoulder/neck seams, forward-aligned flashlights & EMF grips).

---

## 3. Known Limitations
- Automated voice & E2E verification used headless Microsoft Edge with synthetic Web Audio streams (not physical smartphones, real microphones, or live Coturn TURN servers over cellular NATs).
- Server-side `validatePlayerStep` uses 2D horizontal wall/door segments + vertical step limits (no full server-side Rapier WASM furniture mesh collision) to keep server CPU overhead minimal at `20 Hz`.
- Ephemeral TURN credentials require deploying a Coturn (or RFC 8489 REST-compatible) relay configured with the matching `TURN_SHARED_SECRET`.
