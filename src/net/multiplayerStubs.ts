import type { DifficultyId, EquipmentId, GhostState, Vec3 } from '../core/types';

/**
 * Phase 2 Multiplayer architecture stubs.
 * Intentionally unimplemented in Phase 1 vertical slice while keeping
 * clear server-authoritative boundaries (clients never receive definitive ghost identity).
 */
export interface MultiplayerRoomConfig {
  roomCode: string;
  hostPlayerId: string;
  maxPlayers: 4;
  difficultyId: DifficultyId;
  mapId: 'rumah_terbiar';
}

export interface NetworkPlayerSnapshot {
  playerId: string;
  displayName: string;
  position: Vec3;
  yaw: number;
  pitch: number;
  isCrouching: boolean;
  isFlashlightOn: boolean;
  activeTool: EquipmentId | null;
  isAlive: boolean;
}

export interface ServerGhostSnapshot {
  position: Vec3;
  yaw: number;
  state: GhostState;
  isManifested: boolean;
  /** Definitive species ID stays strictly server-side until extraction/report phase. */
  apparitionVariant: number;
}

export interface MultiplayerTransportStub {
  connect(serverUrl: string): Promise<void>;
  joinRoom(roomCode: string, displayName: string): Promise<MultiplayerRoomConfig>;
  leaveRoom(): void;
  sendPlayerState(snapshot: NetworkPlayerSnapshot): void;
}

export interface ProximityVoiceStub {
  initialize(): Promise<void>;
  updateListener(pos: Vec3, forward: Vec3): void;
  setPeerPosition(peerId: string, pos: Vec3): void;
  setRadioActive(active: boolean): void;
  dispose(): void;
}
