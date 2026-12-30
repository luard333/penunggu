# PENUNGGU — Phase 2.1: Voice Communication, Character Overhaul & Multiplayer Immersion Review Report

**Date:** 2026-12-30  
**Recoverable Git Baseline:** `v2.0-multiplayer-baseline` (`a4cfa2d`)  
**Scope:** Phase 2.1 WebRTC Proximity Voice, Walkie-Talkie, Ghost Hearing AI, Character & Animation Overhaul, Volumetric Remote Flashlights, Horror Audio Upgrades  
**Status:** **Completed & Verified — Awaiting User Approval for Phase 3.0**

---

## 1. Executive Summary

Phase 2.1 upgrades **PENUNGGU** with full **real-time WebRTC proximity voice chat & long-distance walkie-talkie communication**, a **server-authoritative Ghost Hearing AI system** (metadata-only, zero raw audio uploads), a **complete overhaul of all four Malaysian investigator characters** (sculpted facial anatomy, draped hijab/hairstyles, tailored clothing, embedded PBR PNG atlases, Desktop & Mobile LODs, 12 blended animations), **soft Fresnel volumetric remote flashlights**, and enhanced Malaysian horror audio.

All **12/12 automated multi-client regression checks** passed in headless Microsoft Edge with **0 console errors** and **0 page errors**, accompanied by a **95-second continuous VP8 + Opus multiplayer gameplay recording** (`1,917.8 KB`).

---

## 2. Voice Communication Test Report

> **Honest Test Environment Disclosure:** All automated voice tests below were executed in **headless Microsoft Edge on Windows desktop** using **clearly labeled synthetic Web Audio speech-band streams** (`qaEnableSyntheticMic`, modulated bandpass oscillator) routed through real `RTCPeerConnection` WebRTC peer-to-peer channels and real Web Audio `PannerNode` / `BiquadFilterNode` / `WaveShaperNode` DSP graphs. **Physical smartphone microphones, cellular NATs, and real-world acoustic echo cancellation were NOT tested on physical hardware.**

### Verified Automated Results (`reports/e2e_phase21_report.json`)
| Test Case | Result | Measured Evidence |
|---|---|---|
| **2P & 4P Simultaneous Voice Mesh** | **PASS** | `3/3` WebRTC peers active per client (`hasRemoteStream: true`), automatic track renegotiation when enabling mic mid-session |
| **Distance Attenuation (`0–3 / 3–8 / 8–15 / >15m`)** | **PASS** | `2.64 m` → `proxGain: 1.000` (clear); `6.20 m` → `proxGain: 0.535` (reduced); `22.75 m` → `proxGain: 0.000` (inaudible) |
| **Wall & Closed-Door Audio Occlusion** | **PASS** | Behind interior timber/bamboo wall (`9.37 m`): `lastOccluded: true`, lowpass `proxCutoffHz: 820 Hz`, `proxGain: 0.096` |
| **Local Proximity vs Walkie-Talkie Separation** | **PASS** | While transmitting on Walkie-Talkie (`B` / `TX`): `lastChannel: 'radio'`, `radioGain: 1.000`, `proxGain: 0.000` (zero duplicate playback) |
| **Self-Mute & Teammate Mute** | **PASS** | Self-mute suppresses outgoing channel (`activeChannel: 'none'`); per-peer mute zeroes both `proxGain` and `radioGain` |
| **Microphone Permission Denial Fallback** | **PASS** | Simulated `NotAllowedError` sets `micPermission: 'denied'`, shows non-blocking notice, keeps `mpStatus: 'connected'` |
| **Ghost Hearing During Hunts** | **PASS** | Server `GameRoom.handleVoiceActivity()` receives normalized `{ channel, level, speaking }` metadata only and routes ghost toward loud speakers within occluded hearing range |
| **Dead-Player Communication Restriction** | **PASS** | Living clients hard-mute dead spectators (`proxGain: 0.000`, `radioGain: 0.000`), preventing hidden info leaks |
| **Mobile Touch Voice Controls** | **PASS** | `?mobile=1` (`932×430`) displays dedicated multitouch `MIC` & `TX` hold-to-talk buttons (`screenshots/mobile_voice_hud.png`) |
| **Reconnection** | **PASS** | Mid-mission disconnect/reconnect restores Socket.IO & WebRTC peer roster cleanly |
| **Character Animation Sync** | **PASS** | Syncs `Idle`, `Walk`, `Run`, `Crouch`, `HoldEquip`, `AimFlashlight`, `Interact`, `Radio`, `Speak`, `Frightened`, `Death`, head pitch, jaw speaking, and flashlight arm aim |
| **Single-Player Regression** | **PASS** | Single-player contract deploys cleanly with `0` console/page errors |

---

## 3. Character Overhaul & LOD Optimization Report

All four Phase 2.0 primitive mannequin avatars were replaced with original anatomically sculpted Southeast Asian human models (`scripts/generate_investigator_glbs.mjs`) featuring sculpted facial geometry (brow, eye sockets, nose bridge/nostrils, lips, cheekbones, jaw, ears), natural hair/draped navy hijab, tailored layered clothing, 5-fingered hands, 22-bone rigs, 12 embedded animations, and embedded procedural PBR PNG texture atlases:

