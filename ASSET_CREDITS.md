# ASSET_CREDITS.md — PENUNGGU

All visual, audio, and code assets in PENUNGGU Phase 1 are original creations produced for this project. No copyrighted game assets, commercial soundtracks, or third-party ripped models/textures are used.

## Generated Original Art (`public/assets/`)
Created specifically for PENUNGGU during development using image generation:
- `family_photo_vintage.jpg` — 1970s faded sepia Sabah family portrait prop
- `family_photo_altered.jpg` — Subtle altered variant used during paranormal events
- `pua_kumbu_textile.jpg` — Traditional Borneo-inspired dark ikat textile texture
- `tikar_mengkuang.jpg` — Woven pandan floor mat texture
- `dossier_pontianak.jpg` — Archival report plate (Pontianak)
- `dossier_pocong.jpg` — Archival report plate (Pocong)
- `dossier_hantu_raya.jpg` — Archival report plate (Hantu Raya)

## Procedural Visual Assets (`src/graphics/`)
- Weathered vertical belian timber planks, floorboards, corrugated zinc roof, woven bamboo wall panels, wet jungle soil/puddles, mossy bathroom tiles, sheer lace curtains, rattan cushions, ceramic jars, electrical fixtures, vehicle liveries, dust motes, sky dome, moon, foliage billboards/fronds, handheld equipment LCD screens — all procedurally synthesized at runtime via HTML5 Canvas and Three.js geometry.

## Procedural Audio (`src/audio/`)
- All ambient night soundscapes, frogs, insects, wind, thunder, drips, footsteps, door hinges, electrical hum, EMF beeps, thermometer clicks, radio static, paranormal events, heartbeat, breath, and menu drone soundtrack are synthesized procedurally at runtime via the Web Audio API.
- *Note*: Spoken Malay/Sabah dialogue cues currently use subtitled atmospheric radio-garbled formant synthesis; human voice acting is planned for Phase 2.

## Original Skinned 3D Investigator Models (`public/models/`)
Procedurally authored binary glTF 2.0 (`.glb`) skinned Southeast Asian human character assets with embedded procedural PBR PNG texture atlases (facial anatomy, eyes, eyebrows, lips, fabric weaves/seams) generated via `scripts/generate_investigator_glbs.mjs` (zero third-party ripped models):
- **Amir** — `investigator_amir_high.glb` (`526.2 KB`, 7,374 tris, `1024px` atlas) / `investigator_amir_low.glb` (`224.7 KB`, 2,804 tris, `512px` atlas) — Field Lead (olive utility jacket, epaulets, dark cargo trousers, field boots)
- **Farah** — `investigator_farah_high.glb` (`543.3 KB`, 7,370 tris, `1024px` atlas) / `investigator_farah_low.glb` (`226.8 KB`, 2,800 tris, `512px` atlas) — Paranormal Researcher (draped navy Malaysian `tudung`/hijab, slate utility vest, dark trousers)
- **Daniel** — `investigator_daniel_high.glb` (`537.6 KB`, 7,654 tris, `1024px` atlas) / `investigator_daniel_low.glb` (`228.7 KB`, 2,900 tris, `512px` atlas) — Technical Specialist (charcoal field shirt, rolled sleeves, wristwatch, tan cargo trousers, belt pouches)
- **Maya** — `investigator_maya_high.glb` (`547.1 KB`, 7,962 tris, `1024px` atlas) / `investigator_maya_low.glb` (`235.4 KB`, 3,072 tris, `512px` atlas) — Folklorist & Archivist (low tied-back bun, burgundy jacket, crossbody archival satchel, dark trousers)

Each model uses a 22-bone skeleton (including `Jaw`, `SocketFlashlight`, and `SocketEquip`) and embeds 12 skinned animation clips: `Idle`, `Walk`, `Run`, `Crouch`, `HoldEquip`, `AimFlashlight`, `Interact`, `Radio`, `Speak`, `Frightened`, `Death`, and `Spectator`.

## Open-Source Libraries
- **Three.js** — MIT License (3D WebGL engine)
- **Rapier3D (`@dimforge/rapier3d-compat`)** — Apache-2.0 License (physics & raycasting)
- **Socket.IO (`socket.io`, `socket.io-client`)** — MIT License (authoritative multiplayer transport)
- **TypeScript / Vite** — Apache-2.0 / MIT License (build tooling)

## Typography
- System-safe cinematic serif & clean sans-serif font stacks with optional Google Fonts enhancement (`Cinzel` / `Inter`, graceful offline fallback to `Georgia, serif` and `system-ui, sans-serif`).
