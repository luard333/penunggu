import { ICONS } from './icons';
import { t } from '../core/i18n';
import type { EquipmentId, GameSettings, InteractionTarget, Language } from '../core/types';

export interface MobileControlCallbacks {
  onMoveVector: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onSprint: (down: boolean) => void;
  onToggleCrouch: () => void;
  onInteract: () => void;
  onToggleFlashlight: () => void;
  onUseTool: () => void;
  onDropTool: () => void;
  onSelectSlot: (idx: 0 | 1 | 2) => void;
  onJournal: () => void;
  onPause: () => void;
  onFullscreen: () => void;
  onPttProximity?: (held: boolean) => void;
  onPttRadio?: (held: boolean) => void;
}

export class MobileControlsOverlay {
  readonly el: HTMLDivElement;
  readonly rotatePrompt: HTMLDivElement;

  private joyZone: HTMLDivElement;
  private joyKnob: HTMLDivElement;
  private lookZone: HTMLDivElement;
  private interactBtn: HTMLButtonElement;
  private lampBtn: HTMLButtonElement;
  private useBtn: HTMLButtonElement;
  private sprintBtn: HTMLButtonElement;
  private crouchBtn: HTMLButtonElement;
  private voiceCluster: HTMLDivElement;
  private micPttBtn: HTMLButtonElement;
  private radioPttBtn: HTMLButtonElement;
  private slotBtns: HTMLButtonElement[] = [];

  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private lookPointerId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;
  private touchSensitivity = 1.1;
  private sprintActive = false;
  private portraitDismissed = false;
  private cb: MobileControlCallbacks;

