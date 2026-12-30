import http from 'node:http';
import os from 'node:os';
import { Server } from 'socket.io';
import type {
  AvatarId,
  CreateRoomPayload,
  IceServerConfig,
  JoinRoomPayload,
  PlayerMotionUpdate,
  RoomActionAck,
  RtcSignalPayload,
  VoiceActivityPayload,
} from '../../src/net/protocol.ts';
import { AVATAR_IDS } from '../../src/net/protocol.ts';
import type { DifficultyId, EquipmentId } from '../../src/core/types.ts';
import { GameRoom } from './gameRoom.ts';
import { sanitizeDisplayName, sanitizeRoomCode, SocketRateLimiter } from './rateLimiter.ts';
import { buildEphemeralIceConfig, PUBLIC_STUN_SERVERS } from './turnCredentials.ts';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const CORS_ORIGIN = process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true;
const QA_ENABLED = process.env.ENABLE_QA_HOOKS === '1' && process.env.NODE_ENV !== 'production';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const rooms = new Map<string, GameRoom>();
const socketToRoom = new Map<string, { roomCode: string; playerId: string }>();
const sessionToSocket = new Map<string, string>();
const rateLimiter = new SocketRateLimiter();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `P${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

// Public /ice-config returns STUN-only servers (never exposes static TURN credentials).
// Authenticated room members request short-lived HMAC-SHA1 TURN credentials via Socket.IO `request_ice_config`.
const httpServer = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'penunggu-multiplayer-server',
        version: '2.1.0',
        activeRooms: rooms.size,
        uptimeSec: Math.round(process.uptime()),
      }),
    );
    return;
  }
  if (req.url === '/ice-config') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ iceServers: PUBLIC_STUN_SERVERS }));
    return;
  }
  if (req.url === '/rooms') {
    const pub = [...rooms.values()]
      .filter((r) => r.isPublic && r.phase === 'lobby' && r.players.size < r.maxPlayers)
      .map((r) => r.getPublicSummary());
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ rooms: pub }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('PENUNGGU Authoritative Multiplayer Server v2.0.0 (Socket.IO)\n');
});

const io = new Server(httpServer, {
  cors: {
    origin: CORS_ORIGIN,
    methods: ['GET', 'POST'],
  },
  pingInterval: 10000,
  pingTimeout: 20000,
  maxHttpBufferSize: 1e5,
});

function broadcastPublicRooms(): void {
  const pub = [...rooms.values()]
    .filter((r) => r.isPublic && r.phase === 'lobby' && r.players.size < r.maxPlayers)
    .map((r) => r.getPublicSummary());
  io.emit('public_rooms', pub);
}

io.on('connection', (socket) => {
  const sid = socket.id;

  socket.on('list_public_rooms', (ack?: (res: RoomActionAck<ReturnType<GameRoom['getPublicSummary']>[]>) => void) => {
    if (!rateLimiter.allow(`${sid}:list`, 8, 2)) {
      ack?.({ ok: false, error: 'Rate limit exceeded.' });
      return;
    }
    const pub = [...rooms.values()]
      .filter((r) => r.isPublic && r.phase === 'lobby' && r.players.size < r.maxPlayers)
      .map((r) => r.getPublicSummary());
    ack?.({ ok: true, data: pub });
  });

  socket.on('create_room', (raw: CreateRoomPayload, ack?: (res: RoomActionAck<{ room: ReturnType<GameRoom['getLobbyState']>; playerId: string }>) => void) => {
    if (!rateLimiter.allow(`${sid}:create`, 4, 0.5)) {
      ack?.({ ok: false, error: 'Too many room requests. Please wait.' });
      return;
    }
    const sessionId = typeof raw?.sessionId === 'string' && raw.sessionId.length >= 6 ? raw.sessionId.slice(0, 48) : sid;
    const displayName = sanitizeDisplayName(raw?.displayName, 'Investigator');
    const avatarId: AvatarId = AVATAR_IDS.includes(raw?.avatarId) ? raw.avatarId : 'amir';
    const difficultyId: DifficultyId = raw?.difficultyId === 'professional' ? 'professional' : 'amateur';
    const platform = raw?.platform === 'mobile' ? 'mobile' : 'desktop';

    // Duplicate session prevention: evict previous socket using same sessionId
    evictDuplicateSession(sessionId, sid);
    detachSocketFromCurrentRoom(sid);

    const roomCode = generateRoomCode();
    const room = new GameRoom({
      io,
      roomCode,
      isPublic: Boolean(raw?.isPublic),
      difficultyId,
      hostPlayerId: `p_${sessionId.slice(0, 10)}`,
      onEmpty: (code) => {
        rooms.delete(code);
        broadcastPublicRooms();
      },
    });
    rooms.set(roomCode, room);

    const added = room.addOrReconnectPlayer({
      sessionId,
      socketId: sid,
      displayName,
      avatarId,
      platform,
    });
    if ('error' in added) {
      rooms.delete(roomCode);
      ack?.({ ok: false, error: added.error });
      return;
    }

    socket.join(roomCode);
    socketToRoom.set(sid, { roomCode, playerId: added.player.playerId });
    sessionToSocket.set(sessionId, sid);
    room.broadcastLobbyState();
    broadcastPublicRooms();
    ack?.({ ok: true, data: { room: room.getLobbyState(), playerId: added.player.playerId } });
  });

  socket.on('join_room', (raw: JoinRoomPayload, ack?: (res: RoomActionAck<{ room: ReturnType<GameRoom['getLobbyState']>; playerId: string; reconnected: boolean; snapshot?: ReturnType<GameRoom['buildSnapshot']> }>) => void) => {
    if (!rateLimiter.allow(`${sid}:join`, 6, 1)) {
      ack?.({ ok: false, error: 'Too many join attempts. Please wait.' });
      return;
    }
    const roomCode = sanitizeRoomCode(raw?.roomCode);
    const room = rooms.get(roomCode);
    if (!room) {
      ack?.({ ok: false, error: `Room "${roomCode || '---'}" not found.` });
      return;
    }

    const sessionId = typeof raw?.sessionId === 'string' && raw.sessionId.length >= 6 ? raw.sessionId.slice(0, 48) : sid;
    const displayName = sanitizeDisplayName(raw?.displayName, 'Investigator');
    const avatarId: AvatarId = AVATAR_IDS.includes(raw?.avatarId) ? raw.avatarId : 'amir';
    const platform = raw?.platform === 'mobile' ? 'mobile' : 'desktop';

    evictDuplicateSession(sessionId, sid);
    detachSocketFromCurrentRoom(sid);

    const added = room.addOrReconnectPlayer({
      sessionId,
      socketId: sid,
      displayName,
      avatarId,
      platform,
    });
    if ('error' in added) {
      ack?.({ ok: false, error: added.error });
      return;
    }

    socket.join(roomCode);
    socketToRoom.set(sid, { roomCode, playerId: added.player.playerId });
    sessionToSocket.set(sessionId, sid);
    room.broadcastLobbyState();
    broadcastPublicRooms();

    const snapshot = room.phase === 'playing' ? room.buildSnapshot() : undefined;
    ack?.({
      ok: true,
      data: {
        room: room.getLobbyState(),
        playerId: added.player.playerId,
        reconnected: added.reconnected,
        snapshot,
      },
    });
    if (added.reconnected && room.phase === 'playing') {
      room.broadcastSnapshot();
    }
  });

  socket.on('leave_room', (ack?: (res: RoomActionAck) => void) => {
    detachSocketFromCurrentRoom(sid, true);
    broadcastPublicRooms();
    ack?.({ ok: true });
  });

  socket.on('lobby_update_settings', (patch: { difficultyId?: DifficultyId; isPublic?: boolean }, ack?: (res: RoomActionAck) => void) => {
    if (!rateLimiter.allow(`${sid}:settings`, 10, 4)) return;
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room) {
      ack?.({ ok: false, error: 'Not in a room.' });
      return;
    }
    const err = room.updateLobbySettings(ref.playerId, patch ?? {});
    if (err) {
      ack?.({ ok: false, error: err });
      return;
    }
    broadcastPublicRooms();
    ack?.({ ok: true });
  });

  socket.on('lobby_update_player', (patch: { ready?: boolean; avatarId?: AvatarId; loadout?: EquipmentId[] }, ack?: (res: RoomActionAck) => void) => {
    if (!rateLimiter.allow(`${sid}:pchoice`, 12, 5)) return;
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room) {
      ack?.({ ok: false, error: 'Not in a room.' });
      return;
    }
    const err = room.updatePlayerLobbyChoice(ref.playerId, patch ?? {});
    if (err) {
      ack?.({ ok: false, error: err });
      return;
    }
    ack?.({ ok: true });
  });

  socket.on('start_mission', (ack?: (res: RoomActionAck) => void) => {
    if (!rateLimiter.allow(`${sid}:start`, 3, 0.5)) return;
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room) {
      ack?.({ ok: false, error: 'Not in a room.' });
      return;
    }
    const err = room.startMission(ref.playerId);
    if (err) {
      ack?.({ ok: false, error: err });
      return;
    }
    broadcastPublicRooms();
    ack?.({ ok: true });
  });

  socket.on('return_to_lobby', (ack?: (res: RoomActionAck) => void) => {
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room) {
      ack?.({ ok: false, error: 'Not in a room.' });
      return;
    }
    const err = room.returnToLobby(ref.playerId);
    if (err) {
      ack?.({ ok: false, error: err });
      return;
    }
    broadcastPublicRooms();
    ack?.({ ok: true });
  });

  socket.on('player_motion', (update: PlayerMotionUpdate) => {
    if (!rateLimiter.allow(`${sid}:motion`, 35, 25)) return;
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room) return;
    room.handlePlayerMotion(ref.playerId, update);
  });

  socket.on('world_interact', (payload: { kind: string; id: string; pos?: { x: number; y: number; z: number }; rotY?: number }) => {
    if (!rateLimiter.allow(`${sid}:interact`, 12, 6)) return;
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room || !payload) return;
    room.handleInteract(ref.playerId, payload);
  });

  socket.on('radio_call', () => {
    if (!rateLimiter.allow(`${sid}:radio`, 4, 1)) return;
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room) return;
    room.handleRadioCall(ref.playerId);
  });

  socket.on('journal_update', (payload: Parameters<GameRoom['handleJournalUpdate']>[1]) => {
    if (!rateLimiter.allow(`${sid}:journal`, 16, 8)) return;
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room || !payload) return;
    room.handleJournalUpdate(ref.playerId, payload);
  });

  socket.on('request_extract', (ack?: (res: RoomActionAck) => void) => {
    if (!rateLimiter.allow(`${sid}:extract`, 3, 1)) return;
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room) {
      ack?.({ ok: false, error: 'Not in a room.' });
      return;
    }
    const err = room.handleExtractRequest(ref.playerId);
    if (err) {
      ack?.({ ok: false, error: err });
      return;
    }
    ack?.({ ok: true });
  });

  // Phase 2.1 Stabilization: Authenticated short-lived HMAC-SHA1 TURN credentials
  socket.on('request_ice_config', (ack?: (res: RoomActionAck<{ iceServers: IceServerConfig[]; expiresAtSec: number | null }>) => void) => {
    if (!rateLimiter.allow(`${sid}:ice`, 6, 1)) {
      ack?.({ ok: false, error: 'Rate limit exceeded.' });
      return;
    }
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room || !room.players.has(ref.playerId)) {
      ack?.({ ok: false, error: 'Join a room before requesting relay credentials.' });
      return;
    }
    const cfg = buildEphemeralIceConfig(ref.playerId);
    ack?.({ ok: true, data: { iceServers: cfg.iceServers, expiresAtSec: cfg.expiresAtSec } });
  });

  // Phase 2.1: WebRTC Peer-to-Peer Signaling (room-scoped + server-enforced dead-player isolation!)
  for (const sigEvent of ['rtc_offer', 'rtc_answer', 'rtc_ice'] as const) {
    socket.on(sigEvent, (payload: RtcSignalPayload) => {
      if (!rateLimiter.allow(`${sid}:rtc`, 60, 30)) return;
      const ref = socketToRoom.get(sid);
      const room = ref ? rooms.get(ref.roomCode) : undefined;
      if (!ref || !room || !payload?.targetPlayerId) return;
      const sender = room.players.get(ref.playerId);
      const target = room.players.get(payload.targetPlayerId);
      if (!sender || !target || !target.connected) return;
      // Enforce dead-player communication restriction at the signaling/peer-routing level:
      // Living players can ONLY signal living players; dead spectators can ONLY signal dead spectators.
      if (room.phase === 'playing' && sender.alive !== target.alive) {
        return;
      }
      io.to(target.socketId).emit(sigEvent, {
        ...payload,
        fromPlayerId: ref.playerId,
      });
    });
  }

  // Phase 2.1: Voice activity metadata for UI indicators & server-authoritative Ghost Hearing
  socket.on('voice_activity', (payload: VoiceActivityPayload) => {
    if (!rateLimiter.allow(`${sid}:voice`, 25, 16)) return;
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room || !payload) return;
    room.handleVoiceActivity(ref.playerId, payload);
  });

  socket.on('qa_command', (payload: { cmd: string; arg?: Record<string, unknown> }, ack?: (res: RoomActionAck) => void) => {
    if (!QA_ENABLED) {
      ack?.({ ok: false, error: 'QA commands are disabled in production.' });
      return;
    }
    const ref = socketToRoom.get(sid);
    const room = ref ? rooms.get(ref.roomCode) : undefined;
    if (!ref || !room || !payload?.cmd) {
      ack?.({ ok: false, error: 'Unavailable' });
      return;
    }
    const ok = room.handleQaCommand(payload.cmd, payload.arg);
    ack?.({ ok });
  });

  socket.on('disconnect', () => {
    rateLimiter.clearPrefix(`${sid}:`);
    const ref = socketToRoom.get(sid);
    socketToRoom.delete(sid);
    for (const [sess, sId] of sessionToSocket.entries()) {
      if (sId === sid) sessionToSocket.delete(sess);
    }
    if (ref) {
      const room = rooms.get(ref.roomCode);
      if (room) {
        room.markDisconnected(sid);
        broadcastPublicRooms();
      }
    }
  });
});

function evictDuplicateSession(sessionId: string, newSocketId: string): void {
  const prevSid = sessionToSocket.get(sessionId);
  if (prevSid && prevSid !== newSocketId) {
    const prevSock = io.sockets.sockets.get(prevSid);
    if (prevSock) {
      prevSock.emit('session_replaced', { reason: 'Connected from another tab or device.' });
      prevSock.disconnect(true);
    }
  }
}

function detachSocketFromCurrentRoom(socketId: string, explicitLeave = false): void {
  const ref = socketToRoom.get(socketId);
  if (!ref) return;
  socketToRoom.delete(socketId);
  const sock = io.sockets.sockets.get(socketId);
  sock?.leave(ref.roomCode);
  const room = rooms.get(ref.roomCode);
  if (room) {
    if (explicitLeave) {
      room.leavePlayer(ref.playerId);
    } else {
      room.markDisconnected(socketId);
    }
  }
}

function getLanIps(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.family === 'IPv4' && !addr.internal) ips.push(addr.address);
    }
  }
  return ips;
}

httpServer.listen(PORT, HOST, () => {
  console.log(`\n[PENUNGGU] Authoritative Multiplayer Server v2.0.0 listening on http://${HOST}:${PORT}`);
  const lans = getLanIps();
  if (lans.length > 0) {
    console.log(`[PENUNGGU] Local Wi-Fi LAN URLs: ${lans.map((ip) => `http://${ip}:${PORT}`).join(', ')}`);
  }
});

process.on('SIGINT', () => {
  for (const room of rooms.values()) room.destroy();
  io.close();
  httpServer.close(() => process.exit(0));
});
