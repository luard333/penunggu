export type Language = 'en' | 'ms';

export type QualityPreset = 'mobile_perf' | 'low' | 'medium' | 'high' | 'ultra';

export type FpsLimit = 30 | 45 | 60;

export type MobileControlsMode = 'auto' | 'on' | 'off';

export type AppScreen =
  | 'menu'
  | 'contracts'
  | 'equipment'
  | 'journal'
  | 'settings'
  | 'multiplayer'
  | 'quit'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'results';

export type DifficultyId = 'amateur' | 'investigator' | 'professional' | 'nightmare' | 'malam_terkutuk';

export type GhostSpeciesId = 'pontianak' | 'pocong' | 'hantu_raya';

export type GhostPersonalityId =
  | 'passive'
  | 'playful'
  | 'deceptive'
  | 'aggressive'
  | 'territorial'
  | 'unpredictable';

export type GhostState =
  | 'dormant'
  | 'wandering'
  | 'observing'
  | 'stalking'
  | 'interacting'
  | 'investigating'
  | 'manifesting'
  | 'deceiving'
  | 'hunting'
  | 'recovering';

export type EvidenceId = 'emf_5' | 'freezing' | 'spirit_radio' | 'door_trace';

export type BehaviorClueId =
  | 'veranda_window_bias'
  | 'heavy_electrical_surge'
  | 'anchored_cold_drop'
  | 'single_thud_cadence'
  | 'double_stride_heavy'
  | 'light_aggression';

export type EquipmentId = 'emf_reader' | 'thermometer' | 'spirit_radio';

export type SurfaceType = 'mud' | 'wood' | 'tile';

export type RoomId =
  | 'exterior_front'
  | 'van_safe_zone'
  | 'porch'
  | 'side_veranda'
  | 'anjung'
  | 'living_room'
  | 'secondary_bedroom'
  | 'hallway'
  | 'main_bedroom'
  | 'third_bedroom'
  | 'dining_room'
  | 'storage'
  | 'kitchen'
  | 'bathroom'
  | 'west_orchard'
  | 'orchard_shed'
  | 'east_yard'
  | 'backyard';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RoomDef {
  id: RoomId;
  nameEn: string;
  nameMs: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  ceilingY: number;
  surface: SurfaceType;
  isInterior: boolean;
  reverbType: 'exterior' | 'wood' | 'tile';
  baseTempC: number;
  hasLightSwitch: boolean;
  lightPos?: Vec3;
  lightColor?: number;
  hasCeilingFan?: boolean;
  fanPos?: Vec3;
}

export interface WallSegmentDef {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  baseY: number;
  topY: number;
  thickness: number;
  material: 'timber' | 'bamboo' | 'tile' | 'railing' | 'plaster_wood';
  windowOpening?: {
    offsetRatio: number;
    width: number;
    sillY: number;
    headY: number;
  };
  doorOpening?: {
    offsetRatio: number;
    width: number;
    height: number;
    doorId?: string;
    hasCurtain?: boolean;
  };
  occludesAudio: boolean;
  blocksLos: boolean;
}

export interface DoorDef {
  id: string;
  roomA: RoomId;
  roomB: RoomId;
  hingePos: Vec3;
  width: number;
  height: number;
  thickness: number;
  closedAngle: number;
  openAngle: number;
  isExterior: boolean;
  startsOpen?: boolean;
}

export interface HidingSpotDef {
  id: string;
  roomId: RoomId;
  pos: Vec3;
  facingYaw: number;
  exitPos: Vec3;
  labelEn: string;
  labelMs: string;
  kind: 'wardrobe' | 'almari' | 'alcove';
}

export interface WaypointDef {
  id: string;
  roomId: RoomId;
  pos: Vec3;
  neighbors: string[];
}

export interface LightSwitchDef {
  pos: Vec3;
  rotY: number;
}

export interface GameSettings {
  quality: QualityPreset;
  shadowQuality: QualityPreset;
  textureQuality: QualityPreset;
  fogQuality: QualityPreset;
  vegetationDensity: QualityPreset;
  particleQuality: QualityPreset;
  antiAliasing: boolean;
  postProcessing: boolean;
  resolutionScale: number;
  fpsLimit: FpsLimit;
  fov: number;
  brightness: number;
  mouseSensitivity: number;
  touchSensitivity: number;
  touchControlSize: number;
  touchControlOpacity: number;
  leftHanded: boolean;
  mobileControlsMode: MobileControlsMode;
  masterVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  /** Phase 2.1 Voice Chat Settings */
  voiceEnabled: boolean;
  voiceMode: 'ptt' | 'vad';
  micDeviceId: string;
  micSensitivity: number;
  proximityVolume: number;
  radioVolume: number;
  selfMuted: boolean;
  language: Language;
  showFps: boolean;
  subtitles: boolean;
}