  constructor(root: HTMLElement, cb: MobileControlCallbacks) {
    this.cb = cb;

    this.el = document.createElement('div');
    this.el.className = 'mobile-controls hidden';
    this.el.setAttribute('aria-label', 'Touch Controls');

    // Dedicated look drag area covering open center-right side (stays clear behind buttons)
    this.lookZone = document.createElement('div');
    this.lookZone.className = 'mc-look-zone';

    // Virtual joystick pad
    this.joyZone = document.createElement('div');
    this.joyZone.className = 'mc-joystick-zone';
    const baseRing = document.createElement('div');
    baseRing.className = 'mc-joystick-ring';
    this.joyKnob = document.createElement('div');
    this.joyKnob.className = 'mc-joystick-knob';
    baseRing.appendChild(this.joyKnob);
    this.joyZone.appendChild(baseRing);

    // Top-right compact system buttons (Journal, Pause, Fullscreen)
    const topBar = document.createElement('div');
    topBar.className = 'mc-top-bar';
    const fsBtn = this.makeBtn('mc-sys-btn', ICONS.fullscreen, 'Fullscreen', () => cb.onFullscreen());
    const jBtn = this.makeBtn('mc-sys-btn', ICONS.journal, 'Journal', () => cb.onJournal());
    const pBtn = this.makeBtn('mc-sys-btn', ICONS.pause, 'Pause', () => cb.onPause());
    topBar.append(fsBtn, jBtn, pBtn);

    // Equipment slot pills (tappable 1-3)
    const slotStrip = document.createElement('div');
    slotStrip.className = 'mc-slot-strip';
    const specs: Array<{ idx: 0 | 1 | 2; icon: string; lbl: string }> = [
      { idx: 0, icon: ICONS.emf, lbl: 'EMF' },
      { idx: 1, icon: ICONS.thermo, lbl: '°C' },
      { idx: 2, icon: ICONS.radio, lbl: 'RX' },
    ];
    for (const sp of specs) {
      const b = this.makeBtn('mc-slot-btn', `${sp.icon}<span>${sp.lbl}</span>`, sp.lbl, () =>
        cb.onSelectSlot(sp.idx),
      );
      slotStrip.appendChild(b);
      this.slotBtns.push(b);
    }

    // Action button cluster with distinct icons + crisp micro-labels
    const actionCluster = document.createElement('div');
    actionCluster.className = 'mc-actions';
    this.interactBtn = this.makeBtn(
      'mc-btn mc-interact',
      `${ICONS.interact}<span class="mc-lbl">E</span>`,
      'Interact',
      () => cb.onInteract(),
    );
    this.useBtn = this.makeBtn(
      'mc-btn',
      `${ICONS.use}<span class="mc-lbl">USE</span>`,
      'Use Tool',
      () => cb.onUseTool(),
    );
    this.lampBtn = this.makeBtn(
      'mc-btn',
      `${ICONS.flashlight}<span class="mc-lbl">LAMP</span>`,
      'Flashlight',
      () => cb.onToggleFlashlight(),
    );
    this.sprintBtn = this.makeBtn(
      'mc-btn',
      `${ICONS.sprint}<span class="mc-lbl">RUN</span>`,
      'Sprint',
      () => {
        this.sprintActive = !this.sprintActive;
        this.sprintBtn.classList.toggle('active', this.sprintActive);
        cb.onSprint(this.sprintActive);
      },
    );
    this.crouchBtn = this.makeBtn(
      'mc-btn',
      `${ICONS.crouch}<span class="mc-lbl">LOW</span>`,
      'Crouch',
      () => cb.onToggleCrouch(),
    );
    const dropBtn = this.makeBtn(
      'mc-btn mc-small',
      `${ICONS.drop}<span class="mc-lbl">DROP</span>`,
      'Drop Equipment',
      () => cb.onDropTool(),
    );

    actionCluster.append(
      this.interactBtn,
      this.useBtn,
      this.lampBtn,
      this.sprintBtn,
      this.crouchBtn,
      dropBtn,
    );

    // Phase 2.1: Dedicated mobile multiplayer hold-to-talk cluster (Local Mic + Walkie-Talkie)
    this.voiceCluster = document.createElement('div');
    this.voiceCluster.className = 'mc-voice-cluster hidden';
    this.micPttBtn = this.makeHoldBtn(
      'mc-btn mc-voice-btn mc-mic-btn',
      `${ICONS.mic}<span class="mc-lbl">MIC</span>`,
      'Hold to Talk (Proximity)',
      (held) => {
        this.micPttBtn.classList.toggle('active', held);
        cb.onPttProximity?.(held);
      },
    );
    this.radioPttBtn = this.makeHoldBtn(
      'mc-btn mc-voice-btn mc-radio-btn',
      `${ICONS.walkie}<span class="mc-lbl">TX</span>`,
      'Hold to Talk (Walkie-Talkie)',
      (held) => {
        this.radioPttBtn.classList.toggle('active', held);
        cb.onPttRadio?.(held);
      },
    );
    this.voiceCluster.append(this.micPttBtn, this.radioPttBtn);

    this.el.append(this.lookZone, this.joyZone, topBar, slotStrip, this.voiceCluster, actionCluster);
    root.appendChild(this.el);

    // Portrait orientation rotation prompt (shown on narrow portrait screens when mobile controls enabled)
    this.rotatePrompt = document.createElement('div');
    this.rotatePrompt.className = 'rotate-prompt hidden ui-interactive';
    this.rotatePrompt.innerHTML = `
      <div class="rotate-card">
        <div class="rotate-icon">${ICONS.rotate}</div>
        <h2 id="rot-title">ROTATE DEVICE</h2>
        <p id="rot-desc"></p>
        <button class="action-btn ghost" id="rot-dismiss"></button>
      </div>
    `;
    this.rotatePrompt.querySelector('#rot-dismiss')!.addEventListener('click', () => {
      this.portraitDismissed = true;
      this.rotatePrompt.classList.add('hidden');
    });
    root.appendChild(this.rotatePrompt);

    this.bindTouchGestures();
  }

