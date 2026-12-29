# TEST_REPORT.md — PENUNGGU Phase 1.2

**Build**: `tsc && vite build` passed cleanly (`0` TypeScript errors, `dist/assets/index-BkUP1s7d.js`, built in `1.24s`).  
**Error Audit**: `console_errors: []`, `page_errors: []`, `failed_requests: []` across desktop (`1920×1080`), phone landscape (`932×430` @ DPR `1.5`), and tablet landscape (`1180×820` @ DPR `1.5`) emulation in `/usr/bin/google-chrome`.

## 1. Root-Cause Investigation: Phase 1 vs. Phase 1.1 / 1.2 Software-Renderer FPS
| Factor | Finding | Impact / Fix |
|---|---|---|
| **Measurement mismatch vs. Phase 1** | Phase 1 `qa_metrics.json` reported `32.6 FPS / 30.67 ms` by timing only `renderer.render()` CPU JS *submit time* (returning before async SwiftShader rasterization completed). Phase 1.1/1.2 measure true wall-clock `rAF` presented FPS. | Explained the apparent cliff from `~33 FPS` → `~0.5–2 FPS` on CPU SwiftShader without a hardware GPU. |
| **Browser binary variance** | `/usr/bin/google-chrome` (`--use-angle=swiftshader --no-sandbox`) runs gameplay ~`2×` faster (`~935 ms` steady) than Playwright's bundled headless shell (`~1,855 ms`) and avoids Vulkan `Page.screenshot()` stalls. | Standardized Phase 1.2 QA on `/usr/bin/google-chrome`. |
| **Simulation CPU cost** | `60` full simulation ticks (Rapier3D physics + Ghost AI + Evidence + Events) completed in **`5–12 ms`** (`< 0.20 ms/tick`). | Confirmed CPU simulation is **not** the bottleneck. |
| **Per-frame Canvas/GPU upload bug (fixed)** | Previously `stepSimulation()` ran LCD canvas redraws (`EMF/Thermo/Radio`), `512×256` `updateVanMonitor()`, `foliage.update()`, and raycasts up to `5×`/frame (`~520` `fillRect` calls / 8 frames, continuous `texSubImage2D`). | Split `stepSimulation()` vs. once-per-frame `updateFrameVisuals()` with dirty-checking (`~10 Hz` active-tool LCD, `~2 Hz` near-van monitor, `~18 Hz` raycasts) → **`fillRect` cut `~94%`** (`18` / 4 frames), **menu `texSub=0`, `fillR=0`**. |
| **Fragment lighting load (fixed)** | Phase 1.1 enabled dual `SpotLight`s (`flashlightSpill`) on `MEDIUM`. | Single `SpotLight` (`penumbra: 0.82`) on `mobile_perf`/`low`/`medium`; optional `flashlightSpill` only on `high`/`ultra`. |
| **Foliage alpha-test overdraw (fixed)** | Initial Phase 1.2 canopy cards used `220` large `MeshStandardMaterial` cards + `320` grass tufts, stalling software rasterization. | Replaced with `34 × 3 = 102` `MeshBasicMaterial` canopy cards (`alphaTest: 0.32`), `MeshLambertMaterial` flora (`maxGrass=140`, `maxFerns=180`), and `412` static meshes batched into `24` draw calls. |
| **120 Hz FPS limiter remainder bug (fixed)** | `elapsed % minIntervalMs` left `~minIntervalMs` on floating-point near-misses (`16.666 < 16.667`), giving `49.3 / 50.7 / 96.0 FPS` at simulated `120 Hz`. | Replaced with clean accumulator pacing: `lastRenderMs = elapsed > minIntervalMs * 2 ? nowMs : lastRenderMs + minIntervalMs;` (threshold `minIntervalMs - 1.0`). |

## 2. Graphics Preset Scaling Matrix (`1920×1080` & Emulated Mobile/Tablet)
| Preset | Resolution / DPR | Shadows | Spotlights | Draw Calls | Triangles | `texSub` / `fillRect` (4f) |
|---|---|---|---|---|---|---|
| `mobile_perf` | `0.7×` / DPR cap `1.0` | Off | 1 | `136 DC` (`141` phone) | `22,283` (`24k` phone) | `3` / `18` |
| `low` | `0.65×` / native DPR | Off | 1 | `136 DC` | `22,283` | `3` / `18` |
| `medium` | `1.0×` / native DPR | `1024` | 1 | `143–154 DC` (`151` tablet) | `29,881–30,361` | `3` / `18` |
| `high` | `1.0×` / native DPR | `1536` | 2 (spot + spill) | `169 DC` | `36,397` | `2` / `12` |
| `ultra` | `1.0×` / native DPR | `2048` | 2 (spot + spill) | `169 DC` | `36,785` | `3` / `18` |
| Main Menu (`1920×1080`) | `1.0×` | `1024` | Menu ambience | `197 DC` | `28,379` | `0` / `0` |

*Static geometry batcher*: `mergedDrawCalls: 24`, `removedMeshes: 412`.

