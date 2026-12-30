import type {
  BehaviorClueId,
  ContractDef,
  DifficultyId,
  EquipmentId,
  EvidenceId,
  GhostProfile,
  GhostState,
  PersonalityDef,
  RoomId,
  Vec3,
} from '../core/types';

export type AvatarId = 'amir' | 'farah' | 'daniel' | 'maya';

export const AVATAR_IDS: AvatarId[] = ['amir', 'farah', 'daniel', 'maya'];

export const AVATAR_META: Record<
  AvatarId,
  { name: string; roleEn: string; roleMs: string; modelPath: string; accentHex: string }
> = {
  amir: {
    name: 'Amir',
    roleEn: 'Sabah Field Lead',
    roleMs: 'Ketua Lapangan Sabah',
    modelPath: './models/investigator_amir.glb',
    accentHex: '#6b7d5e',
  },
  farah: {
    name: 'Farah',
    roleEn: 'Paranormal Researcher',
    roleMs: 'Penyelidik Paranormal',
    modelPath: './models/investigator_farah.glb',
    accentHex: '#4f7380',
  },
  daniel: {
    name: 'Daniel',
    roleEn: 'Technical Specialist',
    roleMs: 'Pakar Teknikal',
    modelPath: './models/investigator_daniel.glb',
    accentHex: '#7d7a6f',
  },
  maya: {
    name: 'Maya',
    roleEn: 'Archival Investigator',
    roleMs: 'Penyiasat Arkib',
    modelPath: './models/investigator_maya.glb',
    accentHex: '#7e6c54',
  },
};

export type PlayerAnimState = 'idle' | 'walk' | 'run' | 'crouch' | 'interact' | 'dead';

export type RoomPhase = 'lobby' | 'playing' | 'results';

export interface LobbyPlayerInfo {
  playerId: string;
  displayName: string;
  avatarId: AvatarId;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
  loadout: EquipmentId[];
  platform: 'desktop' | 'mobile';
}

export interface PublicRoomSummary {
  roomCode: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  difficultyId: DifficultyId;
  mapId: 'rumah_terbiar';
  phase: RoomPhase;
}

export interface LobbyRoomState {
  roomCode: string;
  isPublic: boolean;
  mapId: 'rumah_terbiar';
  difficultyId: DifficultyId;
  phase: RoomPhase;
  hostPlayerId: string;
  maxPlayers: number;
  players: LobbyPlayerInfo[];
}

export interface PlayerMotionUpdate {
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
}

export interface RemotePlayerSnapshot {
  playerId: string;
  displayName: string;
  avatarId: AvatarId;
  isHost: boolean;
  connected: boolean;
  alive: boolean;
  pos: Vec3;
  yaw: number;
  pitch: number;
  anim: PlayerAnimState;
  isCrouching: boolean;
  flashlightOn: boolean;
  activeSlot: EquipmentId | null;
  radioOn: boolean;
  hidingSpotId: string | null;
  currentRoom: RoomId;
  inSafeZone: boolean;
  sanity: number;
  fear: number;
  selectedGuess: GhostProfile['id'] | null;
  ownedSlots: EquipmentId[];
}

export interface DroppedToolNetState {
  id: string;
  equipmentId: EquipmentId;
  pos: Vec3;
  rotY: number;
  radioOn?: boolean;
}

export interface DoorNetState {
  id: string;
  isOpen: boolean;
  hasTrace: boolean;
}

export interface PropNetState {
  id: string;
  pos: Vec3;
  rotY: number;
}

export interface GhostPublicSnapshot {
  pos: Vec3;
  yaw: number;
  state: GhostState;
  isManifested: boolean;
  huntGraceActive: boolean;
  /** Neutral visual opacity / flicker pulse (never leaks species). */
  visibleAlpha: number;
  footstepPulse?: {
    seq: number;
    surface: 'wood' | 'tile' | 'mud';
    volume: number;
    pos: Vec3;
  };
}

export interface SharedJournalSnapshot {
  evidenceStatus: Record<EvidenceId, 'unknown' | 'confirmed' | 'ruled_out'>;
  observedClues: Record<BehaviorClueId, boolean>;
}

export interface WorldSnapshot {
  serverTimeMs: number;
  phase: RoomPhase;
  prepRemainingSec: number;
  missionElapsedSec: number;
  powerOn: boolean;
  familyPhotoAltered: boolean;
  activeHidingIds: string[];
  players: RemotePlayerSnapshot[];
  doors: DoorNetState[];
  roomLightsOn: Record<string, boolean>;
  droppedTools: DroppedToolNetState[];
  props: PropNetState[];
  ghost: GhostPublicSnapshot;
  journal: SharedJournalSnapshot;
  objectivesCompleted: string[];
  /** Authoritative per-room current temperature (server-side progressive freezing). */
  roomTempsC: Partial<Record<RoomId, number>>;
  /** Authoritative EMF spike state (never reveals ghost species directly). */
  emfSpike: {
    active: boolean;
    level: number;
    pos: Vec3;
  };
}

export type SharedParanormalEventKind =
  | 'door_knock'
  | 'whisper'
  | 'phantom_steps'
  | 'apparition_glimpse'
  | 'dead_silence'
  | 'photo_alter'
  | 'voice_callout'
  | 'lightning'
  | 'door_interact'
  | 'fuse_trip'
  | 'prop_knock'
  | 'radio_response'
  | 'hunt_start'
  | 'hunt_end';

export interface SharedWorldEvent {
  kind: SharedParanormalEventKind;
  pos?: Vec3;
  doorId?: string;
  slam?: boolean;
  subtitleKey?: string;
  durationSec?: number;
  sanityShock?: number;
  fearGain?: number;
}

export type HallucinationKind =
  | 'personal_whisper'
  | 'shadow_manifestation'
  | 'phantom_footsteps'
  | 'false_silhouette';

export interface PersonalHallucinationEvent {
  id: string;
  kind: HallucinationKind;
  pos: Vec3;
  durationSec: number;
  subtitleKey?: string;
}

export interface PlayerMissionOutcome {
  playerId: string;
  displayName: string;
  avatarId: AvatarId;
  survived: boolean;
  selectedGuess: GhostProfile['id'] | null;
  correctGhost: boolean;
  rewardRM: number;
  rewardXP: number;
}

export interface MultiplayerMissionResult {
  contract: ContractDef;
  actualGhost: GhostProfile;
  actualPersonality: PersonalityDef;
  activeEvidences: EvidenceId[];
  durationSec: number;
  eventsWitnessed: number;
  huntsSurvived: number;
  playerOutcomes: PlayerMissionOutcome[];
  summaryEn: string;
  summaryMs: string;
}

export interface CreateRoomPayload {
  sessionId: string;
  displayName: string;
  avatarId: AvatarId;
  isPublic: boolean;
  difficultyId: DifficultyId;
  platform: 'desktop' | 'mobile';
}

export interface JoinRoomPayload {
  sessionId: string;
  roomCode: string;
  displayName: string;
  avatarId: AvatarId;
  platform: 'desktop' | 'mobile';
}

export interface RoomActionAck<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}
