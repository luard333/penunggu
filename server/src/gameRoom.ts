import type { Server } from 'socket.io';
import { clamp, distXZ, SeededRng } from '../../src/core/math.ts';
import type {
  BehaviorClueId,
  ContractDef,
  DifficultyDef,
  DifficultyId,
  EquipmentId,
  EvidenceId,
  GhostProfile,
  GhostSpeciesId,
  GhostState,
  PersonalityDef,
  RoomId,
  Vec3,
  WaypointDef,
} from '../../src/core/types.ts';
import { generateContract } from '../../src/data/contracts.ts';
import { DIFFICULTIES } from '../../src/data/difficulties.ts';
import { GHOST_LIST } from '../../src/data/ghosts.ts';
import {
  DECK_Y,
  DOORS,
  FUSEBOX_POS,
  getRoomAtPosition,
  HIDING_SPOTS,
  INTERIOR_ROOMS,
  isInsideHouse,
  PLAYER_SPAWN_POS,
  ROOM_BY_ID,
  ROOMS,
  SHED_BOUNDS,
  WAYPOINT_BY_ID,
  WAYPOINTS,
} from '../../src/data/mapLayout.ts';
import { PERSONALITY_LIST } from '../../src/data/personalities.ts';
import { buildEvidencePlan, EvidenceSystem } from '../../src/gameplay/evidence.ts';
import type {
  AvatarId,
  DoorNetState,
  DroppedToolNetState,
  HallucinationKind,
  LobbyPlayerInfo,
  LobbyRoomState,
  MultiplayerMissionResult,
  PersonalHallucinationEvent,
  PlayerAnimState,
  PlayerMissionOutcome,
  PlayerMotionUpdate,
  PropNetState,
  PublicRoomSummary,
  RemotePlayerSnapshot,
  RoomPhase,
  SharedJournalSnapshot,
  SharedWorldEvent,
  VoiceActivityPayload,
  VoiceChannel,
  WorldSnapshot,
} from '../../src/net/protocol.ts';
import { AVATAR_IDS } from '../../src/net/protocol.ts';
import { hasServerLineOfSight, validatePlayerStep } from './serverPhysics.ts';

export interface ServerPlayer {
  playerId: string;
  sessionId: string;
  socketId: string;
  displayName: string;
  avatarId: AvatarId;
  platform: 'desktop' | 'mobile';
  ready: boolean;
  connected: boolean;
  disconnectedAtMs: number | null;
  alive: boolean;
  pos: Vec3;
  yaw: number;
  pitch: number;
  anim: PlayerAnimState;
  isCrouching: boolean;
  isSprinting: boolean;
  flashlightOn: boolean;
  activeSlot: EquipmentId | null;
  radioOn: boolean;
  noiseLevel: number;
  hidingSpotId: string | null;
  wasHiding: boolean;
  lastSawLeft: number;
  compromisedHiding: boolean;
  currentRoom: RoomId;
  sanity: number;
  fear: number;
  selectedGuess: GhostSpeciesId | null;
  loadout: EquipmentId[];
  ownedSlots: EquipmentId[];
  voiceChannel: VoiceChannel;
  voiceLevel: number;
  lastVoiceAlertAtSec: number;
  lastMotionAtMs: number;
}

const INITIAL_PROPS: PropNetState[] = [
  { id: 'prop_tiffin', pos: { x: -2.22, y: DECK_Y + 0.482, z: 0.02 }, rotY: 0 },
  { id: 'prop_tin', pos: { x: -2.74, y: DECK_Y + 0.482, z: 0.08 }, rotY: 0 },
  { id: 'prop_teacup', pos: { x: -4.72, y: DECK_Y + 0.831, z: -1.02 }, rotY: 0 },
  { id: 'prop_tudung_saji', pos: { x: -3.15, y: DECK_Y + 0.928, z: -8.75 }, rotY: 0 },
  { id: 'prop_kettle', pos: { x: -4.3, y: DECK_Y + 0.88, z: -12.8 }, rotY: 0 },
  { id: 'prop_jerrycan', pos: { x: -18.7, y: SHED_BOUNDS.floorY + 1.048, z: -10.96 }, rotY: 0 },
];

const SPAWN_OFFSETS: Vec3[] = [
  { x: -0.95, y: 0, z: 27.1 },
  { x: 0.95, y: 0, z: 27.1 },
  { x: -1.65, y: 0, z: 26.2 },
  { x: 1.65, y: 0, z: 26.2 },
];

export class GameRoom {
  readonly roomCode: string;
  isPublic: boolean;
  mapId: 'rumah_terbiar' = 'rumah_terbiar';
  difficultyId: DifficultyId;
  phase: RoomPhase = 'lobby';
  hostPlayerId: string;
  readonly maxPlayers = 4;

  players = new Map<string, ServerPlayer>();
  private io: Server;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private snapshotAccum = 0;
  private simTimeSec = 0;

  // Authoritative contract & secret ghost state (NEVER sent to clients until mission_results!)
  private contract: ContractDef | null = null;
  private rng = new SeededRng(Date.now());
  private difficulty: DifficultyDef = DIFFICULTIES.amateur;
  private ghostProfile: GhostProfile = GHOST_LIST[0];
  private ghostPersonality: PersonalityDef = PERSONALITY_LIST[0];
  private evidence: EvidenceSystem | null = null;
  private homeRoom: RoomId = 'living_room';

  // Authoritative ghost runtime
  private ghostPos: Vec3 = { x: 0, y: DECK_Y, z: 0 };
  private ghostYaw = 0;
  private ghostState: GhostState = 'dormant';
  private ghostManifested = false;
  private ghostManifestTimer = 0;
  private ghostPath: WaypointDef[] = [];
  private ghostStateTimer = 4.0;
  private huntCooldown = 28.0;
  private huntDurationLeft = 0;
  private huntGraceLeft = 0;
  private huntGraceActive = false;
  private footstepTimer = 0;
  private doubleStrideFlip = false;
  private footstepSeq = 0;
  private lastFootstepPulse: WorldSnapshot['ghost']['footstepPulse'] = undefined;
  private roomRelocateTimer = 95.0;
  private lastKnownPlayerPos: Vec3 | null = null;

  // Authoritative world state
  private prepRemainingSec = 90;
  private missionElapsedSec = 0;
  private powerOn = true;
  private familyPhotoAltered = false;
  private activeHidingIds = new Set<string>();
  private doors = new Map<string, DoorNetState>();
  private roomLightsOn = new Map<string, boolean>();
  private droppedTools = new Map<string, DroppedToolNetState>();
  private props = new Map<string, PropNetState>();
  private journal: SharedJournalSnapshot = emptySharedJournal();
  private objectivesCompleted = new Set<string>();
  private eventsWitnessed = 0;
  private huntsSurvived = 0;
  private eventCooldown = 24;
  private lightningTimer = 18;
  private hallucinationTimer = 18;
  private hallucinationSeq = 0;
  private droppedSeq = 0;
  private lastResult: MultiplayerMissionResult | null = null;
  private onEmptyCallback: (roomCode: string) => void;

  constructor(opts: {
    io: Server;
    roomCode: string;
    isPublic: boolean;
    difficultyId: DifficultyId;
    hostPlayerId: string;
    onEmpty: (roomCode: string) => void;
  }) {
    this.io = opts.io;
    this.roomCode = opts.roomCode;
    this.isPublic = opts.isPublic;
    this.difficultyId = opts.difficultyId;
    this.hostPlayerId = opts.hostPlayerId;
    this.onEmptyCallback = opts.onEmpty;
    this.resetWorldObjects();
  }

  private resetWorldObjects(): void {
    this.doors.clear();
    for (const d of DOORS) {
      this.doors.set(d.id, { id: d.id, isOpen: Boolean(d.startsOpen), hasTrace: false });
    }
    this.roomLightsOn.clear();
    for (const r of ROOMS) {
      if (r.hasLightSwitch) {
        this.roomLightsOn.set(r.id, r.id === 'porch' || r.id === 'living_room' || r.id === 'anjung');
      }
    }
    this.droppedTools.clear();
    this.props.clear();
    for (const p of INITIAL_PROPS) {
      this.props.set(p.id, { id: p.id, pos: { ...p.pos }, rotY: p.rotY });
    }
  }