| Character | Desktop High LOD (`*_high.glb`, `1024px` atlas) | Mobile Low LOD (`*_low.glb`, `512px` atlas) | Key Silhouette Features |
|---|---|---|---|
| **Amir** | `7,374 tris` · `526.2 KB` | `2,804 tris` · `224.7 KB` | Short black hair, olive utility jacket, shoulder epaulets, dark cargo trousers, field boots |
| **Farah** | `7,370 tris` · `543.3 KB` | `2,800 tris` · `226.8 KB` | Draped navy Malaysian `tudung`/hijab, slate utility vest, shoulder radio clip, dark trousers |
| **Daniel** | `7,654 tris` · `537.6 KB` | `2,900 tris` · `228.7 KB` | Natural hairstyle, charcoal field shirt with rolled sleeves, wristwatch, tan cargo trousers, utility pouches |
| **Maya** | `7,962 tris` · `547.1 KB` | `3,072 tris` · `235.4 KB` | Low tied-back bun, burgundy utility jacket, crossbody archival satchel, dark trousers |

### Network & Rendering Performance Summary
- **Bundle Sizes (`npm run build`):** `index.js`: `96.12 KB` gzip, `net-vendor.js`: `13.00 KB` gzip, `three-vendor.js`: `170.82 KB` gzip, `index.css`: `6.02 KB` gzip.
- **4-Player Scene Complexity (Emulated):**
  - Desktop (`medium`, High LOD): `253 DC`, `70,058 tris`, `55 textures`
  - Emulated Mobile (`mobile_perf`, Low LOD): **`107 DC`**, `52,264 tris`, `52 textures`
  *(Note: Absolute FPS in the 4-tab headless SwiftShader E2E run reflects CPU software rasterization across 4 concurrent browser tabs and does not represent native GPU or physical mobile hardware frame rates.)*
- **Remote Flashlight Fix:** Replaced solid cone geometry with custom GLSL Fresnel soft-edged volumetric atmospheric beam shader (`ShaderMaterial`, `AdditiveBlending`, `depthWrite: false`, zero shadow passes on mobile/low/medium).

---

## 4. STUN / TURN & HTTPS / WSS Online Deployment Architecture

- **HTTPS / WSS Requirement:** Browsers block `getUserMedia` on non-HTTPS remote origins. Host the static frontend (`dist/`) on **GitHub Pages** (`https://`) and the authoritative Node.js Socket.IO backend (`server/`) behind TLS (**Render**, **Railway**, **Fly.io**, or VPS with Caddy/Nginx).
- **STUN / TURN Configuration:**
  - Default STUN (`stun:stun.l.google.com:19302`) handles local Wi-Fi LAN and open NATs.
  - **Strict symmetric NATs & mobile carrier networks require a TURN relay.** Configure `TURN_URL`, `TURN_USERNAME`, and `TURN_CREDENTIAL` (or full `ICE_SERVERS` JSON) on the Node.js server; clients automatically fetch `GET /ice-config` on connect.

---

## 5. Known Issues & Honest Limitations

1. **Physical Phone & Real Microphone Testing Pending:** Automated tests verified WebRTC signaling, DSP routing, and touch controls via headless Microsoft Edge + synthetic Web Audio streams; real Android Chrome / Samsung Internet / iOS Safari devices and real-world acoustic mic echo cancellation should be validated on physical handsets over HTTPS/LAN.
2. **TURN Relay Required for Strict NATs:** Without a configured TURN server, peer-to-peer WebRTC voice may fail to traverse strict corporate or cellular symmetric NATs (gameplay continues uninterrupted).
3. **Procedural Synthesized Malay Whispers:** Atmospheric Malay/Sabah paranormal whispers are procedurally synthesized formant whispers shared across all ghost species; studio-recorded human Malay/Sabah voice acting can drop into `AudioEngine` in a later phase.
4. **No Phase 3.0 Content Added (By Design):** No extra maps, ghost species, difficulty levels, or economy systems were added.

---

## 6. Review Package Contents (`PENUNGGU_PHASE2_1_REVIEW.zip`)

- `turnarounds/` — `turnaround_all_front.png`, `turnaround_all_34.png`, `turnaround_all_side.png`, `turnaround_all_back.png`
- `closeups/` — `closeup_amir.png`, `closeup_farah.png`, `closeup_daniel.png`, `closeup_maya.png`
- `screenshots/` — `lobby_multiplayer.png`, `ingame_four_characters.png`, `mobile_voice_hud.png`, `voice_settings.png`
- `media/` — `multiplayer_gameplay_95s_av.webm` (`95-second` `1280×720` VP8 video + `48 kHz` stereo Opus game & synthetic voice audio)
- `reports/` — `PHASE2_1_REVIEW_REPORT.md`, `e2e_phase21_report.json`
- `docs/` — Updated `README.md`, `PROGRESS.md`, `TECHNICAL_ARCHITECTURE.md`, `GAME_DESIGN.md`, `ASSET_CREDITS.md`, `TEST_REPORT.md`
