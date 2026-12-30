import { formatTimeMMSS } from '../core/math';
import { t } from '../core/i18n';
import { ROOM_BY_ID } from '../data/mapLayout';
import { ICONS } from './icons';
import type { EquipmentId, InteractionTarget, Language, PerfSnapshot, RoomId } from '../core/types';

export interface HudState {
  visible: boolean;
  lang: Language;
  roomId: RoomId;
  prompt: InteractionTarget | null;
  activeSlot: EquipmentId | null;
  ownedSlots: EquipmentId[];
  flashlightOn: boolean;
  radioOn: boolean;
  subtitleText: string | null;
  pointerLocked: boolean;
  mobileControlsActive: boolean;
  isHiding: boolean;
  prepRemainingSec: number;
  showFps: boolean;
  perf: PerfSnapshot;
}

export class HudOverlay {
  readonly el: HTMLDivElement;
  private crosshair: HTMLDivElement;
  private promptEl: HTMLDivElement;
  private roomEl: HTMLDivElement;
  private keyHintEl: HTMLDivElement;
  private slotsEl: HTMLDivElement;
  private subtitleEl: HTMLDivElement;
  private lockHintEl: HTMLDivElement;
  private fpsEl: HTMLDivElement;
  private prepEl: HTMLDivElement;
  private lastSlotsKey = '';
  private lastRoomText = '';
  private lastPrepText = '';
  private lastFpsText = '';

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'hidden';

    this.crosshair = document.createElement('div');
    this.crosshair.className = 'hud-crosshair';

    this.promptEl = document.createElement('div');
    this.promptEl.className = 'hud-prompt hidden';

    this.roomEl = document.createElement('div');
    this.roomEl.className = 'hud-room-tag';

    this.keyHintEl = document.createElement('div');
    this.keyHintEl.className = 'hud-key-hint';
    this.keyHintEl.textContent = 'WASD · SHIFT · CTRL · F · 1-3 · G · E · J · V MIC · B RADIO · ESC';

    this.slotsEl = document.createElement('div');
    this.slotsEl.className = 'hud-slots';

    this.subtitleEl = document.createElement('div');
    this.subtitleEl.className = 'hud-subtitle hidden';

    this.lockHintEl = document.createElement('div');
    this.lockHintEl.className = 'hud-lock-hint hidden';

    this.fpsEl = document.createElement('div');
    this.fpsEl.className = 'hud-fps hidden';

    this.prepEl = document.createElement('div');
    this.prepEl.className = 'hud-prep-chip hidden';

    this.el.append(
      this.crosshair,
      this.promptEl,
      this.roomEl,
      this.keyHintEl,
      this.slotsEl,
      this.subtitleEl,
      this.lockHintEl,
      this.fpsEl,
      this.prepEl,
    );
    root.appendChild(this.el);
  }

  update(state: HudState): void {
    this.el.classList.toggle('hidden', !state.visible);
    if (!state.visible) return;

    const room = ROOM_BY_ID[state.roomId];
    const roomTxt = state.lang === 'ms' ? room.nameMs : room.nameEn;
    if (roomTxt !== this.lastRoomText) {
      this.roomEl.textContent = roomTxt;
      this.lastRoomText = roomTxt;
    }

    // Hide desktop keyboard legend & pointer lock banner when mobile touch UI is active
    this.keyHintEl.classList.toggle('hidden', state.mobileControlsActive);
    this.slotsEl.classList.toggle('hidden', state.mobileControlsActive);

    if (state.isHiding) {
      this.promptEl.textContent = t('hiding_hint', state.lang);
      this.promptEl.classList.remove('hidden');
      this.crosshair.classList.remove('active');
    } else if (state.prompt) {
      this.promptEl.textContent = state.lang === 'ms' ? state.prompt.promptMs : state.prompt.promptEn;
      this.promptEl.classList.remove('hidden');
      this.crosshair.classList.add('active');
    } else {
      this.promptEl.classList.add('hidden');
      this.crosshair.classList.remove('active');
    }

    if (!state.mobileControlsActive) {
      const slotsKey = `${state.flashlightOn}|${state.activeSlot}|${state.radioOn}|${state.ownedSlots.join(',')}`;
      if (slotsKey !== this.lastSlotsKey) {
        this.lastSlotsKey = slotsKey;
        const order: Array<{ id: EquipmentId; num: string; label: string; icon: string }> = [
          { id: 'emf_reader', num: '1', label: 'EMF', icon: ICONS.emf },
          { id: 'thermometer', num: '2', label: '°C', icon: ICONS.thermo },
          {
            id: 'spirit_radio',
            num: '3',
            label: state.radioOn ? 'RX ON' : 'RX',
            icon: ICONS.radio,
          },
        ];

        this.slotsEl.innerHTML =
          `<div class="hud-slot ${state.flashlightOn ? 'active' : ''}">${ICONS.flashlight}<span>F</span></div>` +
          order
            .map((item) => {
              const owned = state.ownedSlots.includes(item.id);
              const active = state.activeSlot === item.id;
              return `<div class="hud-slot ${active ? 'active' : ''} ${owned ? '' : 'dropped'}">${item.icon}<span>${item.num} ${item.label}</span></div>`;
            })
            .join('');
      }
    }

    if (state.subtitleText) {
      this.subtitleEl.textContent = state.subtitleText;
      this.subtitleEl.classList.remove('hidden');
    } else {
      this.subtitleEl.classList.add('hidden');
    }

    if (!state.pointerLocked && !state.mobileControlsActive) {
      this.lockHintEl.textContent = t('click_to_lock', state.lang);
      this.lockHintEl.classList.remove('hidden');
    } else {
      this.lockHintEl.classList.add('hidden');
    }

    if (state.showFps) {
      const fpsTxt = `${Math.round(state.perf.fps)} FPS (cap ${state.perf.fpsLimit}) · ${state.perf.frameMs.toFixed(1)}ms · ${state.perf.drawCalls} DC · ${Math.round(state.perf.triangles / 1000)}k tri`;
      if (fpsTxt !== this.lastFpsText) {
        this.fpsEl.textContent = fpsTxt;
        this.lastFpsText = fpsTxt;
      }
      this.fpsEl.classList.remove('hidden');
    } else {
      this.fpsEl.classList.add('hidden');
    }

    if (state.prepRemainingSec > 0) {
      const prepTxt = `${t('prep_label', state.lang)} ${formatTimeMMSS(state.prepRemainingSec)}`;
      if (prepTxt !== this.lastPrepText) {
        this.prepEl.textContent = prepTxt;
        this.lastPrepText = prepTxt;
      }
      this.prepEl.classList.toggle('touch', state.mobileControlsActive);
      this.prepEl.classList.remove('hidden');
    } else {
      this.prepEl.classList.add('hidden');
    }
  }
}
