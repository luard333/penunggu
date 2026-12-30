import { SeededRng } from '../core/math.ts';
import type { DifficultyDef, EvidenceId, GhostProfile } from '../core/types';

export interface ActiveEvidencePlan {
  ghost: GhostProfile;
  reliableEvidences: EvidenceId[];
  hiddenEvidence: EvidenceId | null;
}

export function buildEvidencePlan(
  ghost: GhostProfile,
  difficulty: DifficultyDef,
  rng: SeededRng,
): ActiveEvidencePlan {
  const shuffled = rng.shuffle(ghost.evidences);
  const count = Math.min(shuffled.length, difficulty.reliableEvidenceCount);
  const reliableEvidences = shuffled.slice(0, count);
  const hiddenEvidence = shuffled.length > count ? shuffled[count] : null;
  return {
    ghost,
    reliableEvidences,
    hiddenEvidence,
  };
}

export class EvidenceSystem {
  plan: ActiveEvidencePlan;
  emfSpikeTimer = 0;
  emfSpikeLevel = 1;
  emfSpikePos = { x: 0, y: 1.5, z: 0 };

  lastRadioResponseAt = -999;
  radioResponseActive = false;

  observedEmf5 = false;
  observedFreezing = false;
  observedRadio = false;
  observedDoorTrace = false;

  /** Seconds the entity has chilled its active room (drives gradual drop to freezing). */
  ghostRoomChillSec = 0;
  /** Smoothed thermometer reading so players must hold the tool in a room ~3-5s to stabilize. */
  displayedTempC = 26.8;

  private rng: SeededRng;

  constructor(plan: ActiveEvidencePlan, rng: SeededRng) {
    this.plan = plan;
    this.rng = rng;
  }

  hasReliableEvidence(ev: EvidenceId): boolean {
    return this.plan.reliableEvidences.includes(ev);
  }

  /**
   * Emits a real EMF world event tied directly to ghost actions.
   * Escalates to Level 5 only when the entity carries reliable EMF_5 evidence.
   */
  emitInteractionEmf(pos: { x: number; y: number; z: number }, strongEvent = false): number {
    this.emfSpikePos = { x: pos.x, y: Math.max(pos.y, 1.8), z: pos.z };
    this.emfSpikeTimer = 7.5;
    const canEmf5 = this.hasReliableEvidence('emf_5');
    if (canEmf5 && (strongEvent ? this.rng.next() < 0.45 : this.rng.next() < 0.18)) {
      this.emfSpikeLevel = 5;
      this.observedEmf5 = true;
    } else {
      this.emfSpikeLevel = strongEvent ? 4 : this.rng.int(2, 3);
    }
    return this.emfSpikeLevel;
  }

  computeEmfAt(
    pos: { x: number; y: number; z: number },
    ghostDist: number,
    isHunting: boolean,
    hasSpikeLos = true,
  ): number {
    if (isHunting && ghostDist < 9.0) {
      return ghostDist < 5.5 ? 4 : 3;
    }
    if (this.emfSpikeTimer > 0) {
      const d = Math.hypot(pos.x - this.emfSpikePos.x, pos.z - this.emfSpikePos.z);
      const wallPenalty = hasSpikeLos ? 0 : 2;
      if (d < 1.9) return Math.max(1, this.emfSpikeLevel - wallPenalty);
      if (d < 3.8) return Math.max(1, this.emfSpikeLevel - 2 - wallPenalty);
    }
    if (ghostDist < 2.2) return 2;
    return 1;
  }

  computeRoomTempC(baseRoomTempC: number, isGhostRoom: boolean, time: number): number {
    if (!isGhostRoom) {
      return baseRoomTempC + Math.sin(time * 0.17) * 0.35;
    }
    // Progressive cooling: ~20s noticeably cool (~18C), ~45s cold (~9C), ~70-75s crosses 0C for freezing ghosts.
    const chillRatio = Math.min(1, this.ghostRoomChillSec / 75);
    const eased = Math.pow(chillRatio, 0.9);
    if (this.hasReliableEvidence('freezing')) {
      const targetC = -2.4 + Math.sin(time * 0.42) * 0.9;
      const temp = baseRoomTempC + (targetC - baseRoomTempC) * eased;
      if (temp <= 0.2) this.observedFreezing = true;
      return temp;
    }
    // Non-freezing ghost rooms chill slowly down to cool tropical night temps, modulated by ambientCoolExtraC
    const minNonFreezing = Math.max(4.8, baseRoomTempC - 9.5 - this.plan.ghost.ambientCoolExtraC);
    const targetC = minNonFreezing + Math.sin(time * 0.3) * 0.7;
    return baseRoomTempC + (targetC - baseRoomTempC) * eased;
  }

  tryTriggerRadioResponse(
    nowSec: number,
    ghostDist: number,
    inGhostRoom: boolean,
    roomLightOff: boolean,
  ): boolean {
    if (!this.hasReliableEvidence('spirit_radio')) return false;
    if (!roomLightOff) return false;
    if (nowSec - this.lastRadioResponseAt < 6.5) return false;
    if (ghostDist > 5.0 && !inGhostRoom) return false;
    this.lastRadioResponseAt = nowSec;
    if (this.rng.next() > 0.38) return false;
    this.observedRadio = true;
    this.radioResponseActive = true;
    return true;
  }

  notifyRoomRelocated(): void {
    this.ghostRoomChillSec *= 0.4;
  }

  update(
    dt: number,
    nowSec: number,
    targetRoomTempC = 26.8,
    ghostInHomeRoom = true,
    thermoEquipped = false,
  ): void {
    if (this.emfSpikeTimer > 0) {
      this.emfSpikeTimer = Math.max(0, this.emfSpikeTimer - dt);
      if (this.emfSpikeTimer === 0) this.emfSpikeLevel = 1;
    }
    if (this.radioResponseActive && nowSec - this.lastRadioResponseAt > 2.4) {
      this.radioResponseActive = false;
    }
    // Cool the ghost's room progressively (faster when the entity is physically lingering in it)
    const chillRate = ghostInHomeRoom ? 1.0 : 0.45;
    this.ghostRoomChillSec = Math.min(120, this.ghostRoomChillSec + dt * chillRate);

    // Smooth thermometer sensor stabilization (~3-5s when held out)
    const settle = thermoEquipped ? 0.52 : 0.2;
    this.displayedTempC += (targetRoomTempC - this.displayedTempC) * (1 - Math.exp(-settle * dt));
  }
}
