# AGENTS.md — PENUNGGU Development Guidelines

## Project Identity
**PENUNGGU** is an original Malaysian & Bornean first-person psychological horror paranormal investigation game built in Three.js, TypeScript, Vite, Rapier3D, and Web Audio API.

## Architectural Rules
1. **Single Source of Truth**: `src/data/mapLayout.ts` drives 3D visual geometry, Rapier physics colliders, navigation graph waypoints, room temperature zones, and audio occlusion wall segments.
2. **Non-Obvious Ghost Identity**: Never bind a species-unique sound or traditional folklore sprite directly to the ghost entity during active investigation. Use the shared paranormal event pool (`src/gameplay/eventDirector.ts`) and shared apparition pool (`src/gameplay/ghostAI.ts`). Folklore dossier illustrations appear only in completed investigation reports.
3. **Strict Difficulty Fairness**: All ghost species are eligible on every difficulty. Reduced evidence on higher difficulties must always be paired with distinguishable, consistent secondary behavioral traits.
4. **TypeScript Constraints**: `verbatimModuleSyntax: true`, `erasableSyntaxOnly: true` (use `as const` objects instead of `enum`, explicit fields instead of parameter properties), `noUnusedLocals: true`, `noUnusedParameters: true`.
5. **Performance Discipline**: Target 60 FPS @ 1920x1080 Medium on Ryzen 5 3600 + GTX 1650 Super. Prefer instancing for foliage/debris, pooled lights, Canvas PBR maps with quality-tier sizing, frustum culling, and zero expensive multi-pass bloom composers.
6. **Honest Reporting**: Clearly mark Phase 2 features (multiplayer, proximity voice, additional maps, remaining 7 ghosts, remaining 5 tools) as planned — never mock them as complete.