  addOrReconnectPlayer(opts: {
    sessionId: string;
    socketId: string;
    displayName: string;
    avatarId: AvatarId;
    platform: 'desktop' | 'mobile';
  }): { player: ServerPlayer; reconnected: boolean } | { error: string } {
    // Check reconnection by sessionId
    for (const existing of this.players.values()) {
      if (existing.sessionId === opts.sessionId) {
        existing.socketId = opts.socketId;
        existing.connected = true;
        existing.disconnectedAtMs = null;
        if (this.phase === 'lobby') {
          existing.displayName = opts.displayName;
        }
        return { player: existing, reconnected: true };
      }
    }

    if (this.phase !== 'lobby') {
      return { error: 'Investigation already in progress.' };
    }
    if (this.players.size >= this.maxPlayers) {
      return { error: 'Room is full (4/4 players).' };
    }

    // Pick requested avatar if free, otherwise assign first unused avatar
    const usedAvatars = new Set([...this.players.values()].map((p) => p.avatarId));
    let avatarId = opts.avatarId;
    if (usedAvatars.has(avatarId)) {
      avatarId = AVATAR_IDS.find((a) => !usedAvatars.has(a)) ?? opts.avatarId;
    }

    const idx = this.players.size;
    const spawn = SPAWN_OFFSETS[idx] ?? { ...PLAYER_SPAWN_POS };
    const playerId = `p_${opts.sessionId.slice(0, 10)}`;
    const defaultLoadout: EquipmentId[] = ['emf_reader', 'thermometer', 'spirit_radio'];

    const player: ServerPlayer = {
      playerId,
      sessionId: opts.sessionId,
      socketId: opts.socketId,
      displayName: opts.displayName,
      avatarId,
      platform: opts.platform,
      ready: false,
      connected: true,
      disconnectedAtMs: null,
      alive: true,
      pos: { ...spawn },
      yaw: 0,
      pitch: 0.02,
      anim: 'idle',
      isCrouching: false,
      isSprinting: false,
      flashlightOn: true,
      activeSlot: 'emf_reader',
      radioOn: false,
      noiseLevel: 0,
      hidingSpotId: null,
      wasHiding: false,
      lastSawLeft: 0,
      compromisedHiding: false,
      currentRoom: 'van_safe_zone',
      sanity: 100,
      fear: 6,
      selectedGuess: null,
      loadout: [...defaultLoadout],
      ownedSlots: [...defaultLoadout],
      voiceChannel: 'none',
      voiceLevel: 0,
      lastVoiceAlertAtSec: -10,
      lastMotionAtMs: Date.now(),
    };

    this.players.set(playerId, player);
    if (!this.players.has(this.hostPlayerId)) {
      this.hostPlayerId = playerId;
    }
    return { player, reconnected: false };
  }

  getPlayerBySocket(socketId: string): ServerPlayer | undefined {
    for (const p of this.players.values()) {
      if (p.socketId === socketId) return p;
    }
    return undefined;
  }

  markDisconnected(socketId: string): ServerPlayer | undefined {
    const p = this.getPlayerBySocket(socketId);
    if (!p) return undefined;
    p.connected = false;
    p.disconnectedAtMs = Date.now();
    p.noiseLevel = 0;

    if (this.phase === 'lobby') {
      // Remove immediately in lobby and migrate host if needed
      this.players.delete(p.playerId);
      this.ensureHostAssigned();
      if (this.players.size === 0) {
        this.destroy();
        this.onEmptyCallback(this.roomCode);
      } else {
        this.broadcastLobbyState();
      }
      return p;
    }

    this.ensureHostAssigned();
    this.broadcastLobbyState();
    this.io.to(this.roomCode).emit('room_notice', {
      type: 'disconnect',
      playerName: p.displayName,
    });
    return p;
  }

