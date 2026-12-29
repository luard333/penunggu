# GAME_DESIGN.md — PENUNGGU

## 1. Creative Vision
**PENUNGGU** is a serious, atmospheric, grounded first-person paranormal investigation game rooted in Malaysian and Bornean folklore. It favors slow-burn dread, humid nocturnal tropical architecture, tactile physical equipment, and fair logical deduction over cheap jumpscares or cartoonish monsters.

- **Setting**: Rural Sabah / Borneo, Malaysia — abandoned stilt timber houses, wet earth, dense banana & coconut groves, misty ridges.
- **Color Palette**: Obsidian `#0A0D0B`, Forest `#18221B`, Moss `#64705E`, Ash `#D4D5CD`, Blood `#782E2E`.
- **Languages**: English (`EN`) and Bahasa Melayu (`BM`, with natural Sabah phrasing where appropriate).

## 2. Phase 1 Vertical Slice Scope
- **Map**: `RUMAH TERBIAR` — Expanded Abandoned Sabah Kampung Homestead on stilts (`19.0m × 22.4m` elevated deck across Front Veranda, West Side Veranda, Guest Parlour / `Anjung Tamu`, Main Living Hall, Second Bedroom, Central Gallery, Master Bedroom, Sewing & Third Bedroom, Dining Hall, Storage Room, Wet Kitchen, and Bathroom, set inside a `62m × 80m` tropical compound featuring the West Banana Grove, enterable Orchard Shed / `Bangsal Kebun`, East Coconut Yard & `Wakaf` pavilion, Backyard Well & Firewood/Generator Shed, and Investigation Van Safe Zone).
- **Ghost Roster (Phase 1)**:
  - **Pontianak** — Evidence: `EMF_5`, `SPIRIT_RADIO`, `DOOR_TRACE`
  - **Pocong** — Evidence: `FREEZING`, `SPIRIT_RADIO`, `DOOR_TRACE`
  - **Hantu Raya** — Evidence: `EMF_5`, `FREEZING`, `DOOR_TRACE`
  - *All 3 are eligible on every difficulty. Manifestations share a neutral dark silhouette / veiled shadow pool.*
- **Planned Roster (Phase 2+)**: Toyol, Penanggal, Balan-Balan, Hantu Galah, Pelesit, Polong, Hantu Air.
- **Difficulties (Phase 1)**:
  - `AMATEUR` (5 min prep, 3 reliable evidences, low hunt frequency, 1× reward)
  - `PROFESSIONAL` (1 min prep, 2 reliable evidences + consistent behavioral deduction, higher aggression, limited safe hiding grace, 3× reward)
- **Planned Difficulties**: Investigator (2×), Nightmare (5×), Malam Terkutuk (10×).
- **Personalities (Randomized Independently)**: Passive, Playful, Deceptive, Aggressive, Territorial, Unpredictable.

## 3. Core Investigation Loop
1. Preview cinematic 3D menu (`RUMAH TERBIAR` at night).
2. Select contract & difficulty (`AMATEUR` / `PROFESSIONAL`).
3. Spawn inside Investigation Van safe zone (read ambient sanity/fear vitals on van terminal).
4. Enter house, explore rooms, manage lights/fusebox, locate ghost room via EMF, Thermometer, Spirit Radio, and flashlight inspection of disturbed doors (`DOOR_TRACE`).
5. Record confirmed evidence & behavioral notes in Ghost Journal (`J`).
6. Survive paranormal events and hunting phases using line-of-sight breaks, crouching, hiding wardrobes, turning off flashlight, or exiting to the safe zone (during non-locked intervals).
7. Return to van terminal to submit identification & extract.
8. Review dossier reveal, optional objective bonus, RM & XP payout, and unlock tracking.

## 4. Secondary Behavioral Clues (Used on Professional)
No single sound or sighting reveals a ghost. Across repeated observations:
- **Pontianak**: Favors veranda/window rooms, silent calm lulls before fast glide lunges, elevated hunt pressure when isolated in the dark.
- **Pocong**: Anchored tightly to home room, deeper non-freezing ambient cooling, rhythmic heavy single-thud hop cadence during hunts, favors low/rear rooms.
- **Hantu Raya**: Heavy electrical/fusebox interference, frequent forceful door slams, reacts aggressively to nearby switched-on lights, heavier double-stride cadence.

## 5. Controls
| Key | Action |
|---|---|
| `WASD` | Move |
| `Mouse` | Look (Click to lock pointer; drag fallback supported) |
| `Shift` | Sprint (consumes stamina) |
| `Ctrl` / `C` | Crouch (quieter footsteps, lower profile) |
| `F` | Toggle Flashlight (held in left hand) |
| `1` / `2` / `3` | Equip EMF Reader / Thermometer / Spirit Radio |
| `Left Click` | Activate / Use equipped tool (e.g. Radio sweep / Ask callout) |
| `E` | Interact (doors, light switches, fusebox, wardrobes, pickup, van terminal, inspect photo) |
| `G` | Drop active equipment into the world |
| `J` | Open / Close Ghost Journal |
| `Esc` | Pause / Release pointer |