  private makeBtn(cls: string, html: string, label: string, onTap: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.innerHTML = html;
    b.setAttribute('aria-label', label);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onTap();
    });
    return b;
  }

  private makeHoldBtn(
    cls: string,
    html: string,
    label: string,
    onHold: (held: boolean) => void,
  ): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.innerHTML = html;
    b.setAttribute('aria-label', label);
    let activePtr: number | null = null;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (activePtr !== null) return;
      activePtr = e.pointerId;
      try {
        b.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
      onHold(true);
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId !== activePtr) return;
      activePtr = null;
      onHold(false);
    };
    b.addEventListener('pointerup', release);
    b.addEventListener('pointercancel', release);
    b.addEventListener('lostpointercapture', () => {
      if (activePtr !== null) {
        activePtr = null;
        onHold(false);
      }
    });
    return b;
  }

  setMultiplayerVoiceVisible(visible: boolean, alive = true): void {
    this.voiceCluster.classList.toggle('hidden', !visible);
    this.radioPttBtn.disabled = !alive;
    this.radioPttBtn.style.opacity = alive ? '1' : '0.35';
  }

  private bindTouchGestures(): void {
    // Left joystick multitouch tracking
    this.joyZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.joyPointerId !== null) return;
      this.joyPointerId = e.pointerId;
      try {
        this.joyZone.setPointerCapture?.(e.pointerId);
      } catch {
        // Synthetic or canceled touch pointers may not have an active capture handle
      }
      const rect = this.joyZone.getBoundingClientRect();
      this.joyOriginX = rect.left + rect.width * 0.5;
      this.joyOriginY = rect.top + rect.height * 0.5;
      this.updateJoystick(e.clientX, e.clientY);
    });

    this.joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      this.updateJoystick(e.clientX, e.clientY);
    });

    const releaseJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.joyKnob.style.transform = 'translate(-50%, -50%)';
      this.cb.onMoveVector(0, 0);
    };
    this.joyZone.addEventListener('pointerup', releaseJoy);
    this.joyZone.addEventListener('pointercancel', releaseJoy);

    // Right look pad multitouch tracking (supports simultaneous move + aim!)
    this.lookZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.lookPointerId !== null) return;
      this.lookPointerId = e.pointerId;
      try {
        this.lookZone.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore capture denial on synthetic/canceled pointers
      }
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
    });

    this.lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.lookLastX;
      const dy = e.clientY - this.lookLastY;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      this.cb.onLookDelta(dx * 2.1 * this.touchSensitivity, dy * 2.1 * this.touchSensitivity);
    });

    const releaseLook = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPointerId) return;
      this.lookPointerId = null;
    };
    this.lookZone.addEventListener('pointerup', releaseLook);
    this.lookZone.addEventListener('pointercancel', releaseLook);
  }

  private updateJoystick(cx: number, cy: number): void {
    const maxR = 44;
    const dx = cx - this.joyOriginX;
    const dy = cy - this.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const nx = dist > 2 ? (Math.cos(angle) * clamped) / maxR : 0;
    const ny = dist > 2 ? (Math.sin(angle) * clamped) / maxR : 0;

    this.joyKnob.style.transform = `translate(calc(-50% + ${nx * maxR}px), calc(-50% + ${ny * maxR}px))`;
    // Note: up on screen (negative ny) maps to forward (+1)
    this.cb.onMoveVector(nx, -ny);
  }

  applySettings(settings: GameSettings): void {
    this.touchSensitivity = settings.touchSensitivity;
    this.el.style.setProperty('--mc-scale', String(settings.touchControlSize));
    this.el.style.setProperty('--mc-opacity', String(settings.touchControlOpacity));
    this.el.classList.toggle('left-handed', settings.leftHanded);
  }

  resetTransient(): void {
    this.joyPointerId = null;
    this.lookPointerId = null;
    this.sprintActive = false;
    this.sprintBtn.classList.remove('active');
    this.joyKnob.style.transform = 'translate(-50%, -50%)';
    this.cb.onMoveVector(0, 0);
    this.cb.onSprint(false);
  }

  update(opts: {
    showControls: boolean;
    mobileEnabled: boolean;
    lang: Language;
    prompt: InteractionTarget | null;
    isHiding: boolean;
    flashlightOn: boolean;
    radioOn: boolean;
    isCrouching: boolean;
    activeSlot: EquipmentId | null;
    ownedSlots: EquipmentId[];
  }): void {
    this.el.classList.toggle('hidden', !opts.showControls);

    // Portrait check shown only when touch/mobile controls are active and viewport is taller than wide
    const isPortrait = window.innerHeight > window.innerWidth * 1.05;
    const showRotate = opts.mobileEnabled && isPortrait && !this.portraitDismissed;
    this.rotatePrompt.classList.toggle('hidden', !showRotate);
    if (showRotate) {
      this.rotatePrompt.querySelector('#rot-title')!.textContent = t('rotate_title', opts.lang);
      this.rotatePrompt.querySelector('#rot-desc')!.textContent = t('rotate_desc', opts.lang);
      this.rotatePrompt.querySelector('#rot-dismiss')!.textContent = t('continue_anyway', opts.lang);
    }

    if (!opts.showControls) return;

    this.interactBtn.classList.toggle('ready', Boolean(opts.prompt) || opts.isHiding);
    this.lampBtn.classList.toggle('active', opts.flashlightOn);
    this.useBtn.classList.toggle('active', opts.radioOn && opts.activeSlot === 'spirit_radio');
    this.crouchBtn.classList.toggle('active', opts.isCrouching);

    const ids: EquipmentId[] = ['emf_reader', 'thermometer', 'spirit_radio'];
    for (let i = 0; i < 3; i++) {
      const b = this.slotBtns[i];
      b.classList.toggle('active', opts.activeSlot === ids[i]);
      b.classList.toggle('dropped', !opts.ownedSlots.includes(ids[i]));
    }
  }
}
