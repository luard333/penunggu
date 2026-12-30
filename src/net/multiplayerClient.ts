import { io, type Socket } from 'socket.io-client';
import type {
  BehaviorClueId,
  ContractDef,
  DifficultyId,
  EquipmentId,
  EvidenceId,
  GhostSpeciesId,
  Vec3,
} from '../core/types';
import type {
  AvatarId,
  IceServerConfig,
  LobbyRoomState,
  MultiplayerMissionResult,
  PersonalHallucinationEvent,
  PlayerMotionUpdate,
  PlayerReconcilePayload,
  PublicRoomSummary,
  RoomActionAck,
  RtcSignalPayload,
  SharedWorldEvent,
  VoiceChannel,
  WorldSnapshot,
} from './protocol';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

const SERVER_URL_KEY = 'penunggu_mp_server_url_v1';
const DISPLAY_NAME_KEY = 'penunggu_mp_name_v1';
const SESSION_KEY = 'penunggu_mp_session_v1';

export function getOrCreateSessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_KEY);
    if (existing && existing.length >= 8) return existing;
    const id = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getDefaultServerUrl(): string {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get('server');
  if (fromQuery) return fromQuery.replace(/\/$/, '');

  const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_MULTIPLAYER_URL;
  if (envUrl) return envUrl.replace(/\/$/, '');

  try {
    const saved = localStorage.getItem(SERVER_URL_KEY);
    if (saved) return saved.replace(/\/$/, '');
  } catch {
    // ignore
  }

  const host = window.location.hostname || 'localhost';
  const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
  return `${proto}//${host}:3001`;
}

export function saveServerUrl(url: string): void {
  try {
    localStorage.setItem(SERVER_URL_KEY, url.trim().replace(/\/$/, ''));
  } catch {
    // ignore
  }
}

