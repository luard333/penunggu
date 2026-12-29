# TECHNICAL_ARCHITECTURE.md — PENUNGGU

## 1. Stack
- **Renderer**: Three.js (`WebGLRenderer`, `ACESFilmicToneMapping`, `PCFSoftShadowMap`, `FogExp2`).
- **Language / Build**: TypeScript 7 + Vite 8.
- **Physics**: `@dimforge/rapier3d-compat` (WASM initialized at boot; player capsule kinematic/dynamic controller, static world colliders, ramps for stairs, raycast LOS & interaction, dropped equipment rigid bodies).
- **Audio**: Pure procedural Web Audio API (`PannerNode` HRTF spatialization, procedural `ConvolverNode` room reverb IRs, wall-occlusion `BiquadFilterNode`, dynamic tropical ambiance, rare silence drops, radio static/whisper synthesizer, menu drone soundtrack).
- **Persistence**: `localStorage` for settings, RM, XP, completed cases, and unlocked dossier entries.
- **Multiplayer Readiness**: `src/net/multiplayerStubs.ts` defines Phase 2 interfaces for Socket.IO server-authoritative sync and WebRTC proximity voice chat.

## 2. Module Layout
- `src/core/`: Types, EN/BM i18n, settings store, seeded PRNG, progression store.
- `src/data/`: Data-driven ghost species DB, personality matrix, difficulty modifiers, contract generator, and `mapLayout.ts` (single source of truth for rooms, wall segments, openings, stairs, doors, light switches, hiding spots, nav waypoints, and occlusion segments).
- `src/graphics/`: Procedural Canvas PBR texture synthesis (`textures.ts`) scaled by Texture Quality setting, instanced tropical foliage (`foliage.ts`), and `RUMAH TERBIAR` architecture/props/van builder (`kampungMap.ts`).
- `src/physics/`: Rapier3D-compat wrapper (`physicsWorld.ts`).
- `src/audio/`: Spatial HRTF Web Audio engine (`audioEngine.ts`).
- `src/gameplay/`: First-person controller, 3D handheld equipment with live `CanvasTexture` LCD displays, interaction raycaster, world-linked evidence engine, 10-state Ghost AI FSM with BFS waypoint pathfinding, and dynamic paranormal Event Director.
- `src/ui/`: Minimal Cinematic Horror DOM overlay (HUD, Journal, Main Menu, Contract Prep, Equipment Inspector, Settings, Pause, Mission Result / Death Report).
- `src/game/`: `GameApp` orchestrator, fixed-timestep simulation loop, menu cinematic camera, performance metrics sampler, and read-only QA state hook.

## 3. Lighting & Performance Strategy (Target: 60 FPS @ 1080p Medium, GTX 1650 Super)
1. **Shadow Budget**: 1 directional moonlight shadow caster (`512` Low / `1024` Med / `2048` High). Flashlight casts shadows only on High/Ultra (`PCFSoftShadowMap` / `PCFShadowMap`). Room interior bulbs use no shadow maps — depth comes from ambient occlusion grime decals, vertex/canvas contrast, and raking flashlight speculars.
2. **Texture Scaling**: Procedural tiling PBR maps (`map`, `bumpMap`, `roughnessMap`) generated at `512px` (Low) or `1024px` (Medium/High) with caching. Bespoke generated hero images (`family_photo`, `pua_kumbu`, `tikar_mengkuang`, dossier plates) optimized to `<=1024px` JPEG (~1.8 MB total).
3. **Instancing & Culling**: `InstancedMesh` for banana clusters, ferns, jungle canopy, grass tufts, stilts, and drifting dust motes. Frustum culling kept enabled on all world geometry.
4. **No Heavy Post-Processing Passes**: Uses native `ACESFilmicToneMapping` + zero-pass CSS SVG subtle film grain, fear/sanity radial vignette, and dynamic exposure modulation so Medium/Low maintain crisp 1080p throughput.
5. **Resolution Scaling**: `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * settings.resolutionScale)`.

## 4. Coordinate & House Layout (`1 unit = 1 meter`)
- Ground exterior terrain: `y = 0.0` (wet muddy yard + puddle zones).
- Raised house deck: `y = 1.35` (interior ceiling eaves at `y = 4.65`, zinc gable peak at `y = 6.35`).
- Front steps: `z = 7.8` down at `y = 0.0` up to porch edge `z = 5.4` at `y = 1.35`.
- Investigation van safe zone: `x ∈ [-4.2, 4.2], z ∈ [14.0, 23.0]`.
- House footprint: `x ∈ [-5.5, 5.5], z ∈ [-8.5, 5.4]`.
  - Front Porch (`serambi`): `x ∈ [-5.5, 5.5], z ∈ [3.0, 5.4]`
  - Living Room (`ruang_tamu`): `x ∈ [-5.5, 1.5], z ∈ [-2.0, 3.0]`
  - Secondary Bedroom (`bilik_kedua`): `x ∈ [1.5, 5.5], z ∈ [-2.0, 3.0]`
  - Central Hallway (`lorong`): `x ∈ [-1.5, 1.5], z ∈ [-5.5, -2.0]`
  - Main Bedroom (`bilik_utama`): `x ∈ [-5.5, -1.5], z ∈ [-5.5, -2.0]`
  - Storage Room (`stor`): `x ∈ [1.5, 5.5], z ∈ [-5.5, -2.0]`
  - Kitchen (`dapur`): `x ∈ [-5.5, 1.5], z ∈ [-8.5, -5.5]`
  - Bathroom (`bilik_air`): `x ∈ [1.5, 5.5], z ∈ [-8.5, -5.5]`
- Rear kitchen steps: `z = -8.5` down to backyard `z = -10.9`.

## 5. Ghost AI State Machine & Pathfinding
States: `dormant`, `wandering`, `observing`, `stalking`, `interacting`, `investigating`, `manifesting`, `deceiving`, `hunting`, `recovering`.
- Grid/waypoint graph built from every room center, doorway threshold, porch, front/rear steps, backyard, and side yard nodes.
- Shortest path via BFS guarantees the ghost navigates cleanly through open doorways and stairs — never straight through walls.
- Sensory inputs: Player line-of-sight raycast via Rapier (blocked by walls/closed doors/wardrobe doors), flashlight cone boost, footstep noise radius (sprint > walk > crouch), door/switch interactions, spirit radio calls, and repeated lingering.
