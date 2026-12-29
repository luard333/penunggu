# PROGRESS.md — PENUNGGU

## Phase 1 — Playable Vertical Slice
Status: **Completed**

- [x] Vite + TypeScript + Three.js + Rapier3D-compat foundation & 6 core docs
- [x] `RUMAH TERBIAR` abandoned Sabah stilt kampung house & investigation van safe zone
- [x] Bespoke hero textures, archival dossier plates & procedural Canvas PBR maps
- [x] FPS controller, Ghost AI 10-state FSM with BFS pathfinding, Event Director, evidence system
- [x] Pontianak, Pocong, Hantu Raya (Amateur & Professional) + 6 randomized personalities
- [x] Spatial HRTF Web Audio engine & Cinematic Horror EN/BM UI

## Phase 1.1 — Mobile Compatibility, Optimization & Equipment Refinement
Status: **Completed**

- [x] Full mobile browser support (Android/iOS landscape, multitouch joystick + camera drag pad, safe-area insets, pinch/scroll/zoom lock, portrait rotation prompt, fullscreen toggle, visibility auto-pause, mobile audio unlock)
- [x] Customizable touch preferences (sensitivity, control size, opacity, left-handed mirrored layout, auto/on/off mode)
- [x] Four functional graphics presets (`LOW`, `MEDIUM`, `HIGH`, `ULTRA`) + granular settings & `30 / 45 / 60 FPS` pacing limiter
- [x] Static geometry batching (`src/graphics/batcher.ts`) & instanced tropical foliage (`~440–697 DC` → `132–135 DC` interior)
- [x] Redesigned compact 16 cm tactical LED flashlight & refined EMF Reader / Thermometer / Spirit Radio

## Phase 1.2 — Visual Polish & Performance Stabilization
Status: **Completed & Ready for Review (Awaiting Approval for Phase 2)**

- [x] Upgraded environmental realism: seamless herringbone woven `anyaman buluh` bamboo walls with world-space UV scaling (zero doorway strip stretching or vertical tiling seams), limewash plaster weathering, uneven organic terrain (`getGroundHeight` synced between visual mesh & Rapier/floor queries), stepping stones, puddles, moss stilt grime collars, zinc gutter/downspout, `tempayan` jar, `selipar Jepun`, tapered grass tufts, layered organic tree canopy cards
- [x] Authentic Malaysian interior props & furniture: slatted rattan sofa with batik cushions & throw pillows, crochet table runner, 3-tier stainless `mangkuk tingkat`, labeled heritage `tin biskut`, display `almari` with ceramic teapot/cups behind glass & brass pulls, shaded `nyiru` winnowing trays with dark rattan rims, wall clock, torn kampung calendar, trimmed skirting/dado rail (clear of hallway archway), bedside box radio, kitchen enamel plates
- [x] Replaced geometric flashlight beam cone with custom GLSL Fresnel soft-edged volumetric light beam shader (`uIntensity: 0.14`, dust shimmer, smooth origin & axial falloff, zero polygon edges)
- [x] Refined compact `16 cm` tactical LED flashlight & anatomy: open-ended head cavity exposing concave chrome reflector, glowing LED die, radial lens glare & AR glass lens; diamond-knurled anodized barrel, cooling fins, tailcap ring, side switch, lanyard loop; sculpted gloved left hand & low unobstructed right-hand grips; figure-8 breathing sway, stride dip/roll, holster arc, switch press dip, EMF micro-vibration, spinning radio dial
- [x] Refined mobile touch UI: redesigned semantic SVG icons + micro-labels (`E`, `USE`, `LAMP`, `RUN`, `LOW`, `DROP`), enlarged buttons (`56px`), generous spacing (`12px`), active contrast ring
- [x] Added live **FOV** (`58°–90°`) and **Brightness / Exposure** (`70–160%`) settings (EN & BM localized, `localStorage` persisted)
- [x] Added optional **Mobile Performance** preset (`mobile_perf`: DPR capped at `1.0`, `0.7×` res scale, shadows/AA/PP off, `30 FPS` cap, minimal veg/particles)
- [x] Root-cause FPS investigation & optimization: decoupled `stepSimulation()` (pure fixed-timestep `60 Hz`) from once-per-frame `updateFrameVisuals()`, active-tool-only dirty-checked LCD uploads (`fillRect` down `~94%`), throttled raycasts & van monitor updates, single spotlight on `mobile_perf`/`low`/`medium`, `Menu` `texSub=0`, `412` static meshes batched into `24` draw calls
- [x] Fixed `120 Hz` float-remainder bug in accumulator `rAF` FPS limiter (`30.0 / 45.0 / 60.0 FPS` verified across `90 / 120 Hz` and `30.25 / 45.25 / 60.25` fencepost across `60 / 144 Hz`)
- [x] Verified fixed-timestep independence (`15 / 30 / 45 / 60 FPS` → identical `2.000s` prep & elapsed timers, `moved_z: -0.458m` steady)
- [x] Captured real gameplay WebM **with live game audio** (`penunggu_p12_desktop_av.webm`, `video/webm;codecs=vp8,opus`, `260 KB`, verified `V_VP8` + `A_OPUS` tracks)
- [x] Documented step-by-step LAN Wi-Fi testing instructions for physical Android devices
- [ ] User approval before Phase 2 expansion

## Planned (Phase 2+)
- 1–4 player cooperative multiplayer (Socket.IO) & WebRTC proximity voice chat
- Remaining 7 entities (Toyol, Penanggal, Balan-Balan, Hantu Galah, Pelesit, Polong, Hantu Air)
- Remaining 5 equipment items (Night Vision Camera, Motion Sensor, Audio Recorder, Photography Camera, consumables)
- Additional maps (Abandoned School, Haunted Sabah Forest Road, Abandoned Hospital, Banana Plantation, Bornean Longhouse, Rubber Plantation)
- Investigator, Nightmare & Malam Terkutuk difficulty modes
- Human Malay/Sabah voice acting & individual hallucinations