  leavePlayer(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p) return;
    this.players.delete(playerId);
    this.ensureHostAssigned();
    if (this.players.size === 0) {
      this.destroy();
      this.onEmptyCallback(this.roomCode);
      return;
    }
    this.broadcastLobbyState();
    if (this.phase === 'playing') {
      this.broadcastSnapshot();
      this.checkAllDead();
    }
  }

  private ensureHostAssigned(): void {
    const current = this.players.get(this.hostPlayerId);
    if (current && current.connected) return;
    const next = [...this.players.values()].find((p) => p.connected) ?? [...this.players.values()][0];
    if (next) {
      this.hostPlayerId = next.playerId;
    }
  }

  getLobbyState(): LobbyRoomState {
    const players: LobbyPlayerInfo[] = [...this.players.values()].map((p) => ({
      playerId: p.playerId,
      displayName: p.displayName,
      avatarId: p.avatarId,
      isHost: p.playerId === this.hostPlayerId,
      ready: p.ready,
      connected: p.connected,
      loadout: [...p.loadout],
      platform: p.platform,
    }));
    return {
      roomCode: this.roomCode,
      isPublic: this.isPublic,
      mapId: this.mapId,
      difficultyId: this.difficultyId,
      phase: this.phase,
      hostPlayerId: this.hostPlayerId,
      maxPlayers: this.maxPlayers,
      players,
    };
  }

  getPublicSummary(): PublicRoomSummary {
    const host = this.players.get(this.hostPlayerId);
    return {
      roomCode: this.roomCode,
      hostName: host?.displayName ?? 'Investigator',
      playerCount: this.players.size,
      maxPlayers: this.maxPlayers,
      difficultyId: this.difficultyId,
      mapId: this.mapId,
      phase: this.phase,
    };
  }

  broadcastLobbyState(): void {
    this.io.to(this.roomCode).emit('lobby_state', this.getLobbyState());
  }

  updateLobbySettings(
    playerId: string,
    patch: { difficultyId?: DifficultyId; isPublic?: boolean },
  ): string | null {
    if (this.phase !== 'lobby') return 'Cannot change settings after start.';
    if (playerId !== this.hostPlayerId) return 'Only the host can change room settings.';
    if (patch.difficultyId) {
      const def = DIFFICULTIES[patch.difficultyId];
      if (!def || !def.enabledInPhase1) return 'Difficulty not enabled in Phase 2.0.';
      this.difficultyId = patch.difficultyId;
    }
    if (typeof patch.isPublic === 'boolean') {
      this.isPublic = patch.isPublic;
    }
    this.broadcastLobbyState();
    return null;
  }

  updatePlayerLobbyChoice(
    playerId: string,
    patch: { ready?: boolean; avatarId?: AvatarId; loadout?: EquipmentId[] },
  ): string | null {
    if (this.phase !== 'lobby') return 'Game already started.';
    const p = this.players.get(playerId);
    if (!p) return 'Player not found.';
    if (typeof patch.ready === 'boolean') p.ready = patch.ready;
    if (patch.avatarId && AVATAR_IDS.includes(patch.avatarId)) {
      const taken = [...this.players.values()].some(
        (other) => other.playerId !== playerId && other.avatarId === patch.avatarId,
      );
      if (taken) return 'Avatar already taken by another investigator.';
      p.avatarId = patch.avatarId;
    }
    if (Array.isArray(patch.loadout)) {
      const valid: EquipmentId[] = [];
      for (const id of patch.loadout) {
        if ((id === 'emf_reader' || id === 'thermometer' || id === 'spirit_radio') && !valid.includes(id)) {
          valid.push(id);
        }
      }
      if (valid.length > 0) {
        p.loadout = valid;
        p.ownedSlots = [...valid];
        p.activeSlot = valid[0];
      }
    }
    this.broadcastLobbyState();
    return null;
  }

  startMission(requesterId: string): string | null {
    if (this.phase !== 'lobby') return 'Mission already running.';
    if (requesterId !== this.hostPlayerId) return 'Only the host can start the investigation.';
    const connectedPlayers = [...this.players.values()].filter((p) => p.connected);
    if (connectedPlayers.length === 0) return 'No connected players.';
    const notReady = connectedPlayers.filter((p) => !p.ready && p.playerId !== this.hostPlayerId);
    if (notReady.length > 0) return 'All teammates must be Ready before deploying.';

    const seed = Date.now() ^ Math.floor(Math.random() * 0x7fffffff);
    this.rng = new SeededRng(seed);
    this.contract = generateContract(this.difficultyId, seed);
    this.difficulty = DIFFICULTIES[this.difficultyId];

    // Strict server-authoritative random ghost & personality selection (all 3 eligible on both difficulties!)
    this.ghostProfile = this.rng.pick(GHOST_LIST);
    this.ghostPersonality = this.rng.pick(PERSONALITY_LIST);
    const plan = buildEvidencePlan(this.ghostProfile, this.difficulty, this.rng);
    this.evidence = new EvidenceSystem(plan, this.rng);

    const interiorAff = this.ghostProfile.roomAffinity.filter((r) => ROOM_BY_ID[r]?.isInterior);
    this.homeRoom = this.rng.pick(interiorAff.length > 0 ? interiorAff : INTERIOR_ROOMS);
    const homeWp = WAYPOINTS.find((w) => w.roomId === this.homeRoom) ?? WAYPOINTS[4];
    this.ghostPos = { ...homeWp.pos };
    this.ghostYaw = 0;
    this.ghostState = 'dormant';
    this.ghostManifested = false;
    this.ghostManifestTimer = 0;
    this.ghostPath = [];
    this.ghostStateTimer = 4.0;
    this.huntCooldown = this.difficulty.huntCooldownSec * this.ghostPersonality.huntCooldownMult * 0.55;
    this.huntDurationLeft = 0;
    this.huntGraceLeft = 0;
    this.huntGraceActive = false;
    this.roomRelocateTimer = 95.0;
    this.lastKnownPlayerPos = null;

    this.resetWorldObjects();
    this.powerOn = true;
    this.familyPhotoAltered = false;
    const spotCount = Math.max(1, Math.round(HIDING_SPOTS.length * this.difficulty.hidingSpotsEnabledRatio));
    this.activeHidingIds = new Set(this.rng.shuffle(HIDING_SPOTS).slice(0, spotCount).map((s) => s.id));

    this.prepRemainingSec = this.difficulty.prepTimeSec;
    this.missionElapsedSec = 0;
    this.simTimeSec = 0;
    this.journal = emptySharedJournal();
    this.objectivesCompleted.clear();
    this.eventsWitnessed = 0;
    this.huntsSurvived = 0;
    this.eventCooldown = 24;
    this.lightningTimer = 18;
    this.hallucinationTimer = 16;
    this.lastResult = null;

    let idx = 0;
    for (const p of this.players.values()) {
      const sp = SPAWN_OFFSETS[idx % SPAWN_OFFSETS.length];
      p.alive = true;
      p.pos = { ...sp };
      p.yaw = 0;
      p.pitch = 0.02;
      p.anim = 'idle';
      p.isCrouching = false;
      p.isSprinting = false;
      p.flashlightOn = true;
      p.ownedSlots = [...p.loadout];
      p.activeSlot = p.ownedSlots[0] ?? null;
      p.radioOn = false;
      p.noiseLevel = 0;
      p.hidingSpotId = null;
      p.wasHiding = false;
      p.lastSawLeft = 0;
      p.compromisedHiding = false;
      p.currentRoom = 'van_safe_zone';
      p.sanity = 100;
      p.fear = 6;
      p.selectedGuess = null;
      p.voiceChannel = 'none';
      p.voiceLevel = 0;
      p.lastVoiceAlertAtSec = -10;
      p.lastMotionAtMs = Date.now();
      idx++;
    }

    this.phase = 'playing';
    this.io.to(this.roomCode).emit('mission_started', {
      contract: this.contract,
      snapshot: this.buildSnapshot(),
    });
    this.broadcastLobbyState();
    this.startLoop();
    return null;
  }

  returnToLobby(requesterId: string): string | null {
    if (requesterId !== this.hostPlayerId) return 'Only the host can return to the lobby.';
    this.stopLoop();
    this.phase = 'lobby';
    for (const p of this.players.values()) {
      p.ready = false;
      p.alive = true;
      p.selectedGuess = null;
    }
    this.broadcastLobbyState();
    this.io.to(this.roomCode).emit('returned_to_lobby', this.getLobbyState());
    return null;
  }

  private startLoop(): void {
    this.stopLoop();
    const TICK_MS = 50; // 20 Hz authoritative simulation
    this.tickTimer = setInterval(() => {
      this.stepSimulation(TICK_MS / 1000);
    }, TICK_MS);
  }

  private stopLoop(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  destroy(): void {
    this.stopLoop();
  }

  handlePlayerMotion(playerId: string, u: PlayerMotionUpdate): void {
    if (this.phase !== 'playing') return;
    const p = this.players.get(playerId);
    if (!p || !p.alive) return; // Dead spectators cannot move their body

    const nowMs = Date.now();
    const dtSec = Math.max(0.04, (nowMs - p.lastMotionAtMs) / 1000);
    p.lastMotionAtMs = nowMs;

    const doorOpenMap = new Map<string, boolean>();
    for (const [k, v] of this.doors.entries()) doorOpenMap.set(k, v.isOpen);

    const step = validatePlayerStep(
      p.pos,
      {
        x: Number(u.pos?.x),
        y: Number(u.pos?.y),
        z: Number(u.pos?.z),
      },
      dtSec,
      Boolean(u.isSprinting),
      Boolean(u.isCrouching),
      doorOpenMap,
    );

    if (!step.accepted) {
      // Reject speed-hack / wall-clip / out-of-bounds step & send authoritative reconciliation
      this.io.to(p.socketId).emit('player_reconcile', {
        pos: { ...p.pos },
        reason: step.reason ?? 'speed',
        serverTimeMs: nowMs,
      });
    } else {
      p.pos = step.pos;
    }

    p.yaw = Number.isFinite(u.yaw) ? u.yaw : p.yaw;
    p.pitch = clamp(Number.isFinite(u.pitch) ? u.pitch : p.pitch, -1.4, 1.4);
    p.anim =
      u.anim === 'walk' ||
      u.anim === 'run' ||
      u.anim === 'crouch' ||
      u.anim === 'interact' ||
      u.anim === 'radio' ||
      u.anim === 'frightened'
        ? u.anim
        : 'idle';
    if (u.voiceChannel === 'proximity' || u.voiceChannel === 'radio' || u.voiceChannel === 'none') {
      p.voiceChannel = u.voiceChannel;
    }
    if (typeof u.voiceLevel === 'number') {
      p.voiceLevel = clamp(u.voiceLevel, 0, 1);
    }
    p.isCrouching = Boolean(u.isCrouching);
    p.isSprinting = Boolean(u.isSprinting);
    p.flashlightOn = Boolean(u.flashlightOn);
    if (u.activeSlot === null || p.ownedSlots.includes(u.activeSlot)) {
      p.activeSlot = u.activeSlot;
    }
    p.radioOn = Boolean(u.radioOn);
    p.noiseLevel = clamp(Number(u.noiseLevel) || 0, 0, 1);

    if (u.hidingSpotId === null) {
      p.hidingSpotId = null;
    } else if (typeof u.hidingSpotId === 'string' && this.activeHidingIds.has(u.hidingSpotId)) {
      p.hidingSpotId = u.hidingSpotId;
    }
    p.currentRoom = getRoomAtPosition(p.pos.x, p.pos.y, p.pos.z);
  }

  /**
   * Phase 2.1: Server-Authoritative Ghost Hearing System.
   * Uses ONLY locally computed normalized voice metadata (never raw microphone audio).
   * Reacts equally across all 3 ghost species so voice hearing never leaks ghost identity.
   */
  handleVoiceActivity(playerId: string, payload: VoiceActivityPayload): void {
    const p = this.players.get(playerId);
    if (!p) return;

    const chan: VoiceChannel =
      payload.channel === 'proximity' || payload.channel === 'radio' ? payload.channel : 'none';
    const level = clamp(Number(payload.level) || 0, 0, 1);

    // Dead players cannot transmit on walkie-talkie or trigger ghost hearing
    if (!p.alive) {
      p.voiceChannel = chan === 'radio' ? 'none' : chan;
      p.voiceLevel = 0;
      return;
    }

    p.voiceChannel = chan;
    p.voiceLevel = payload.speaking ? level : 0;

    if (this.phase !== 'playing' || !payload.speaking || chan === 'none') return;
    if (p.currentRoom === 'van_safe_zone') return; // Van is safe zone

    // Fair sensitivity threshold prevents punishing quiet background hum
    const baseThreshold = this.difficultyId === 'professional' ? 0.16 : 0.22;
    const effectiveLoudness = chan === 'radio' ? Math.max(level, 0.38) : level;
    if (effectiveLoudness < baseThreshold) return;

    // Cooldown prevents unfair spam-locking
    const cooldownSec = this.ghostState === 'hunting' ? 0.9 : 2.6;
    if (this.simTimeSec - p.lastVoiceAlertAtSec < cooldownSec) return;

    const distToGhost = distXZ(p.pos.x, p.pos.z, this.ghostPos.x, this.ghostPos.z);
    const doorOpenMap = new Map<string, boolean>();
    for (const [k, v] of this.doors.entries()) doorOpenMap.set(k, v.isOpen);
    const clearPath = hasServerLineOfSight(p.pos, this.ghostPos, doorOpenMap);
    // Walls & closed doors attenuate ghost hearing range noticeably
    const occlusionMult = clearPath ? 1.0 : 0.56;
    const diffMult = this.difficultyId === 'professional' ? 1.18 : 1.0;
    const envMult = this.powerOn ? 0.92 : 1.12; // Quieter dark house carries sound further
    const maxHearDist = (7.5 + effectiveLoudness * 10.5) * occlusionMult * diffMult * envMult;

    if (distToGhost > maxHearDist) return;

    p.lastVoiceAlertAtSec = this.simTimeSec;

    if (this.ghostState === 'hunting') {
      // During hunts: speaking loudly or keying walkie-talkie nearby draws the ghost!
      this.lastKnownPlayerPos = { ...p.pos };
      if (p.hidingSpotId && distToGhost < 6.5) {
        p.compromisedHiding = true;
      }
      this.planGhostPath(p.pos);
    } else if (
      this.ghostState === 'dormant' ||
      this.ghostState === 'wandering' ||
      this.ghostState === 'observing'
    ) {
      // During investigation: ghost investigates the speaker's room/location
      this.ghostState = 'investigating';
      this.ghostStateTimer = 5.5;
      this.lastKnownPlayerPos = { ...p.pos };
      this.planGhostPath(p.pos);
    }
  }

  handleInteract(
    playerId: string,
    payload: { kind: string; id: string; pos?: Vec3; rotY?: number },
  ): void {
    if (this.phase !== 'playing') return;
    const p = this.players.get(playerId);
    if (!p || !p.alive) return; // Restricted spectator enforcement!

    if (payload.kind === 'door') {
      const doorDef = DOORS.find((d) => d.id === payload.id);
      const state = this.doors.get(payload.id);
      if (!doorDef || !state) return;
      if (doorDef.isExterior && this.ghostState === 'hunting') {
        return; // Exterior doors locked during hunt
      }
      if (distXZ(p.pos.x, p.pos.z, doorDef.hingePos.x, doorDef.hingePos.z) > 4.2) return;
      state.isOpen = !state.isOpen;
      this.emitSharedEvent({ kind: 'door_interact', doorId: doorDef.id, pos: doorDef.hingePos, slam: false });
      this.broadcastSnapshot();
      return;
    }

    if (payload.kind === 'light_switch') {
      const roomId = payload.id as RoomId;
      if (!this.roomLightsOn.has(roomId)) return;
      const cur = Boolean(this.roomLightsOn.get(roomId));
      this.roomLightsOn.set(roomId, !cur);
      if (roomId === this.homeRoom && this.ghostProfile.lightAggressionWeight > 1.2 && this.huntCooldown > 6) {
        this.huntCooldown -= 4.5;
      }
      this.broadcastSnapshot();
      return;
    }

    if (payload.kind === 'fusebox') {
      if (distXZ(p.pos.x, p.pos.z, FUSEBOX_POS.x, FUSEBOX_POS.z) > 4.0) return;
      if (!this.powerOn) {
        this.powerOn = true;
        this.broadcastSnapshot();
      }
      return;
    }

    if (payload.kind === 'prop') {
      const prop = this.props.get(payload.id);
      if (!prop) return;
      if (distXZ(p.pos.x, p.pos.z, prop.pos.x, prop.pos.z) > 4.0) return;
      prop.rotY += 0.65;
      this.emitSharedEvent({ kind: 'prop_knock', pos: prop.pos });
      this.broadcastSnapshot();
      return;
    }

    if (payload.kind === 'drop_tool') {
      const eqId = payload.id as EquipmentId;
      if (!p.ownedSlots.includes(eqId)) return;
      p.ownedSlots = p.ownedSlots.filter((s) => s !== eqId);
      if (p.activeSlot === eqId) {
        p.activeSlot = p.ownedSlots[0] ?? null;
      }
      const dropPos = payload.pos ?? { x: p.pos.x, y: p.pos.y + 0.15, z: p.pos.z };
      const netId = `tool_${++this.droppedSeq}_${eqId}`;
      this.droppedTools.set(netId, {
        id: netId,
        equipmentId: eqId,
        pos: {
          x: clamp(dropPos.x, -31, 31),
          y: clamp(dropPos.y, 0, 4.5),
          z: clamp(dropPos.z, -38, 42),
        },
        rotY: Number(payload.rotY) || 0,
        radioOn: eqId === 'spirit_radio' ? p.radioOn : false,
      });
      if (eqId === 'spirit_radio') p.radioOn = false;
      this.broadcastSnapshot();
      return;
    }

    if (payload.kind === 'pickup_tool') {
      const dropped = this.droppedTools.get(payload.id);
      if (!dropped) return;
      if (distXZ(p.pos.x, p.pos.z, dropped.pos.x, dropped.pos.z) > 4.2) return;
      if (p.ownedSlots.includes(dropped.equipmentId)) return; // Already carrying this tool type
      this.droppedTools.delete(payload.id);
      p.ownedSlots.push(dropped.equipmentId);
      p.activeSlot = dropped.equipmentId;
      this.broadcastSnapshot();
    }
  }

  handleRadioCall(playerId: string): void {
    if (this.phase !== 'playing' || !this.evidence) return;
    const p = this.players.get(playerId);
    if (!p || !p.alive) return;

    if (this.ghostState !== 'hunting' && this.ghostState !== 'recovering') {
      this.lastKnownPlayerPos = { ...p.pos };
      this.ghostState = 'investigating';
      this.ghostStateTimer = 8;
      this.planGhostPath(p.pos);
    }

    const dist = distXZ(this.ghostPos.x, this.ghostPos.z, p.pos.x, p.pos.z);
    const inGhostRoom = p.currentRoom === this.homeRoom;
    const roomLightOff = !(this.roomLightsOn.get(p.currentRoom) && this.powerOn);
    if (this.evidence.tryTriggerRadioResponse(this.simTimeSec, dist, inGhostRoom, roomLightOff)) {
      this.markObjective('confirm_radio_response');
      this.emitSharedEvent({
        kind: 'radio_response',
        pos: { ...this.ghostPos },
        subtitleKey: 'call_prompt_4',
      });
    }
  }

  handleJournalUpdate(
    playerId: string,
    payload: {
      evidence?: { id: EvidenceId; status: 'unknown' | 'confirmed' | 'ruled_out' };
      clue?: { id: BehaviorClueId; value: boolean };
      guess?: GhostSpeciesId | null;
    },
  ): void {
    if (this.phase !== 'playing') return;
    const p = this.players.get(playerId);
    if (!p) return;

    // Dead spectators can still lock in their own personal guess from observations before death,
    // but cannot overwrite shared team evidence!
    if (payload.evidence && p.alive) {
      const { id, status } = payload.evidence;
      if (id in this.journal.evidenceStatus && (status === 'unknown' || status === 'confirmed' || status === 'ruled_out')) {
        this.journal.evidenceStatus[id] = status;
      }
    }
    if (payload.clue && p.alive) {
      const { id, value } = payload.clue;
      if (id in this.journal.observedClues) {
        this.journal.observedClues[id] = Boolean(value);
      }
    }
    if (payload.guess !== undefined) {
      if (payload.guess === null || payload.guess === 'pontianak' || payload.guess === 'pocong' || payload.guess === 'hantu_raya') {
        p.selectedGuess = payload.guess;
      }
    }
    this.broadcastSnapshot();
  }

  handleExtractRequest(playerId: string): string | null {
    if (this.phase !== 'playing') return 'Not in an active investigation.';
    const p = this.players.get(playerId);
    if (!p || !p.alive) return 'Only surviving investigators can initiate extraction.';
    if (p.currentRoom !== 'van_safe_zone') return 'Return to the Investigation Van to extract.';
    this.finishMission();
    return null;
  }

  // Optional QA hooks strictly gated by ENABLE_QA_HOOKS=1 AND non-production NODE_ENV
  handleQaCommand(cmd: string, arg?: Record<string, unknown>): boolean {
    if (process.env.ENABLE_QA_HOOKS !== '1' || process.env.NODE_ENV === 'production' || this.phase !== 'playing') {
      return false;
    }
    if (cmd === 'teleport_player') {
      const targetId = typeof arg?.playerId === 'string' ? arg.playerId : undefined;
      const target = targetId ? this.players.get(targetId) : undefined;
      if (target && target.alive) {
        const x = clamp(Number(arg?.x) || 0, -31, 31);
        const y = clamp(Number(arg?.y) || 0, -0.4, 4.5);
        const z = clamp(Number(arg?.z) || 0, -38, 42);
        target.pos = { x, y, z };
        target.currentRoom = getRoomAtPosition(x, y, z);
        target.lastMotionAtMs = Date.now();
        this.io.to(target.socketId).emit('player_reconcile', {
          pos: { ...target.pos },
          reason: 'speed',
          serverTimeMs: Date.now(),
        });
        this.broadcastSnapshot();
      }
      return true;
    }
    if (cmd === 'start_hunt' || cmd === 'trigger_hunt') {
      this.prepRemainingSec = 0;
      const target = [...this.players.values()].find((p) => p.alive && p.connected);
      if (target) {
        target.sanity = 20;
        this.startHunt(target.pos);
      }
      return true;
    }
    if (cmd === 'trigger_hallucination') {
      const targetId = typeof arg?.playerId === 'string' ? arg.playerId : undefined;
      const target =
        (targetId ? this.players.get(targetId) : undefined) ??
        [...this.players.values()].find((p) => p.alive && p.connected);
      if (target) {
        this.sendPersonalHallucination(target, (arg?.kind as HallucinationKind) ?? 'shadow_manifestation');
      }
      return true;
    }
    if (cmd === 'kill_player') {
      const targetId = typeof arg?.playerId === 'string' ? arg.playerId : undefined;
      const target = targetId ? this.players.get(targetId) : undefined;
      if (target && target.alive) {
        this.killPlayer(target);
      }
      return true;
    }
    if (cmd === 'trigger_emf5') {
      if (this.evidence) {
        const target = [...this.players.values()].find((p) => p.alive && p.connected);
        this.evidence.emfSpikePos = target ? { ...target.pos, y: Math.max(target.pos.y + 1.2, 1.8) } : { ...this.ghostPos };
        this.evidence.emfSpikeTimer = 15;
        this.evidence.emfSpikeLevel = 5;
        this.markObjective('trigger_emf_spike');
        this.broadcastSnapshot();
      }
      return true;
    }
    return false;
  }

  private stepSimulation(dt: number): void {
    if (this.phase !== 'playing' || !this.evidence) return;
    this.simTimeSec += dt;
    this.missionElapsedSec += dt;
    if (this.prepRemainingSec > 0) {
      this.prepRemainingSec = Math.max(0, this.prepRemainingSec - dt);
    }

    // Reconnection grace timeout cleanup (30s)
    const now = Date.now();
    for (const p of this.players.values()) {
      if (!p.connected && p.disconnectedAtMs && now - p.disconnectedAtMs > 30000) {
        this.players.delete(p.playerId);
        this.ensureHostAssigned();
      }
    }
    if (this.players.size === 0) {
      this.destroy();
      this.onEmptyCallback(this.roomCode);
      return;
    }

    // Update each alive player's authoritative sanity & fear
    const isHunting = this.ghostState === 'hunting';
    let anyPlayerInHouse = false;
    for (const p of this.players.values()) {
      if (!p.alive || !p.connected) continue;
      const roomDef = ROOM_BY_ID[p.currentRoom];
      if (roomDef.isInterior) anyPlayerInHouse = true;

      if (p.currentRoom === 'van_safe_zone') {
        p.fear = Math.max(0, p.fear - dt * 14);
        p.sanity = Math.min(100, p.sanity + dt * 1.1);
      } else {
        const lightOn = Boolean(this.roomLightsOn.get(p.currentRoom) && this.powerOn);
        const inDarkRoom = !lightOn && !p.flashlightOn;
        const darkFactor = inDarkRoom ? 1.0 : 0.38;
        const interiorMult = roomDef.isInterior ? 1.0 : 0.45;
        p.sanity = clamp(
          p.sanity - dt * 1.05 * darkFactor * interiorMult * this.difficulty.sanityDrainMult,
          0,
          100,
        );
        if (isHunting) {
          p.fear = Math.min(100, p.fear + dt * 22);
        } else {
          const baseFear = inDarkRoom && roomDef.isInterior ? 30 + (100 - p.sanity) * 0.38 : 12;
          p.fear += (baseFear - p.fear) * (1 - Math.exp(-0.4 * dt));
        }
      }
    }

    // Progressive room cooling & EMF timer decay
    const ghostRoom = getRoomAtPosition(this.ghostPos.x, this.ghostPos.y, this.ghostPos.z);
    const ghostInHome = ghostRoom === this.homeRoom;
    this.evidence.update(dt, this.simTimeSec, 26.8, ghostInHome, false);

    // Ghost AI update
    this.stepGhostAI(dt);

    // Shared paranormal events & distant storm lightning
    this.stepEvents(dt, anyPlayerInHouse);

    // Individual hallucinations (strictly targeted to a single surviving player!)
    if (!isHunting && anyPlayerInHouse) {
      this.hallucinationTimer -= dt;
      if (this.hallucinationTimer <= 0) {
        this.hallucinationTimer = this.rng.range(16, 28);
        const candidates = [...this.players.values()].filter(
          (p) => p.alive && p.connected && isInsideHouse(p.currentRoom),
        );
        if (candidates.length > 0) {
          // Weight slightly toward lower sanity player
          candidates.sort((a, b) => a.sanity - b.sanity);
          const chosen = this.rng.next() < 0.65 ? candidates[0] : this.rng.pick(candidates);
          const kind = this.rng.pick<HallucinationKind>([
            'personal_whisper',
            'shadow_manifestation',
            'phantom_footsteps',
            'false_silhouette',
          ]);
          this.sendPersonalHallucination(chosen, kind);
        }
      }
    }

    // Broadcast authoritative snapshot at ~15 Hz (every ~66ms)
    this.snapshotAccum += dt;
    if (this.snapshotAccum >= 0.066) {
      this.snapshotAccum = 0;
      this.broadcastSnapshot();
    }
  }

  private sendPersonalHallucination(target: ServerPlayer, kind: HallucinationKind): void {
    const angle = this.rng.range(0, Math.PI * 2);
    const dist = kind === 'personal_whisper' ? this.rng.range(1.6, 3.2) : this.rng.range(3.0, 5.2);
    const pos: Vec3 = {
      x: clamp(target.pos.x + Math.cos(angle) * dist, -9.0, 9.0),
      y: target.pos.y,
      z: clamp(target.pos.z + Math.sin(angle) * dist, -14.5, 6.8),
    };
    const ev: PersonalHallucinationEvent = {
      id: `hall_${++this.hallucinationSeq}`,
      kind,
      pos,
      durationSec: kind === 'shadow_manifestation' || kind === 'false_silhouette' ? 1.8 : 2.6,
      subtitleKey: kind === 'personal_whisper' ? this.rng.pick(['call_prompt_1', 'call_prompt_2', 'call_prompt_3']) : undefined,
    };
    // Emit strictly to this ONE player's socket — never broadcast to room!
    this.io.to(target.socketId).emit('personal_hallucination', ev);
    target.fear = Math.min(100, target.fear + 10);
  }

  private stepGhostAI(dt: number): void {
    if (!this.evidence) return;
    const doorOpenMap = new Map<string, boolean>();
    for (const [id, d] of this.doors.entries()) doorOpenMap.set(id, d.isOpen);

    const alivePlayers = [...this.players.values()].filter((p) => p.alive && p.connected);
    const eyeGhost: Vec3 = { x: this.ghostPos.x, y: this.ghostPos.y + 1.55, z: this.ghostPos.z };

    let bestTarget: ServerPlayer | null = null;
    let bestTargetDist = Infinity;
    let anyLos = false;

    for (const p of alivePlayers) {
      const inSafe = p.currentRoom === 'van_safe_zone';
      const d = distXZ(this.ghostPos.x, this.ghostPos.z, p.pos.x, p.pos.z);
      const eyeP: Vec3 = { x: p.pos.x, y: p.pos.y + 1.35, z: p.pos.z };
      const hasLos =
        !inSafe &&
        !p.hidingSpotId &&
        d < (p.flashlightOn ? 18.0 : 8.5) &&
        hasServerLineOfSight(eyeGhost, eyeP, doorOpenMap);
      const hears = !inSafe && !p.hidingSpotId && p.noiseLevel > 0.3 && d < p.noiseLevel * 16.0;

      if (p.lastSawLeft > 0) p.lastSawLeft = Math.max(0, p.lastSawLeft - dt);
      if (hasLos) p.lastSawLeft = 1.8;

      if (this.ghostState === 'hunting' && !this.huntGraceActive && p.hidingSpotId) {
        if (!p.wasHiding && p.lastSawLeft > 0) p.compromisedHiding = true;
        if (p.flashlightOn && d < 7.5) p.compromisedHiding = true;
      } else if (!p.hidingSpotId) {
        p.compromisedHiding = false;
      }
      p.wasHiding = Boolean(p.hidingSpotId);

      if (hasLos || hears || p.compromisedHiding) {
        this.lastKnownPlayerPos = { ...p.pos };
        if (hasLos || p.compromisedHiding) anyLos = true;
        if (d < bestTargetDist) {
          bestTargetDist = d;
          bestTarget = p;
        }
      }
    }

    if (this.ghostManifestTimer > 0 && this.ghostState !== 'hunting') {
      this.ghostManifestTimer -= dt;
      if (this.ghostManifestTimer <= 0) this.ghostManifested = false;
    }

    // Occasional room relocation on Professional
    if (this.ghostState !== 'hunting' && this.difficulty.id !== 'amateur') {
      this.roomRelocateTimer -= dt;
      if (this.roomRelocateTimer <= 0) {
        this.roomRelocateTimer = this.rng.range(75, 115);
        if (this.rng.next() < 0.45) {
          const candidates = this.ghostProfile.roomAffinity.filter(
            (r) => r !== this.homeRoom && ROOM_BY_ID[r]?.isInterior,
          );
          if (candidates.length > 0) {
            this.homeRoom = this.rng.pick(candidates);
            this.evidence.notifyRoomRelocated();
          }
        }
      }
    }

    // Hunt eligibility check (average sanity of alive investigators inside the house)
    const insideAlive = alivePlayers.filter((p) => isInsideHouse(p.currentRoom));
    if (this.ghostState !== 'hunting' && this.ghostState !== 'recovering') {
      this.huntCooldown -= dt;
      if (this.prepRemainingSec <= 0 && insideAlive.length > 0 && this.huntCooldown <= 0) {
        const avgSanity = insideAlive.reduce((s, p) => s + p.sanity, 0) / insideAlive.length;
        const effThreshold =
          this.ghostProfile.huntSanityThreshold + (this.ghostPersonality.aggressionMult - 1.0) * 14;
        if (avgSanity <= effThreshold) {
          this.startHunt(insideAlive[0].pos);
        }
      }
    }

    this.ghostStateTimer -= dt;

    switch (this.ghostState) {
      case 'hunting': {
        this.huntDurationLeft -= dt;
        if (this.huntGraceLeft > 0) {
          this.huntGraceLeft -= dt;
          this.huntGraceActive = this.huntGraceLeft > 0;
          break;
        }
        this.huntGraceActive = false;

        const targetPos = bestTarget ? bestTarget.pos : this.lastKnownPlayerPos ?? WAYPOINTS[4].pos;
        if (this.ghostPath.length === 0 || anyLos) {
          this.planGhostPath(targetPos);
        }
        const speed = anyLos ? this.ghostProfile.losBoostSpeed : this.ghostProfile.baseHuntSpeed;
        this.moveGhostAlongPath(dt, speed);

        // Species footstep cadence broadcast
        this.footstepTimer -= dt;
        if (this.footstepTimer <= 0) {
          const surface = ROOM_BY_ID[getRoomAtPosition(this.ghostPos.x, this.ghostPos.y, this.ghostPos.z)]?.surface ?? 'wood';
          let vol = 0.7;
          if (this.ghostProfile.cadenceStyle === 'heavy_double') {
            this.doubleStrideFlip = !this.doubleStrideFlip;
            this.footstepTimer = this.doubleStrideFlip ? 0.16 : this.ghostProfile.footstepIntervalSec;
            vol = this.doubleStrideFlip ? 0.95 : 1.25;
          } else if (this.ghostProfile.cadenceStyle === 'hop_thud') {
            this.footstepTimer = this.ghostProfile.footstepIntervalSec;
            vol = 1.3;
          } else {
            this.footstepTimer = this.ghostProfile.footstepIntervalSec;
            vol = 0.65;
          }
          this.lastFootstepPulse = {
            seq: ++this.footstepSeq,
            surface,
            volume: vol,
            pos: { ...this.ghostPos },
          };
        }

        // Capture check against every vulnerable surviving investigator
        for (const p of alivePlayers) {
          if (p.currentRoom === 'van_safe_zone') continue;
          if (p.hidingSpotId && !p.compromisedHiding) continue;
          const d = distXZ(this.ghostPos.x, this.ghostPos.z, p.pos.x, p.pos.z);
          if (d < 1.28 && Math.abs(this.ghostPos.y - p.pos.y) < 1.5) {
            this.killPlayer(p);
            // End current hunt after catching a victim (classic Phasmophobia-style breathing room)
            this.endHunt(false);
            return;
          }
        }

        if (this.huntDurationLeft <= 0 || insideAlive.length === 0) {
          this.endHunt(true);
        }
        break;
      }

      case 'recovering': {
        if (this.ghostStateTimer <= 0) {
          this.ghostState = 'dormant';
          this.ghostStateTimer = 5;
          const homeWp = WAYPOINTS.find((w) => w.roomId === this.homeRoom) ?? WAYPOINTS[4];
          this.planGhostPath(homeWp.pos);
        }
        this.moveGhostAlongPath(dt, 1.35);
        break;
      }

      case 'interacting': {
        this.performGhostWorldInteraction();
        this.ghostState = 'observing';
        this.ghostStateTimer = clamp(4.5 * this.ghostPersonality.eventIntervalMult, 2.5, 9);
        break;
      }

      case 'investigating': {
        if (this.ghostPath.length === 0 || this.ghostStateTimer <= 0) {
          this.ghostState = 'interacting';
          this.ghostStateTimer = 1.0;
        } else {
          this.moveGhostAlongPath(dt, 1.5);
        }
        break;
      }

      case 'manifesting': {
        this.moveGhostAlongPath(dt, 1.0);
        if (this.ghostStateTimer <= 0) {
          this.ghostManifested = false;
          this.ghostState = 'observing';
          this.ghostStateTimer = 5.5;
        }
        break;
      }

      case 'stalking': {
        if (this.lastKnownPlayerPos) {
          if (this.ghostPath.length === 0) this.planGhostPath(this.lastKnownPlayerPos);
          this.moveGhostAlongPath(dt, 1.4);
        }
        if (this.ghostStateTimer <= 0) this.ghostState = 'interacting';
        break;
      }

      case 'deceiving': {
        if (this.ghostStateTimer <= 0) {
          this.lastFootstepPulse = {
            seq: ++this.footstepSeq,
            surface: 'wood',
            volume: 0.9,
            pos: {
              x: this.ghostPos.x + this.rng.range(-2.2, 2.2),
              y: this.ghostPos.y,
              z: this.ghostPos.z + this.rng.range(-2.2, 2.2),
            },
          };
          this.ghostState = 'wandering';
          this.ghostStateTimer = 5.0;
        }
        break;
      }

      case 'observing':
      case 'wandering':
      case 'dormant':
      default: {
        this.moveGhostAlongPath(dt, 1.15);
        if (this.ghostStateTimer <= 0) {
          const roll = this.rng.next();
          if (roll < 0.34 * this.ghostPersonality.activityMult) {
            this.ghostState = 'interacting';
            this.ghostStateTimer = 0.8;
          } else if (roll < 0.56) {
            const stayHome = this.rng.next() < this.ghostProfile.anchorBias;
            const targetWp = stayHome
              ? WAYPOINTS.find((w) => w.roomId === this.homeRoom) ?? WAYPOINTS[4]
              : this.rng.pick(WAYPOINTS.filter((w) => w.roomId !== 'exterior_front'));
            this.planGhostPath(targetWp.pos);
            this.ghostState = 'wandering';
            this.ghostStateTimer = this.rng.range(4.5, 9.0);
          } else if (roll < 0.72 && this.lastKnownPlayerPos) {
            this.ghostState = 'stalking';
            this.ghostStateTimer = this.rng.range(4.0, 7.0);
          } else if (roll < 0.72 + this.ghostPersonality.deceptionChance * 0.28) {
            this.ghostState = 'deceiving';
            this.ghostStateTimer = 3.2;
          } else {
            this.ghostState = 'observing';
            this.ghostStateTimer = this.rng.range(3.5, 6.5);
          }
        }
        break;
      }
    }
  }

  private startHunt(targetPos: Vec3): void {
    if (this.ghostState === 'hunting') return;
    this.ghostState = 'hunting';
    this.huntDurationLeft = this.difficulty.huntDurationSec;
    this.huntGraceLeft = this.difficulty.huntGraceSec;
    this.huntGraceActive = true;
    this.ghostManifested = true;
    this.lastKnownPlayerPos = { ...targetPos };
    this.planGhostPath(targetPos);

    for (const d of DOORS) {
      if (d.isExterior) {
        const st = this.doors.get(d.id);
        if (st) st.isOpen = false;
      }
    }
    this.emitSharedEvent({ kind: 'hunt_start', pos: { ...this.ghostPos }, subtitleKey: 'hunt_warning', durationSec: 4.5 });
    this.broadcastSnapshot();
  }

  private endHunt(survived: boolean): void {
    this.ghostState = 'recovering';
    this.ghostStateTimer = 6;
    this.ghostManifested = false;
    this.huntGraceActive = false;
    this.huntCooldown = this.difficulty.huntCooldownSec * this.ghostPersonality.huntCooldownMult;
    for (const p of this.players.values()) p.compromisedHiding = false;
    if (survived) {
      this.huntsSurvived++;
      this.markObjective('survive_hunt');
    }
    this.emitSharedEvent({ kind: 'hunt_end' });
    this.broadcastSnapshot();
  }

  private killPlayer(p: ServerPlayer): void {
    p.alive = false;
    p.anim = 'dead';
    p.flashlightOn = false;
    p.radioOn = false;
    p.hidingSpotId = null;
    this.io.to(this.roomCode).emit('player_died', {
      playerId: p.playerId,
      displayName: p.displayName,
      pos: { ...p.pos },
    });
    this.broadcastSnapshot();
    this.checkAllDead();
  }

  private checkAllDead(): void {
    if (this.phase !== 'playing') return;
    const anyAlive = [...this.players.values()].some((p) => p.alive && p.connected);
    if (!anyAlive) {
      this.finishMission();
    }
  }

  private performGhostWorldInteraction(): void {
    if (!this.evidence) return;
    const roll = this.rng.next();

    if (roll < 0.52 * this.ghostProfile.doorSlamWeight) {
      const closest = [...DOORS].sort(
        (a, b) =>
          distXZ(this.ghostPos.x, this.ghostPos.z, a.hingePos.x, a.hingePos.z) -
          distXZ(this.ghostPos.x, this.ghostPos.z, b.hingePos.x, b.hingePos.z),
      )[0];
      const st = closest ? this.doors.get(closest.id) : undefined;
      if (closest && st) {
        const slam = this.rng.next() < 0.3 * this.ghostProfile.doorSlamWeight;
        st.isOpen = !st.isOpen;
        const emf = this.evidence.emitInteractionEmf(closest.hingePos, slam);
        if (emf >= 4) this.markObjective('trigger_emf_spike');
        if (this.evidence.hasReliableEvidence('door_trace')) {
          st.hasTrace = true;
          this.evidence.observedDoorTrace = true;
        }
        this.emitSharedEvent({ kind: 'door_interact', doorId: closest.id, pos: closest.hingePos, slam });
      }
      return;
    }

    if (roll < 0.52 + 0.14 * this.ghostProfile.electricalSurgeWeight && this.powerOn) {
      this.powerOn = false;
      const emf = this.evidence.emitInteractionEmf(this.ghostPos, true);
      if (emf >= 4) this.markObjective('trigger_emf_spike');
      this.emitSharedEvent({ kind: 'fuse_trip', pos: FUSEBOX_POS, subtitleKey: 'fuse_tripped', durationSec: 3.4 });
      return;
    }

    const propsList = [...this.props.values()];
    if (propsList.length > 0) {
      const nearby = propsList.filter((pr) => distXZ(this.ghostPos.x, this.ghostPos.z, pr.pos.x, pr.pos.z) < 9.5);
      const prop = this.rng.pick(nearby.length > 0 ? nearby : propsList);
      prop.pos.x += this.rng.range(-0.14, 0.14);
      prop.pos.z += this.rng.range(-0.14, 0.14);
      prop.rotY += this.rng.range(-0.7, 0.7);
      const emf = this.evidence.emitInteractionEmf(prop.pos, false);
      if (emf >= 4) this.markObjective('trigger_emf_spike');
      this.emitSharedEvent({ kind: 'prop_knock', pos: prop.pos });
    }
  }

  private stepEvents(dt: number, anyInHouse: boolean): void {
    if (!this.evidence) return;
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = this.rng.range(16, 30);
      this.emitSharedEvent({ kind: 'lightning' });
    }
    if (this.ghostState === 'hunting' || !anyInHouse) return;

    this.eventCooldown -= dt;
    if (this.eventCooldown > 0) return;
    this.eventCooldown = this.rng.range(18, 32) * this.ghostPersonality.eventIntervalMult;

    this.eventsWitnessed++;
    this.markObjective('witness_event');

    const chosen = this.rng.pick([
      'door_knock',
      'whisper',
      'phantom_steps',
      'apparition_glimpse',
      'dead_silence',
      'photo_alter',
      'voice_callout',
    ] as const);

    const origin: Vec3 = {
      x: this.ghostPos.x + this.rng.range(-1.4, 1.4),
      y: this.ghostPos.y + 1.2,
      z: this.ghostPos.z + this.rng.range(-1.4, 1.4),
    };

    if (chosen === 'door_knock') {
      this.evidence.emitInteractionEmf(origin, false);
      this.applySharedSanityShock(3, 10);
      this.emitSharedEvent({ kind: 'door_knock', pos: origin });
    } else if (chosen === 'whisper') {
      this.applySharedSanityShock(4.5, 14);
      this.emitSharedEvent({ kind: 'whisper', pos: origin });
    } else if (chosen === 'phantom_steps') {
      this.applySharedSanityShock(3.5, 11);
      this.emitSharedEvent({ kind: 'phantom_steps', pos: origin });
    } else if (chosen === 'apparition_glimpse') {
      const wp = WAYPOINTS.find((w) => w.roomId === this.homeRoom) ?? WAYPOINTS[4];
      this.ghostPos = { ...wp.pos };
      this.ghostManifested = true;
      this.ghostManifestTimer = 2.2;
      this.evidence.emitInteractionEmf(wp.pos, true);
      this.applySharedSanityShock(11, 28);
      this.emitSharedEvent({ kind: 'apparition_glimpse', pos: wp.pos });
    } else if (chosen === 'dead_silence') {
      this.applySharedSanityShock(5, 16);
      this.emitSharedEvent({ kind: 'dead_silence', durationSec: 10.5 });
    } else if (chosen === 'photo_alter') {
      if (!this.familyPhotoAltered) {
        this.familyPhotoAltered = true;
        this.applySharedSanityShock(4, 12);
        this.emitSharedEvent({ kind: 'photo_alter' });
      }
    } else if (chosen === 'voice_callout') {
      const key = this.rng.pick(['call_prompt_1', 'call_prompt_2', 'call_prompt_3', 'call_prompt_4']);
      this.applySharedSanityShock(4.5, 14);
      this.emitSharedEvent({ kind: 'voice_callout', pos: origin, subtitleKey: key, durationSec: 3.6 });
    }
  }

  private applySharedSanityShock(sanityLoss: number, fearGain: number): void {
    for (const p of this.players.values()) {
      if (p.alive && p.connected && p.currentRoom !== 'van_safe_zone') {
        p.sanity = Math.max(0, p.sanity - sanityLoss);
        p.fear = Math.min(100, p.fear + fearGain);
      }
    }
  }

  private finishMission(): void {
    if (this.phase !== 'playing' || !this.contract || !this.evidence) return;
    this.stopLoop();
    this.phase = 'results';

    const objRM = this.contract.optionalObjectives
      .filter((o) => this.objectivesCompleted.has(o.id))
      .reduce((acc, o) => acc + o.rewardRM, 0);
    const objXP = this.contract.optionalObjectives
      .filter((o) => this.objectivesCompleted.has(o.id))
      .reduce((acc, o) => acc + o.rewardXP, 0);

    // Sync completed flags onto contract for result display
    for (const o of this.contract.optionalObjectives) {
      o.completed = this.objectivesCompleted.has(o.id);
    }

    const playerOutcomes: PlayerMissionOutcome[] = [...this.players.values()].map((p) => {
      const correctGhost = p.selectedGuess === this.ghostProfile.id;
      let rewardRM = 0;
      let rewardXP = 0;
      if (p.alive) {
        rewardRM = (correctGhost ? this.contract!.baseRewardRM : 45) * this.difficulty.rewardMultiplier + objRM;
        rewardXP = (correctGhost ? this.contract!.baseRewardXP : 30) * this.difficulty.rewardMultiplier + objXP;
      } else {
        rewardRM = Math.round(objRM * 0.5);
        rewardXP = Math.round(objXP * 0.5) + 25;
      }
      return {
        playerId: p.playerId,
        displayName: p.displayName,
        avatarId: p.avatarId,
        survived: p.alive,
        selectedGuess: p.selectedGuess,
        correctGhost,
        rewardRM,
        rewardXP,
      };
    });

    const survivors = playerOutcomes.filter((o) => o.survived).length;
    const correctCount = playerOutcomes.filter((o) => o.correctGhost).length;

    const result: MultiplayerMissionResult = {
      contract: this.contract,
      actualGhost: this.ghostProfile,
      actualPersonality: this.ghostPersonality,
      activeEvidences: [...this.evidence.plan.reliableEvidences],
      durationSec: this.missionElapsedSec,
      eventsWitnessed: this.eventsWitnessed,
      huntsSurvived: this.huntsSurvived,
      playerOutcomes,
      summaryEn: `${survivors}/${playerOutcomes.length} investigators extracted · ${correctCount}/${playerOutcomes.length} correct identifications.`,
      summaryMs: `${survivors}/${playerOutcomes.length} penyiasat selamat keluar · ${correctCount}/${playerOutcomes.length} pengenalan tepat.`,
    };
    this.lastResult = result;
    this.io.to(this.roomCode).emit('mission_results', result);
    this.broadcastLobbyState();
  }

  getLastResult(): MultiplayerMissionResult | null {
    return this.lastResult;
  }

  private markObjective(id: string): void {
    this.objectivesCompleted.add(id);
  }

  private emitSharedEvent(ev: SharedWorldEvent): void {
    this.io.to(this.roomCode).emit('world_event', ev);
  }

  private nearestWaypoint(pos: Vec3): WaypointDef {
    let best = WAYPOINTS[0];
    let bestD = Infinity;
    for (const wp of WAYPOINTS) {
      const d = Math.hypot(wp.pos.x - pos.x, wp.pos.z - pos.z) + Math.abs(wp.pos.y - pos.y) * 1.4;
      if (d < bestD) {
        bestD = d;
        best = wp;
      }
    }
    return best;
  }

  private planGhostPath(target: Vec3): void {
    const start = this.nearestWaypoint(this.ghostPos);
    const goal = this.nearestWaypoint(target);
    if (start.id === goal.id) {
      this.ghostPath = [goal];
      return;
    }
    const queue: string[] = [start.id];
    const cameFrom = new Map<string, string | null>([[start.id, null]]);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (curr === goal.id) break;
      const wp = WAYPOINT_BY_ID[curr];
      if (!wp) continue;
      for (const nId of wp.neighbors) {
        if (!cameFrom.has(nId)) {
          cameFrom.set(nId, curr);
          queue.push(nId);
        }
      }
    }
    const out: WaypointDef[] = [];
    let cur: string | null = goal.id;
    while (cur && cameFrom.has(cur)) {
      const w = WAYPOINT_BY_ID[cur];
      if (w) out.unshift(w);
      cur = cameFrom.get(cur) ?? null;
    }
    this.ghostPath = out.length > 1 ? out.slice(1) : out;
  }

  private moveGhostAlongPath(dt: number, speed: number): void {
    if (this.ghostPath.length === 0) return;
    const next = this.ghostPath[0];
    const dx = next.pos.x - this.ghostPos.x;
    const dz = next.pos.z - this.ghostPos.z;
    const dy = next.pos.y - this.ghostPos.y;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.25) {
      this.ghostPos = { ...next.pos };
      this.ghostPath.shift();
      return;
    }
    const step = Math.min(dist, speed * dt);
    this.ghostPos.x += (dx / dist) * step;
    this.ghostPos.z += (dz / dist) * step;
    this.ghostPos.y += Math.sign(dy) * Math.min(Math.abs(dy), step * 0.85);
    this.ghostYaw = Math.atan2(dx, dz);
  }

  buildSnapshot(): WorldSnapshot {
    const players: RemotePlayerSnapshot[] = [...this.players.values()].map((p) => ({
      playerId: p.playerId,
      displayName: p.displayName,
      avatarId: p.avatarId,
      isHost: p.playerId === this.hostPlayerId,
      connected: p.connected,
      alive: p.alive,
      pos: { ...p.pos },
      yaw: p.yaw,
      pitch: p.pitch,
      anim: p.anim,
      isCrouching: p.isCrouching,
      flashlightOn: p.flashlightOn,
      activeSlot: p.activeSlot,
      radioOn: p.radioOn,
      hidingSpotId: p.hidingSpotId,
      currentRoom: p.currentRoom,
      inSafeZone: p.currentRoom === 'van_safe_zone',
      sanity: Math.round(p.sanity),
      fear: Math.round(p.fear),
      selectedGuess: p.selectedGuess,
      ownedSlots: [...p.ownedSlots],
      voiceChannel: p.voiceChannel,
      voiceLevel: p.voiceLevel,
    }));

    const roomTempsC: Partial<Record<RoomId, number>> = {};
    if (this.evidence) {
      for (const r of ROOMS) {
        roomTempsC[r.id] = Number(
          this.evidence.computeRoomTempC(r.baseTempC, r.id === this.homeRoom, this.simTimeSec).toFixed(1),
        );
      }
    }

    const visibleAlpha =
      this.ghostState === 'hunting'
        ? this.huntGraceActive
          ? Math.sin(this.simTimeSec * 22) > -0.25
            ? 0.9
            : 0.0
          : Math.sin(this.simTimeSec * 16) > -0.55
            ? 0.92
            : 0.0
        : this.ghostManifested
          ? 0.88
          : 0.0;

    return {
      serverTimeMs: Date.now(),
      phase: this.phase,
      prepRemainingSec: this.prepRemainingSec,
      missionElapsedSec: this.missionElapsedSec,
      powerOn: this.powerOn,
      familyPhotoAltered: this.familyPhotoAltered,
      activeHidingIds: [...this.activeHidingIds],
      players,
      doors: [...this.doors.values()].map((d) => ({ ...d })),
      roomLightsOn: Object.fromEntries(this.roomLightsOn.entries()),
      droppedTools: [...this.droppedTools.values()].map((t) => ({ ...t, pos: { ...t.pos } })),
      props: [...this.props.values()].map((pr) => ({ ...pr, pos: { ...pr.pos } })),
      ghost: {
        pos: { ...this.ghostPos },
        yaw: this.ghostYaw,
        state: this.ghostState,
        isManifested: this.ghostManifested,
        huntGraceActive: this.huntGraceActive,
        visibleAlpha,
        footstepPulse: this.lastFootstepPulse,
      },
      journal: {
        evidenceStatus: { ...this.journal.evidenceStatus },
        observedClues: { ...this.journal.observedClues },
      },
      objectivesCompleted: [...this.objectivesCompleted],
      roomTempsC,
      emfSpike: {
        active: Boolean(this.evidence && this.evidence.emfSpikeTimer > 0),
        level: this.evidence?.emfSpikeLevel ?? 1,
        pos: this.evidence ? { ...this.evidence.emfSpikePos } : { x: 0, y: 1.5, z: 0 },
      },
    };
  }

  broadcastSnapshot(): void {
    this.io.to(this.roomCode).emit('world_snapshot', this.buildSnapshot());
  }
}

function emptySharedJournal(): SharedJournalSnapshot {
  return {
    evidenceStatus: {
      emf_5: 'unknown',
      freezing: 'unknown',
      spirit_radio: 'unknown',
      door_trace: 'unknown',
    },
    observedClues: {
      veranda_window_bias: false,
      heavy_electrical_surge: false,
      anchored_cold_drop: false,
      single_thud_cadence: false,
      double_stride_heavy: false,
      light_aggression: false,
    },
  };
}