export function loadSavedDisplayName(): string {
  try {
    return localStorage.getItem(DISPLAY_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function saveDisplayName(name: string): void {
  try {
    localStorage.setItem(DISPLAY_NAME_KEY, name.trim().slice(0, 18));
  } catch {
    // ignore
  }
}

export interface MultiplayerClientCallbacks {
  onStatusChange: (status: ConnectionStatus, detail?: string) => void;
  onPublicRooms: (rooms: PublicRoomSummary[]) => void;
  onLobbyState: (room: LobbyRoomState) => void;
  onMissionStarted: (payload: { contract: ContractDef; snapshot: WorldSnapshot }) => void;
  onWorldSnapshot: (snapshot: WorldSnapshot) => void;
  onWorldEvent: (ev: SharedWorldEvent) => void;
  onPersonalHallucination: (ev: PersonalHallucinationEvent) => void;
  onPlayerDied: (payload: { playerId: string; displayName: string; pos: Vec3 }) => void;
  onMissionResults: (result: MultiplayerMissionResult) => void;
  onReturnedToLobby: (room: LobbyRoomState) => void;
  onRoomNotice: (notice: { type: string; playerName: string }) => void;
  onSessionReplaced: (reason: string) => void;
  onRtcSignal?: (kind: 'rtc_offer' | 'rtc_answer' | 'rtc_ice', payload: RtcSignalPayload) => void;
  onPlayerReconcile?: (payload: PlayerReconcilePayload) => void;
}

export class MultiplayerClient {
  private socket: Socket | null = null;
  private callbacks: MultiplayerClientCallbacks;
  readonly sessionId: string;

  serverUrl: string;
  status: ConnectionStatus = 'disconnected';
  statusDetail = '';
  playerId: string | null = null;
  currentRoomCode: string | null = null;
  lobbyState: LobbyRoomState | null = null;
  publicRooms: PublicRoomSummary[] = [];
  lastDisplayName = loadSavedDisplayName() || `Agent${Math.floor(100 + Math.random() * 899)}`;
  lastAvatarId: AvatarId = 'amir';
  lastPlatform: 'desktop' | 'mobile' = 'desktop';
  rttMs = 0;

  private lastMotionSentMs = 0;

  constructor(callbacks: MultiplayerClientCallbacks) {
    this.callbacks = callbacks;
    this.sessionId = getOrCreateSessionId();
    this.serverUrl = getDefaultServerUrl();
  }

  connect(url?: string): void {
    if (url) {
      this.serverUrl = url.trim().replace(/\/$/, '');
      saveServerUrl(this.serverUrl);
    }
    this.disconnect();
    this.setStatus('connecting');

    const sock = io(this.serverUrl, {
      transports: ['websocket', 'polling'],
      timeout: 8000,
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 1200,
      reconnectionDelayMax: 5000,
    });
    this.socket = sock;

    sock.on('connect', () => {
      this.setStatus('connected');
      this.refreshPublicRooms();
      // Auto-rejoin room cleanly if reconnecting after brief drop
      if (this.currentRoomCode) {
        void this.joinRoom({
          roomCode: this.currentRoomCode,
          displayName: this.lastDisplayName,
          avatarId: this.lastAvatarId,
          platform: this.lastPlatform,
        });
      }
    });

    sock.on('connect_error', (err) => {
      this.setStatus('error', err.message || 'Cannot reach multiplayer server');
    });

    sock.on('disconnect', (reason) => {
      if (reason === 'io client disconnect') {
        this.setStatus('disconnected');
      } else {
        this.setStatus('reconnecting', reason);
      }
    });

    sock.io.on('reconnect_attempt', () => {
      this.setStatus('reconnecting', 'Reconnecting...');
    });

    sock.io.on('reconnect_failed', () => {
      this.setStatus('error', 'Connection timed out.');
    });

    sock.on('public_rooms', (list: PublicRoomSummary[]) => {
      this.publicRooms = list;
      this.callbacks.onPublicRooms(list);
    });

    sock.on('lobby_state', (room: LobbyRoomState) => {
      this.lobbyState = room;
      this.currentRoomCode = room.roomCode;
      this.callbacks.onLobbyState(room);
    });

    sock.on('mission_started', (payload: { contract: ContractDef; snapshot: WorldSnapshot }) => {
      this.callbacks.onMissionStarted(payload);
    });

    sock.on('world_snapshot', (snap: WorldSnapshot) => {
      this.rttMs = Math.max(1, Math.min(999, Math.abs(Date.now() - snap.serverTimeMs)));
      this.callbacks.onWorldSnapshot(snap);
    });

    sock.on('world_event', (ev: SharedWorldEvent) => {
      this.callbacks.onWorldEvent(ev);
    });

    sock.on('personal_hallucination', (ev: PersonalHallucinationEvent) => {
      this.callbacks.onPersonalHallucination(ev);
    });

    sock.on('player_died', (payload: { playerId: string; displayName: string; pos: Vec3 }) => {
      this.callbacks.onPlayerDied(payload);
    });

    sock.on('mission_results', (res: MultiplayerMissionResult) => {
      this.callbacks.onMissionResults(res);
    });

    sock.on('returned_to_lobby', (room: LobbyRoomState) => {
      this.lobbyState = room;
      this.callbacks.onReturnedToLobby(room);
    });

    sock.on('room_notice', (notice: { type: string; playerName: string }) => {
      this.callbacks.onRoomNotice(notice);
    });

    sock.on('session_replaced', (payload: { reason: string }) => {
      this.currentRoomCode = null;
      this.lobbyState = null;
      this.callbacks.onSessionReplaced(payload.reason);
    });

    sock.on('rtc_offer', (payload: RtcSignalPayload) => {
      this.callbacks.onRtcSignal?.('rtc_offer', payload);
    });
    sock.on('rtc_answer', (payload: RtcSignalPayload) => {
      this.callbacks.onRtcSignal?.('rtc_answer', payload);
    });
    sock.on('rtc_ice', (payload: RtcSignalPayload) => {
      this.callbacks.onRtcSignal?.('rtc_ice', payload);
    });
    sock.on('player_reconcile', (payload: PlayerReconcilePayload) => {
      this.callbacks.onPlayerReconcile?.(payload);
    });
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.setStatus('disconnected');
  }

  private setStatus(status: ConnectionStatus, detail = ''): void {
    this.status = status;
    this.statusDetail = detail;
    this.callbacks.onStatusChange(status, detail);
  }

  refreshPublicRooms(): void {
    if (!this.socket?.connected) return;
    this.socket.emit('list_public_rooms', (res: RoomActionAck<PublicRoomSummary[]>) => {
      if (res?.ok && res.data) {
        this.publicRooms = res.data;
        this.callbacks.onPublicRooms(res.data);
      }
    });
  }

  createRoom(opts: {
    displayName: string;
    avatarId: AvatarId;
    isPublic: boolean;
    difficultyId: DifficultyId;
    platform: 'desktop' | 'mobile';
  }): Promise<RoomActionAck<{ room: LobbyRoomState; playerId: string }>> {
    this.lastDisplayName = opts.displayName;
    this.lastAvatarId = opts.avatarId;
    this.lastPlatform = opts.platform;
    saveDisplayName(opts.displayName);
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve({ ok: false, error: 'Not connected to multiplayer server.' });
        return;
      }
      this.socket.emit(
        'create_room',
        { ...opts, sessionId: this.sessionId },
        (res: RoomActionAck<{ room: LobbyRoomState; playerId: string }>) => {
          if (res?.ok && res.data) {
            this.playerId = res.data.playerId;
            this.lobbyState = res.data.room;
            this.currentRoomCode = res.data.room.roomCode;
          }
          resolve(res ?? { ok: false, error: 'No response from server.' });
        },
      );
    });
  }

  joinRoom(opts: {
    roomCode: string;
    displayName: string;
    avatarId: AvatarId;
    platform: 'desktop' | 'mobile';
  }): Promise<RoomActionAck<{ room: LobbyRoomState; playerId: string; reconnected: boolean; snapshot?: WorldSnapshot }>> {
    this.lastDisplayName = opts.displayName;
    this.lastAvatarId = opts.avatarId;
    this.lastPlatform = opts.platform;
    saveDisplayName(opts.displayName);
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve({ ok: false, error: 'Not connected to multiplayer server.' });
        return;
      }
      this.socket.emit(
        'join_room',
        { ...opts, sessionId: this.sessionId },
        (res: RoomActionAck<{ room: LobbyRoomState; playerId: string; reconnected: boolean; snapshot?: WorldSnapshot }>) => {
          if (res?.ok && res.data) {
            this.playerId = res.data.playerId;
            this.lobbyState = res.data.room;
            this.currentRoomCode = res.data.room.roomCode;
          }
          resolve(res ?? { ok: false, error: 'No response from server.' });
        },
      );
    });
  }

  leaveRoom(): Promise<void> {
    this.currentRoomCode = null;
    this.lobbyState = null;
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve();
        return;
      }
      this.socket.emit('leave_room', () => resolve());
    });
  }

  updateLobbySettings(patch: { difficultyId?: DifficultyId; isPublic?: boolean }): Promise<RoomActionAck> {
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve({ ok: false, error: 'Disconnected.' });
        return;
      }
      this.socket.emit('lobby_update_settings', patch, (res: RoomActionAck) => resolve(res ?? { ok: false }));
    });
  }

  updatePlayerChoice(patch: { ready?: boolean; avatarId?: AvatarId; loadout?: EquipmentId[] }): Promise<RoomActionAck> {
    if (patch.avatarId) this.lastAvatarId = patch.avatarId;
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve({ ok: false, error: 'Disconnected.' });
        return;
      }
      this.socket.emit('lobby_update_player', patch, (res: RoomActionAck) => resolve(res ?? { ok: false }));
    });
  }

  startMission(): Promise<RoomActionAck> {
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve({ ok: false, error: 'Disconnected.' });
        return;
      }
      this.socket.emit('start_mission', (res: RoomActionAck) => resolve(res ?? { ok: false }));
    });
  }

  returnToLobby(): Promise<RoomActionAck> {
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve({ ok: false, error: 'Disconnected.' });
        return;
      }
      this.socket.emit('return_to_lobby', (res: RoomActionAck) => resolve(res ?? { ok: false }));
    });
  }

  sendMotionThrottled(update: PlayerMotionUpdate, force = false): void {
    if (!this.socket?.connected) return;
    const now = performance.now();
    if (!force && now - this.lastMotionSentMs < 65) return; // ~15 Hz cap, FPS-independent!
    this.lastMotionSentMs = now;
    this.socket.emit('player_motion', update);
  }

  sendInteract(payload: { kind: string; id: string; pos?: Vec3; rotY?: number }): void {
    if (!this.socket?.connected) return;
    this.socket.emit('world_interact', payload);
  }

  sendRadioCall(): void {
    if (!this.socket?.connected) return;
    this.socket.emit('radio_call');
  }

  sendJournalUpdate(payload: {
    evidence?: { id: EvidenceId; status: 'unknown' | 'confirmed' | 'ruled_out' };
    clue?: { id: BehaviorClueId; value: boolean };
    guess?: GhostSpeciesId | null;
  }): void {
    if (!this.socket?.connected) return;
    this.socket.emit('journal_update', payload);
  }

  requestExtract(): Promise<RoomActionAck> {
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve({ ok: false, error: 'Disconnected.' });
        return;
      }
      this.socket.emit('request_extract', (res: RoomActionAck) => resolve(res ?? { ok: false }));
    });
  }

  sendRtcSignal(kind: 'rtc_offer' | 'rtc_answer' | 'rtc_ice', payload: RtcSignalPayload): void {
    if (!this.socket?.connected) return;
    this.socket.emit(kind, payload);
  }

  sendVoiceActivity(channel: VoiceChannel, level: number, speaking: boolean): void {
    if (!this.socket?.connected) return;
    this.socket.emit('voice_activity', { channel, level, speaking });
  }

  requestAuthenticatedIceServers(): Promise<{ iceServers: IceServerConfig[]; expiresAtSec: number | null }> {
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve({ iceServers: [], expiresAtSec: null });
        return;
      }
      this.socket.emit(
        'request_ice_config',
        (res: RoomActionAck<{ iceServers: IceServerConfig[]; expiresAtSec: number | null }>) => {
          if (res?.ok && res.data) {
            resolve(res.data);
          } else {
            resolve({ iceServers: [], expiresAtSec: null });
          }
        },
      );
    });
  }

  async fetchIceServers(): Promise<IceServerConfig[]> {
    // Prefer authenticated ephemeral TURN credentials when in a room; fall back to public STUN
    if (this.socket?.connected && this.currentRoomCode) {
      const auth = await this.requestAuthenticatedIceServers();
      if (auth.iceServers.length > 0) return auth.iceServers;
    }
    try {
      const resp = await fetch(`${this.serverUrl}/ice-config`);
      if (!resp.ok) return [];
      const data = (await resp.json()) as { iceServers?: IceServerConfig[] };
      return Array.isArray(data.iceServers) ? data.iceServers : [];
    } catch {
      return [];
    }
  }

  sendQaCommand(cmd: string, arg?: Record<string, unknown>): Promise<RoomActionAck> {
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve({ ok: false, error: 'Disconnected.' });
        return;
      }
      this.socket.emit('qa_command', { cmd, arg }, (res: RoomActionAck) => resolve(res ?? { ok: false }));
    });
  }
}