export interface GhostProfile {
  id: GhostSpeciesId;
  name: string;
  subtitleEn: string;
  subtitleMs: string;
  summaryEn: string;
  summaryMs: string;
  folkloreNoteEn: string;
  folkloreNoteMs: string;
  dossierImage: string;
  evidences: EvidenceId[];
  behaviorClues: BehaviorClueId[];
  huntSanityThreshold: number;
  baseHuntSpeed: number;
  losBoostSpeed: number;
  footstepIntervalSec: number;
  cadenceStyle: 'glide' | 'hop_thud' | 'heavy_double';
  roomAffinity: RoomId[];
  electricalSurgeWeight: number;
  doorSlamWeight: number;
  lightAggressionWeight: number;
  ambientCoolExtraC: number;
  anchorBias: number;
}

export interface PersonalityDef {
  id: GhostPersonalityId;
  nameEn: string;
  nameMs: string;
  activityMult: number;
  huntCooldownMult: number;
  deceptionChance: number;
  aggressionMult: number;
  roamRangeMult: number;
  eventIntervalMult: number;
}

export interface DifficultyDef {
  id: DifficultyId;
  nameEn: string;
  nameMs: string;
  descEn: string;
  descMs: string;
  enabledInPhase1: boolean;
  prepTimeSec: number;
  reliableEvidenceCount: number;
  huntDurationSec: number;
  huntCooldownSec: number;
  huntGraceSec: number;
  sanityDrainMult: number;
  activityMult: number;
  rewardMultiplier: number;
  hidingSpotsEnabledRatio: number;
}

export type OptionalObjectiveId =
  | 'witness_event'
  | 'trigger_emf_spike'
  | 'confirm_radio_response'
  | 'survive_hunt';

export interface OptionalObjective {
  id: OptionalObjectiveId;
  labelEn: string;
  labelMs: string;
  rewardRM: number;
  rewardXP: number;
  completed: boolean;
}

export interface ContractDef {
  caseNumber: string;
  mapId: 'rumah_terbiar';
  locationEn: string;
  locationMs: string;
  difficultyId: DifficultyId;
  incidentEn: string;
  incidentMs: string;
  reportsEn: string[];
  reportsMs: string[];
  optionalObjectives: OptionalObjective[];
  baseRewardRM: number;
  baseRewardXP: number;
  weatherLabelEn: string;
  weatherLabelMs: string;
  seed: number;
}

export interface JournalState {
  evidenceStatus: Record<EvidenceId, 'unknown' | 'confirmed' | 'ruled_out'>;
  observedClues: Record<BehaviorClueId, boolean>;
  selectedGuess: GhostSpeciesId | null;
}

export interface InvestigationResult {
  survived: boolean;
  correctGhost: boolean;
  contract: ContractDef;
  actualGhost: GhostProfile;
  actualPersonality: PersonalityDef;
  selectedGuess: GhostSpeciesId | null;
  activeEvidences: EvidenceId[];
  durationSec: number;
  eventsWitnessed: number;
  huntsSurvived: number;
  rewardRM: number;
  rewardXP: number;
  penaltiesNoteEn: string;
  penaltiesNoteMs: string;
}

export interface ProgressionData {
  moneyRM: number;
  xp: number;
  completedCases: number;
  correctIdentifications: number;
  unlockedDossiers: GhostSpeciesId[];
  caseHistory: Array<{
    caseNumber: string;
    ghostId: GhostSpeciesId;
    difficultyId: DifficultyId;
    correct: boolean;
    survived: boolean;
    rewardRM: number;
    timestamp: number;
  }>;
}

export interface InteractionTarget {
  id: string;
  kind: 'door' | 'light_switch' | 'fusebox' | 'hiding_spot' | 'dropped_tool' | 'family_photo' | 'van_terminal' | 'prop';
  promptEn: string;
  promptMs: string;
  distance: number;
  roomId?: RoomId;
  equipmentId?: EquipmentId;
}

export interface PerfSnapshot {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  fpsLimit: FpsLimit;
}
