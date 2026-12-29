import { SeededRng } from '../core/math';
import { WAYPOINTS } from '../data/mapLayout';
import type { AudioEngine } from '../audio/audioEngine';
import type { KampungMapRuntime } from '../graphics/kampungMap';
import type { GhostAI } from './ghostAI';
import type { EvidenceSystem } from './evidence';
import type { StringKey } from '../core/i18n';

export type ParanormalEventType =
  | 'flicker'
  | 'door_knock'
  | 'whisper'
  | 'phantom_steps'
  | 'apparition_glimpse'
  | 'dead_silence'
  | 'photo_alter'
  | 'voice_callout';

export class EventDirector {
  eventsWitnessed = 0;
  private cooldownSec = 14;
  private lightningTimer = 18;
  private rng: SeededRng;
  private photoAltered = false;

  private onSubtitle: (key: StringKey, durationSec: number) => void;
  private onLightningFlash: () => void;
  private onSanityShock: (sanityLoss: number, fearGain: number) => void;

  constructor(
    rng: SeededRng,
    onSubtitle: (key: StringKey, durationSec: number) => void,
    onLightningFlash: () => void,
    onSanityShock: (sanityLoss: number, fearGain: number) => void = () => {},
  ) {
    this.rng = rng;
    this.onSubtitle = onSubtitle;
    this.onLightningFlash = onLightningFlash;
    this.onSanityShock = onSanityShock;
  }

  reset(rng: SeededRng): void {
    this.rng = rng;
    this.eventsWitnessed = 0;
    this.cooldownSec = 24;
    this.photoAltered = false;
  }

  update(
    dt: number,
    ctx: {
      inHouse: boolean;
      ghost: GhostAI;
      map: KampungMapRuntime;
      audio: AudioEngine;
      evidence: EvidenceSystem;
      playerPos: { x: number; y: number; z: number };
      isMenu: boolean;
    },
  ): void {
    // Distant Borneo storm lightning + delayed thunder (works beautifully on Menu too!)
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = this.rng.range(16, 30);
      this.onLightningFlash();
      window.setTimeout(() => ctx.audio.playThunder(), this.rng.range(900, 2200));
    }

    if (ctx.isMenu || ctx.ghost.state === 'hunting') return;

    this.cooldownSec -= dt;
    if (this.cooldownSec > 0 || !ctx.inHouse) return;

    this.cooldownSec =
      this.rng.range(18, 32) * ctx.ghost.personality.eventIntervalMult;

    const eventPool: ParanormalEventType[] = [
      'door_knock',
      'whisper',
      'phantom_steps',
      'apparition_glimpse',
      'dead_silence',
      'photo_alter',
      'voice_callout',
    ];
    const chosen = this.rng.pick(eventPool);
    this.triggerEvent(chosen, ctx);
  }

  triggerEvent(
    kind: ParanormalEventType,
    ctx: {
      ghost: GhostAI;
      map: KampungMapRuntime;
      audio: AudioEngine;
      evidence: EvidenceSystem;
      playerPos: { x: number; y: number; z: number };
    },
  ): void {
    this.eventsWitnessed++;
    // Anchor physical event sources near the entity itself so EMF traces require locating the ghost
    const ghostOrigin = {
      x: ctx.ghost.pos.x + this.rng.range(-1.4, 1.4),
      y: ctx.ghost.pos.y + 1.2,
      z: ctx.ghost.pos.z + this.rng.range(-1.4, 1.4),
    };
    const nearbyPos = {
      x: ctx.playerPos.x + this.rng.range(-3.8, 3.8),
      y: ctx.playerPos.y + 1.2,
      z: ctx.playerPos.z + this.rng.range(-3.8, 3.8),
    };

    switch (kind) {
      case 'door_knock':
        ctx.audio.playParanormalKnock(ghostOrigin, 3);
        ctx.evidence.emitInteractionEmf(ghostOrigin, false);
        this.onSanityShock(3, 10);
        break;
      case 'whisper':
        ctx.audio.playWhisperEvent(nearbyPos);
        this.onSanityShock(4.5, 14);
        break;
      case 'phantom_steps': {
        for (let i = 0; i < 4; i++) {
          const stepPos = { x: nearbyPos.x + i * 0.45, y: 1.35, z: nearbyPos.z };
          window.setTimeout(() => ctx.audio.playFootstep('wood', 0.95, stepPos), i * 420);
        }
        this.onSanityShock(3.5, 11);
        break;
      }
      case 'apparition_glimpse': {
        const wp = WAYPOINTS.find((w) => w.roomId === ctx.ghost.homeRoom) ?? WAYPOINTS[4];
        ctx.ghost.forceManifest(2.2, wp.pos);
        ctx.evidence.emitInteractionEmf(wp.pos, true);
        ctx.audio.playTensionSting();
        this.onSanityShock(11, 28);
        break;
      }
      case 'dead_silence':
        ctx.audio.triggerDeadSilence(10.5);
        this.onSanityShock(5, 16);
        break;
      case 'photo_alter':
        if (!this.photoAltered) {
          this.photoAltered = true;
          ctx.map.setFamilyPhotoAltered(true);
          this.onSanityShock(4, 12);
        }
        break;
      case 'voice_callout': {
        const line = this.rng.pick<StringKey>([
          'call_prompt_1',
          'call_prompt_2',
          'call_prompt_3',
          'call_prompt_4',
        ]);
        ctx.audio.playWhisperEvent(nearbyPos);
        this.onSubtitle(line, 3.6);
        this.onSanityShock(4.5, 14);
        break;
      }
    }
  }
}