## 3. FPS-Independence Verification (`2.0s` Fixed-Timestep Simulation, Holding `W`)
| Simulated Render FPS | `prep_delta` | `elapsed_delta` | `moved_z` |
|---|---|---|---|
| `15 FPS` | `2.000 s` | `2.000 s` | `-0.474 m` (clamp boundary on first tick) |
| `30 FPS` | `2.000 s` | `2.000 s` | `-0.458 m` |
| `45 FPS` | `2.000 s` | `2.000 s` | `-0.458 m` |
| `60 FPS` | `2.000 s` | `2.000 s` | `-0.458 m` |

Preparation timers, elapsed clocks, ghost AI ticks, and player movement speed stay strictly locked to `FIXED_DT = 1/60s` regardless of rendering FPS.

## 4. `30 / 45 / 60 FPS` Limiter Verification
### A. Exact Accumulator Pacing Gate Matrix (`gameApp.ts` lines 1282–1290, `4.0s` window)
| Display Refresh | Cap `30 FPS` | Cap `45 FPS` | Cap `60 FPS` |
|---|---|---|---|
| `60 Hz` | `121 frames` (`30.25 FPS`) | `181 frames` (`45.25 FPS`) | `241 frames` (`60.25 FPS`) |
| `90 Hz` | `120 frames` (`30.00 FPS`) | `180 frames` (`45.00 FPS`) | `240 frames` (`60.00 FPS`) |
| `120 Hz` | `120 frames` (`30.00 FPS`) | `180 frames` (`45.00 FPS`) | `240 frames` (`60.00 FPS`) |
| `144 Hz` | `121 frames` (`30.25 FPS`) | `181 frames` (`45.25 FPS`) | `241 frames` (`60.25 FPS`) |

*(+1 frame on `60 / 144 Hz` is the initial `t = 0` frame inside `[0, 4000)` ms.)*

### B. Live SwiftShader Wall-Clock Check (`192×108`)
- `cap 30`: `7.0 FPS` (`483.3 ms` smoothed)
- `cap 45`: `7.0 FPS` (`162.2 ms` smoothed)
- `cap 60`: `7.1 FPS` (`136.3 ms` smoothed)

*Honest note*: SwiftShader's software WebGL compositor/IPC swapchain tops out near `~7 FPS` even at `192×108`, so true GPU-paced `30/45/60 FPS` capping must be confirmed on a physical GPU/phone capable of exceeding those caps.

## 5. Functional, Visual & Audio Verification
| Check | Result | Notes |
|---|---|---|
| Live FOV & Brightness settings + persistence | PASS | `fov: 84°`, `brightness: 135%` visibly applied live (`p12_07`); `fpsLimit: 45, fov: 78, brightness: 1.25` persisted across `page.reload()` |
| Soft-edged volumetric flashlight beam | PASS | Custom GLSL Fresnel shader (`uIntensity: 0.14`) — zero visible cone polygon edges |
| Compact flashlight optical close-up (`p12_04`) | PASS | Open-ended head cavity on sky studio backdrop (`y=35`) clearly shows glowing LED die, concave chrome reflector, bezel, cooling fins, knurling, side switch & tailcap ring |
| Bamboo `anyaman buluh` UV & seamless aging | PASS | World-space BoxGeometry UV scaling (`tileSize: 2.2`) eliminated doorway strip stretching and horizontal tiling seams |
| Hallway dado rail & `nyiru` trays | PASS | Rail trimmed cleanly outside doorway arch; `nyiru` shaded (`0xb5aa92`) with dark rattan rim |
| Mobile touch icons & labels (`932×430`, `1180×820`) | PASS | Crisp semantic SVGs + `E`, `USE`, `LAMP`, `RUN`, `LOW`, `DROP` micro-labels, `56px` targets, generous spacing |
| Audio-included gameplay WebM (`penunggu_p12_desktop_av.webm`) | PASS | `260,138` bytes, `video/webm;codecs=vp8,opus`, `videoTracks: 1`, `audioTracks: 1`, EBML verified `V_VP8` + `A_OPUS` (`thunder`, `door`, `emf`, `whisper`, `radio`, `sting`) |

## 6. Known Issues & Honest Limitations
1. **Emulation Only (No Physical Phone Benchmarks Yet)**: All mobile/tablet checks ran in headless Chromium on a Linux VM with CPU SwiftShader WebGL. Real-world FPS, thermal throttling, battery drain, notch safe areas, and speaker/headphone audio must be benchmarked on a physical Android/iOS device using the LAN instructions in `PENUNGGU_PHASE1_2_REVIEW.md`.
2. **Main Menu Draw Calls (`197 DC`)**: Menu view sees full exterior + house + moonlight shadow pass (`197 DC`); interior gameplay stays at `136–154 DC` (`mobile_perf`/`low`: `136 DC`, `medium` living room: `143 DC`, `medium` hallway: `154 DC`).
3. **Anti-Aliasing Context Toggle**: Changing MSAA requires a WebGL context reload (labeled `(reload)` in Settings).
4. **LAN HTTP Context on Mobile**: Opening via plain `http://<PC_IP>:4173/` supports full gameplay, touch controls, and Web Audio unlock; some browsers restrict Fullscreen API or motion sensors outside `https://` or `localhost`.
5. **Phase 2 Scope Preserved**: Multiplayer (Socket.IO / WebRTC), additional ghosts/tools/difficulties/maps, and human Malay/Sabah voice acting remain intentionally deferred.
