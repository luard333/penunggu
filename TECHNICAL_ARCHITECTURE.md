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
- Ground exterior terrain: `y = 0.0` across a `62.0m × 80.0m` playable compound (`x ∈ [-31.0, 31.0], z ∈ [-38.0, 42.0]`).
- Raised house deck: `y = 1.35` (`CEILING_Y = 4.75`, zinc gable peak `ROOF_PEAK_Y = 7.05`).
- Three wooden staircases:
  - Front grand steps: `z = 10.0` (`y = 0.0`) up to porch edge `z = 7.4` (`y = 1.35`).
  - West side veranda steps: `x = -12.1` (`y = 0.0`) up to side veranda `x = -9.5, z = -8.75` (`y = 1.35`).
  - Rear kitchen steps: `z = -17.6` (`y = 0.0`) up to kitchen rear edge `z = -15.0, x = -1.5` (`y = 1.35`).
- Investigation van safe zone: `x ∈ [-4.8, 4.8], z ∈ [26.0, 36.5]`.
- House footprint (`19.0m × 22.4m = 425.6 m²`): `x ∈ [-9.5, 9.5], z ∈ [-15.0, 7.4]`.
  - Front Veranda (`porch` / `Serambi Hadapan`): `x ∈ [-9.5, 9.5], z ∈ [4.2, 7.4]`
  - Guest Parlour (`anjung` / `Anjung Tamu`): `x ∈ [-9.5, -4.0], z ∈ [-1.5, 4.2]`
  - Main Living Hall (`living_room` / `Ruang Tamu Utama`): `x ∈ [-4.0, 4.0], z ∈ [-1.5, 4.2]`
  - Second Bedroom (`secondary_bedroom` / `Bilik Kedua`): `x ∈ [4.0, 9.5], z ∈ [-1.5, 4.2]`
  - Master Bedroom (`main_bedroom` / `Bilik Utama`): `x ∈ [-9.5, -2.2], z ∈ [-6.5, -1.5]`
  - Central Gallery (`hallway` / `Lorong Tengah`): `x ∈ [-2.2, 2.2], z ∈ [-6.5, -1.5]`
  - Sewing & Third Room (`third_bedroom` / `Bilik Ketiga`): `x ∈ [2.2, 9.5], z ∈ [-6.5, -1.5]`
  - West Side Veranda (`side_veranda` / `Serambi Sisi Barat`): `x ∈ [-9.5, -6.8], z ∈ [-11.0, -6.5]`
  - Dining Hall (`dining_room` / `Ruang Makan`): `x ∈ [-6.8, 2.2], z ∈ [-11.0, -6.5]`
  - Storage Room (`storage` / `Bilik Stor`): `x ∈ [2.2, 9.5], z ∈ [-11.0, -6.5]`
  - Wet Kitchen (`kitchen` / `Dapur`): `x ∈ [-9.5, 2.2], z ∈ [-15.0, -11.0]`
  - Bathroom (`bathroom` / `Bilik Air`): `x ∈ [2.2, 9.5], z ∈ [-15.0, -11.0]`
- Exterior compound structures:
  - Enterable Orchard Shed (`orchard_shed` / `Bangsal Kebun`): `x ∈ [-22.5, -16.5], z ∈ [-11.5, -6.5]`
  - East Coconut Yard `Wakaf` pavilion (`Pondok Rehat`): `x ∈ [15.5, 19.5], z ∈ [1.0, 5.0]`
  - Backyard Firewood & Generator Shed (`Pondok Belakang`): `x ∈ [7.5, 13.5], z ∈ [-26.0, -21.5]` & Village Well (`Perigi Lama`) at `(-2.5, -23.5)`

## 5. Ghost AI State Machine & Pathfinding
States: `dormant`, `wandering`, `observing`, `stalking`, `interacting`, `investigating`, `manifesting`, `deceiving`, `hunting`, `recovering`.
- Grid/waypoint graph built from every room center, doorway threshold, porch, front/rear steps, backyard, and side yard nodes.
- Shortest path via BFS guarantees the ghost navigates cleanly through open doorways and stairs — never straight through walls.
- Sensory inputs: Player line-of-sight raycast via Rapier (blocked by walls/closed doors/wardrobe doors), flashlight cone boost, footstep noise radius (sprint > walk > crouch), door/switch interactions, spirit radio calls, and repeated lingering.
