# PENUNGGU — Phase 2.0: Cross-Platform Multiplayer Review Report

**Date:** 2026-12-29  
**Baseline Checkpoint:** `v1.2-expanded-baseline` (`67597aa`)  
**Scope:** Phase 2.0 Cross-Platform Cooperative Multiplayer (1–4 Players)  
**Status:** **Completed & Verified — Awaiting User Approval for Phase 2.1 (Proximity Voice Chat)**

---

## 1. Executive Summary

Phase 2.0 adds full **1–4 player cross-platform cooperative multiplayer** to **PENUNGGU** using a separated **Node.js + Socket.IO authoritative game server** (`server/`) and a code-split Three.js + Rapier3D frontend (`src/`). All existing Phase 1.2 systems — the expanded `425.6 m²` `RUMAH TERBIAR` stilt house and `4,960 m²` compound, single-player gameplay, mobile touch controls, graphics presets (`mobile_perf` / `low` / `medium` / `high` / `ultra`), 30/45/60 FPS limiters, equipment, and saved progression — have been preserved with full backward compatibility.

Three complete multi-client investigation sessions plus a single-player regression check were executed end-to-end across independent browser instances in Microsoft Edge with **0 console errors** and **0 page errors**.

---

## 2. Completed Feature Checklist (Sections 1–14)

| Section | Requirement | Status | Implementation Evidence |
|---|---|---|---|
| **1. Pre-Dev Stabilization** | Verify build, Git baseline checkpoint, remove unused template files, Vite code splitting, backward-compatible saves | **PASS** | Baseline tag `v1.2-expanded-baseline` (`67597aa`), removed `src/counter.ts` & template SVGs, split `three-vendor` / `rapier-vendor` / `net-vendor`, `npm run build` clean (`0` TS errors) |
| **2. Multiplayer Architecture** | 1–4 player Node.js + Socket.IO authoritative server, cross-platform desktop/Android/iOS/tablet, FPS/preset independent, separated frontend/backend | **PASS** | `server/src/index.ts`, `server/src/gameRoom.ts`, `src/net/protocol.ts`, `src/net/multiplayerClient.ts` |
| **3. Multiplayer Lobby** | Create/Join Room, 6-char code, Copy Code, display name, Public/Private, max 4 players, Ready/Unready, Host map/difficulty, loadout, Leave, Host migration, 3D lobby characters | **PASS** | `src/ui/multiplayerLobby.ts`, `src/game/gameApp.ts` (3D van staging), `screenshots/01_multiplayer_lobby.png` |
| **4. Player Character System** | 4 original optimized skinned Malaysian investigator GLB avatars (Amir, Farah, Daniel, Maya), 8 animations, FP hands vs full-body remote, synced head/stance/equipment/flashlight | **PASS** | `public/models/investigator_*.glb` (`55–59 KB`, 20 bones, 8 clips), `src/graphics/investigatorAvatars.ts`, `screenshots/02_four_player_characters.png` |
| **5. Network Synchronization** | Players, animations, doors, switches, fuse box, dropped/picked equipment, props, lighting, ghost movement/hunts/manifestations, paranormal events, timers, objectives, death, completion, interpolation | **PASS** | `server/src/gameRoom.ts` (20 Hz tick / 15 Hz snapshots) + `src/game/gameApp.ts` interpolation |
| **6. Server-Authoritative Ghost** | Server-only identity, personality, favorite room, evidence, events, AI, hunts, detection, damage/death, results; zero client secret leakage; all 3 ghosts on both difficulties | **PASS** | Verified via `e2e_report.json` → `secretIsolation: PASS` |
| **7. Cooperative Investigation** | Independent room exploration, shared journal evidence, separate equipment & world drops, independent per-player final ghost guess & payouts | **PASS** | `screenshots/05_shared_journal.png`, `screenshots/07_mission_results.png`, `simultaneousInteractionAndSharedEvidence: PASS` |
| **8. Individual Hallucinations** | Network-scoped personal whispers, brief shadow figures, phantom footsteps, false silhouettes via `io.to(socketId)` only; never corrupts evidence | **PASS** | `individualHallucinations: PASS` (recipient received event; all 3 teammates received `0`) |
| **9. Player Death & Spectator** | Restricted spectator mode cycling surviving teammates (`[Q]`/button); server rejects dead-player interactions; no secret exposure; survivors finish mission | **PASS** | `playerDeathAndSpectatorMode: PASS` |
| **10. Mobile Multiplayer** | Multitouch movement/aiming, equipment, journal, flashlight, interact, sprint/crouch, lobby nav, Mobile Performance preset, 30/45/60 FPS caps | **PASS** | `screenshots/04_mobile_multiplayer.png`, `session1_4PlayerCrossPlatform: PASS` |
| **11. Multiplayer Performance** | Remote avatar optimization, non-shadow flashlight cones on mobile/low/med, throttled 15 Hz network traffic, fixed-timestep independence | **PASS** | `mobile4p: 95 DC / 30.0 FPS`, `desktop4p: 264 DC / 58.3 FPS` (emulated) |
| **12. Connection Handling** | Timeout, 30s reconnect grace, duplicate-session eviction, room cleanup, host migration, status messages, server validation, token-bucket rate limiter | **PASS** | `server/src/rateLimiter.ts`, `latencyAndReconnection: PASS`, `session3_HostMigrationAndTablet: PASS` |
| **13. Multiplayer Testing** | 3+ completed multiplayer sessions (4P cross-platform, 2P latency/reconnect, host migration + tablet), single-player regression | **PASS** | `sessionsCompleted: 3`, all 10 automated checks `PASS`, `0` console/page errors |
| **14. Scope Restrictions** | No extra maps, ghost species, progression, difficulty tiers, proximity voice, voice cloning, or matchmaking ranking | **PASS** | Strictly adhered; Phase 2.1 proximity voice deferred pending approval |

