import { SeededRng } from '../core/math';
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
    this.emfSpikePos = { ...pos };
    this.emfSpikeTimer = 9.0;
    const canEmf5 = this.hasReliableEvidence('emf_5');
    if (canEmf5 && (strongEvent ? this.rng.next() < 0.9 : this.rng.next() < 0.35)) {
      this.emfSpikeLevel = 5;
      this.observedEmf5 = true;
    } else {
      this.emfSpikeLevel = strongEvent ? 4 : this.rng.int(2, 3);
    }
    return this.emfSpikeLevel;
  }

  computeEmfAt(pos: { x: number; y: number; z: number }, ghostDist: number, isHunting: boolean): number {
    if (isHunting && ghostDist < 10) {
      return ghostDist < 4 ? 4 : 3;
    }
    if (this.emfSpikeTimer > 0) {
      const d = Math.hypot(pos.x - this.emfSpikePos.x, pos.z - this.emfSpikePos.z);
      if (d < 4.5) return this.emfSpikeLevel;
      if (d < 7.8) return Math.max(2, this.emfSpikeLevel - 2);
    }
    if (ghostDist < 3.6) return 2;
    return 1;
  }

  computeRoomTempC(baseRoomTempC: number, isGhostRoom: boolean, time: number): number {
    if (!isGhostRoom) {
      return baseRoomTempC + Math.sin(time * 0.17) * 0.35;
    }
    if (this.hasReliableEvidence('freezing')) {
      this.observedFreezing = true;
      return -2.4 + Math.sin(time * 0.42) * 1.1;
    }
    // Non-freezing ghost rooms still chill slightly, modulated by species ambientCoolExtraC (clue for Pocong!)
    return Math.max(4.8, baseRoomTempC - 9.5 - this.plan.ghost.ambientCoolExtraC + Math.sin(time * 0.3) * 0.8);
  }

  tryTriggerRadioResponse(nowSec: number, ghostDist: number, inGhostRoom: boolean): boolean {
    if (!this.hasReliableEvidence('spirit_radio')) return false;
    if (nowSec - this.lastRadioResponseAt < 4.5) return false;
    if (ghostDist > 6.0 && !inGhostRoom) return false;
    this.lastRadioResponseAt = nowSec;
    if (this.rng.next() > 0.48) return false;
    this.observedRadio = true;
    this.radioResponseActive = true;
    return true;
  }

  update(dt: number, nowSec: number): void {
    if (this.emfSpikeTimer > 0) {
      this.emfSpikeTimer = Math.max(0, this.emfSpikeTimer - dt);
      if (this.emfSpikeTimer === 0) this.emfSpikeLevel = 1;
    }
    if (this.radioResponseActive && nowSec - this.lastRadioResponseAt > 2.4) {
      this.radioResponseActive = false;
    }
  }
}
