# PENUNGGU

Original Malaysian & Bornean first-person paranormal investigation horror game built with Three.js, TypeScript, Vite, Rapier3D, Web Audio API, and Node.js + Socket.IO authoritative multiplayer.

- **Current Milestone:** **Phase 2.1 — Voice Communication, Character Overhaul & Multiplayer Immersion** (1–4 player WebRTC proximity voice + walkie-talkie, ghost hearing AI, overhauled skinned LOD investigator characters, volumetric Fresnel remote flashlights).
- **Live Frontend (GitHub Pages):** **https://luard333.github.io/penunggu/**
  > **Note:** GitHub Pages hosts the static frontend only. Online multiplayer requires connecting the frontend to a separately hosted Node.js + Socket.IO backend (see [Online Multiplayer Deployment](#online-multiplayer-deployment)).

## Controls
- **Desktop:** `WASD` move, `Shift` sprint, `Ctrl` crouch, `F` flashlight, `1–3` equipment, `LMB / U` use equipment, `E` interact, `G` drop equipment, `J` journal, **`V` proximity voice PTT**, **`B` walkie-talkie PTT**, `Q` cycle spectator camera (when dead), `Esc` pause.
- **Mobile / Tablet:** Landscape multitouch joystick + camera drag pad + touch action buttons + dedicated **`MIC`** (proximity) & **`TX`** (walkie-talkie) hold-to-talk buttons (`?mobile=1` forces touch layout on desktop).

---

## Local Development (Single-Player & Multiplayer)

### 1. Start the Authoritative Multiplayer Server (`port 3001`)
Requires **Node.js 22.18+ / 24+** (native TypeScript execution) or `tsc` build.
```bash
cd server
npm install
npm start
```
The server starts on `http://0.0.0.0:3001`, prints your PC's LAN IPv4 address(es), and exposes `/health` and `/rooms`.

### 2. Start the Frontend (`port 5173`)
In a second terminal from the repository root:
```bash
npm install
npm run dev -- --host 0.0.0.0
```
Open **http://localhost:5173** on your PC. Click **MULTIPLAYER** in the Main Menu — the client automatically resolves `http://<current-hostname>:3001` (or you can type any server URL in the Lobby).

---

## Playing on Physical Phones over Wi-Fi (LAN)

1. Connect your PC and Android/iOS phone(s) to the **same Wi-Fi network**.
2. Start the multiplayer server (`cd server && npm start`) and note the LAN IP printed in the console (e.g. `192.168.1.42`).
3. Start the frontend bound to all interfaces:
   ```bash
   npm run dev -- --host 0.0.0.0
   ```
   *(Or build and preview: `npm run build && npm run preview -- --host 0.0.0.0 --port 4173`)*
4. **Windows Firewall:** Allow inbound TCP traffic on ports `3001` (Socket.IO server) and `5173` (or `4173` for preview) for your Private Wi-Fi profile if prompted.
5. On your phone browser (Chrome on Android, Safari on iOS), open:
   ```
   http://<YOUR_PC_LAN_IP>:5173/?server=http://<YOUR_PC_LAN_IP>:3001
   ```
   *(Replace `<YOUR_PC_LAN_IP>` with your PC's IPv4 address, e.g. `192.168.1.42`.)*
6. Rotate phone to **landscape**, tap **MULTIPLAYER**, and join the 6-character room code created on your PC (or create a room on your phone and join from desktop).
7. Recommended phone settings: **Settings → Preset: Mobile Performance** (`30 FPS` cap, DPR `1.0`, `0.7×` resolution scale) for smooth battery-friendly sessions.

---

## Online Multiplayer Deployment

GitHub Pages is a static file host and **cannot** run the authoritative Node.js Socket.IO server. Online cross-platform multiplayer uses a **separated two-tier architecture**:

1. **Static Frontend (`dist/`)** → Hosted on **GitHub Pages** (`https://luard333.github.io/penunggu/`), Cloudflare Pages, or Netlify.
2. **Authoritative Game Server (`server/`)** → Hosted on a Node.js platform with persistent WebSocket support (**Render**, **Railway**, **Fly.io**, or a Linux VPS behind Nginx/Caddy with TLS).

### Backend Environment Variables (`server/`)
| Variable | Example | Purpose |
|---|---|---|
| `PORT` | `3001` (or platform `$PORT`) | HTTP + Socket.IO listen port |
| `HOST` | `0.0.0.0` | Network interface bind |
| `CORS_ORIGIN` | `https://luard333.github.io` | Allowed frontend origin(s), comma-separated (`*` for open LAN/dev) |
| `TURN_URL` | `turns:your-turn.example.com:5349` | Optional TURN/TURNS relay URL(s) for strict symmetric NAT / cellular networks |
| `TURN_SHARED_SECRET` | `<coturn-static-auth-secret>` | Shared HMAC-SHA1 secret used to mint short-lived authenticated TURN credentials (never exposed on public `/ice-config`) |
| `TURN_TTL_SEC` | `600` | Ephemeral TURN credential lifetime in seconds (`60–3600`, default `600s`) |

## Automated Testing
```bash
# Server unit & production security tests (movement validation, HMAC TURN, prod QA lockout)
npm run test:server

# End-to-end multiplayer stabilization suite (production QA removal, VAD, mic test isolation, focus mute, reconciliation, dead-player peer isolation)
npm run test:e2e
```

> **Important (HTTPS, WSS & TURN):**
> - Browsers require **`https://`** (or `localhost`) for `navigator.mediaDevices.getUserMedia` microphone access. Always serve both frontend and backend over **HTTPS / WSS** in online deployments.
> - Default Google STUN works on most home Wi-Fi routers, but **strict corporate/mobile NATs require a TURN relay** (e.g. Coturn, Metered, Cloudflare Calls, or Twilio) configured via `TURN_URL` / `ICE_SERVERS`. If voice or mic access is unavailable/denied, gameplay continues normally without disconnecting.

### Connecting the Deployed Frontend
- **Build-time default:** Set `VITE_MULTIPLAYER_URL=https://your-penunggu-server.onrender.com` before running `npm run build` (e.g. in GitHub Actions repository variables).
- **Runtime override:** Append `?server=https://your-penunggu-server.onrender.com` to the URL or enter the backend URL directly in the in-game Multiplayer Lobby **Server URL** field.

> **Important:** Always serve the backend over **`https://` (WSS)** when the frontend is served over `https://` (such as GitHub Pages) to avoid browser mixed-content blocking.