---

## 3. Network Latency & Synchronization Report

### Architecture & Tick Rates
- **Server Simulation Tick:** `20 Hz` (`50 ms` fixed step) — executes Ghost AI 10-state FSM, BFS pathfinding on 51 waypoints, geometric wall/closed-door LOS (`serverPhysics.ts`), progressive room cooling, world EMF spikes, hunt timers, and player kill detection.
- **Server → Client Snapshot Rate:** `15 Hz` (`66 ms`) — broadcasts `world_snapshot` containing player transforms/stance/equipment/flashlight, ghost position/state/visibility/flicker, room temperatures, active EMF spikes, timers, and mission state.
- **Client → Server Motion Rate:** `15 Hz` throttled in `MultiplayerClient.sendMotion()` — completely decoupled from the client's local `rAF` render rate (`30 / 45 / 60 FPS`).
- **Discrete Reliable Events:** Door toggles, light switches, fuse box repairs, equipment drop/pickup, Spirit Radio calls, journal evidence toggles, personal ghost guesses, van extract readiness, and personal hallucinations are transmitted only on state change.
- **Client Smoothing:** Remote investigator avatars interpolate position, body yaw, and head pitch exponentially (`1 - exp(-12 * dt)`) and crossfade skeletal animation clips (`0.18 s`) to mask network jitter.

