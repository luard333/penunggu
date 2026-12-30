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
Procedurally authored binary glTF 2.0 (`.glb`) skinned character assets generated via `scripts/generate_investigator_glbs.mjs` (zero third-party ripped models):
- `investigator_amir.glb` (`55.3 KB`, 619 verts, 1,056 tris, 20 bones, 8 animation clips) — Field Lead (olive utility jacket & dark cargo trousers)
- `investigator_farah.glb` (`59.0 KB`, 676 verts, 1,154 tris, 20 bones, 8 animation clips) — Paranormal Researcher (sculpted navy `tudung`/hijab & slate vest)
- `investigator_daniel.glb` (`56.7 KB`, 643 verts, 1,068 tris, 20 bones, 8 animation clips) — Tech Specialist (charcoal field shirt & tan tactical cargo)
- `investigator_maya.glb` (`58.8 KB`, 675 verts, 1,128 tris, 20 bones, 8 animation clips) — Folklorist / Archivist (burgundy utility jacket, low bun & archival satchel)

Each model embeds 8 skinned animations: `Idle`, `Walk`, `Run`, `Crouch`, `HoldEquip`, `AimFlashlight`, `Interact`, and `Death`.

## Open-Source Libraries
- **Three.js** — MIT License (3D WebGL engine)
- **Rapier3D (`@dimforge/rapier3d-compat`)** — Apache-2.0 License (physics & raycasting)
- **Socket.IO (`socket.io`, `socket.io-client`)** — MIT License (authoritative multiplayer transport)
- **TypeScript / Vite** — Apache-2.0 / MIT License (build tooling)

## Typography
- System-safe cinematic serif & clean sans-serif font stacks with optional Google Fonts enhancement (`Cinzel` / `Inter`, graceful offline fallback to `Georgia, serif` and `system-ui, sans-serif`).