### Verification Results (`e2e_report.json`)
All checks ran against the live Node.js Socket.IO server (`:3001`) and production Vite build (`:4173`):
1. **Secret Isolation (`PASS`):** Audited client memory and Socket.IO traffic during active investigation; `secretGhostId`, `secretPersonality`, `secretFavoriteRoom`, and ground-truth `secretEvidence` were absent on all clients until `mission_results`.
2. **4-Player Cross-Platform Mixed FPS (`PASS`):** 4 simultaneous clients — Desktop 60 FPS (`medium`), Desktop 45 FPS (`medium`), Desktop 30 FPS (`low`), and Emulated Mobile `?mobile=1` 30 FPS (`mobile_perf`) — completed a full investigation together.
3. **Simultaneous Interaction & Shared Journal (`PASS`):** Client 1 toggled the front door while Client 2 toggled the living room light switch and confirmed `EMF Level 5` + `Disturbed Door Trace` in the shared journal; all 4 clients converged on identical world/journal states while keeping independent ghost guesses (`Pontianak` vs `Hantu Raya`).
4. **Individual Hallucinations (`PASS`):** Server dispatched a targeted `shadow_figure` hallucination exclusively to Client 2 (`io.to(target.socketId)`). Client 2 rendered the personal hallucination; Clients 1, 3, and 4 received `0` hallucination packets.
5. **Synchronized Ghost Hunt & Player Death (`PASS`):** Server triggered a hunt, synchronized red HUD warnings and neutral ghost manifestation across all 4 clients, killed Client 4 on contact, transitioned Client 4 into restricted Spectator Mode (blocking interaction requests on the server), and allowed the 3 survivors to extract and complete the mission.
6. **120 ms Network Latency & Reconnection (`PASS`):** Simulated `120 ms` RTT latency via Chrome DevTools Protocol (`Network.emulateNetworkConditions`) on a 2-player `PROFESSIONAL` session; dropped Client 2 mid-mission, verified 30s grace window preservation, reconnected Client 2 seamlessly with the same `sessionId`, and completed Session 2.
7. **Host Migration & Tablet Emulation (`PASS`):** In Session 3, the original desktop host left the room; the emulated tablet client (`1180×820`) automatically inherited host privileges, started the investigation, and completed Session 3.
8. **Single-Player Regression (`PASS`):** Launched single-player contract from Main Menu → Contract Prep → Deploy and verified active HUD, controls, and zero errors.

---

## 4. Performance Report

### Measured Emulated Snapshots (4 Simultaneous Players in `RUMAH TERBIAR`)
| Profile | Viewport | Graphics Preset | FPS Cap | Measured FPS | Frame Time | Draw Calls | Triangles | Geometries | Textures |
|---|---|---|---|---|---|---|---|---|---|
| **Desktop 4P** | `1280×720` | `medium` | `60` | **58.3 FPS** | `22.5 ms` | `264 DC` | `65,712` | `261` | `50` |
| **Emulated Mobile 4P** | `932×430` (`?mobile=1`) | `mobile_perf` | `30` | **30.0 FPS** | `37.5 ms` | **95 DC** | `46,840` | `249` | `48` |

### Key Multiplayer Optimizations Applied
- **Zero Extra Dynamic Shadow Passes for Remote Flashlights:** Remote investigator flashlights use a lightweight additive volumetric cone (`0` shadow maps) on `mobile_perf` / `low` / `medium`, and add only a non-shadow fill `PointLight` on `high` / `ultra`.
- **Compact Skinned GLB Avatars:** Each investigator model is `55–59 KB` (`~1,056–1,154` triangles, 20 bones) with shared procedural materials and `SkeletonUtils.clone`.
- **Code Splitting:** Production bundle split into `index.js` (`86.13 KB` gzip), `net-vendor.js` (`13.00 KB` gzip), `three-vendor.js` (`177 KB` gzip), and `rapier-vendor.js` (WASM/glue).

> **Honest Hardware Disclaimer:** The mobile (`932×430`) and tablet (`1180×820`) metrics above were measured using **emulated mobile/tablet viewports in headless Microsoft Edge on a Windows desktop**, **NOT** on physical Android or iOS smartphones. Real physical mobile frame rates, thermal behavior, and Safari/Chrome GPU driver performance must be validated on physical devices using the Wi-Fi LAN guide below.

---

## 5. Known Issues & Limitations

1. **Physical Phone Hardware Validation Pending:** Mobile/tablet multiplayer was verified via Chromium/Edge device emulation (`?mobile=1`, touch events, `mobile_perf` preset) rather than physical Android/iOS handsets.
2. **In-Memory Server State:** Rooms live in Node.js process memory. If the server restarts, active rooms are cleared and connected clients display a clear disconnection banner and return safely to the lobby.
3. **Stylized Semi-Realistic Procedural GLBs:** The 4 skinned Malaysian investigator avatars are procedurally authored glTF 2.0 binaries (`~1.1k` tris each) optimized for mobile WebGL budgets; higher-detail PBR face/cloth textures can be swapped into `public/models/investigator_*.glb` without code changes.
4. **No Proximity Voice Chat Yet (By Design):** Deferred to **Phase 2.1** per Phase 2.0 scope restrictions.

---

## 6. Local Wi-Fi LAN Guide (Testing on Physical Phones)

1. Connect your PC and Android/iOS phone(s) to the **same Wi-Fi network**.
2. Start the authoritative multiplayer server:
   ```bash
   cd server
   npm install
   npm start
   ```
   Note the LAN IP printed on startup (e.g. `http://192.168.1.42:3001`).
3. Start the frontend in a second terminal from the project root:
   ```bash
   npm install
   npm run dev -- --host 0.0.0.0
   ```
4. Allow inbound Windows Firewall TCP ports `3001` and `5173` on Private networks if prompted.
5. On each physical phone (Chrome on Android / Safari on iOS), open:
   ```
   http://<YOUR_PC_LAN_IP>:5173/?server=http://<YOUR_PC_LAN_IP>:3001
   ```
6. Rotate to **landscape**, tap **MULTIPLAYER**, and join the 6-character room code. Select **Mobile Performance** in Settings for `30 FPS` / `95 DC` stability.

---

## 7. Online Deployment Architecture

GitHub Pages serves static files only and **cannot** run the authoritative Node.js Socket.IO server. Production online multiplayer uses two components:

```
[ Desktop / Android / iOS / Tablet Browsers ]
          │                        │
   HTTPS (static assets)     WSS / Socket.IO (20Hz authoritative sim)
          ▼                        ▼
┌──────────────────────┐   ┌──────────────────────────────────────────┐
│  GitHub Pages / CDN  │   │  Node.js Backend (Render/Railway/Fly/VPS)│
│  Frontend (`dist/`)  │   │  `server/` (`PORT=3001`, `CORS_ORIGIN`)  │
└──────────────────────┘   └──────────────────────────────────────────┘
```

- **Backend Deploy (`server/`):** Deploy the `server/` directory to Render, Railway, Fly.io, or a VPS (Node.js `22.18+` or `24+`). Configure:
  - `PORT` (provided by host, default `3001`)
  - `CORS_ORIGIN=https://luard333.github.io`
  - Health check endpoint: `GET /health`
- **Frontend Deploy (`dist/`):** Build with `VITE_MULTIPLAYER_URL=https://<your-backend-domain>` and deploy to GitHub Pages. Users can also override the server URL at runtime via `?server=https://<your-backend-domain>` or the Lobby's **Server URL** input.

---

## 8. Review Package Contents (`PENUNGGU_PHASE2_REVIEW.zip`)

- `screenshots/01_multiplayer_lobby.png` — Main multiplayer lobby with 6-character room code, 4 players ready, and 3D investigators beside the van
- `screenshots/02_four_player_characters.png` — Four-player Malaysian investigator avatars inside `RUMAH TERBIAR`
- `screenshots/03_desktop_multiplayer.png` — Desktop multiplayer gameplay HUD
- `screenshots/04_mobile_multiplayer.png` — Mobile (`932×430`, `?mobile=1`, `mobile_perf`) multiplayer with touch controls
- `screenshots/05_shared_journal.png` — Shared investigation journal evidence + independent ghost deduction
- `screenshots/06_synchronized_ghost_hunt.png` — Synchronized ghost hunt warning & manifestation across clients
- `screenshots/07_mission_results.png` — Multiplayer mission results with per-player survival, independent guess accuracy, and RM/XP payouts
- `media/multiplayer_gameplay_av.webm` — Live multiplayer gameplay recording (`1280×720` VP8 video + `48 kHz` stereo Opus game audio)
- `reports/PHASE2_REVIEW_REPORT.md` — This full report (latency, sync, performance, checklist, known issues, LAN & online deployment)
- `reports/e2e_report.json` — Raw automated multi-client E2E test results
- `docs/` — Updated `README.md`, `PROGRESS.md`, `TECHNICAL_ARCHITECTURE.md`, `GAME_DESIGN.md`, `ASSET_CREDITS.md`, `TEST_REPORT.md`
