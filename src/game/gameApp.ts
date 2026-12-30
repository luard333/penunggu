import * as THREE from 'three';
import { AudioEngine } from '../audio/audioEngine';
import { VoiceChatManager } from '../audio/voiceChat';
import { t, type StringKey } from '../core/i18n';
import { SeededRng } from '../core/math';
import { loadProgression, recordCaseResult } from '../core/progression';
import {
  loadSettings,
  presetToShadowSize,
  saveSettings,
  shouldShowMobileControls,
} from '../core/settings';
import { generateContract } from '../data/contracts';
import { DIFFICULTIES } from '../data/difficulties';
import { GHOST_LIST, validateGhostEvidenceMatrix } from '../data/ghosts';
import {
  DECK_Y,
  FUSEBOX_POS,
  HIDING_SPOTS,
  PLAYER_SPAWN_POS,
  ROOM_BY_ID,
} from '../data/mapLayout';
import { PERSONALITY_LIST } from '../data/personalities';
import { EquipmentManager } from '../gameplay/equipment';
import { EventDirector } from '../gameplay/eventDirector';
import { buildEvidencePlan, EvidenceSystem } from '../gameplay/evidence';
import { GhostAI } from '../gameplay/ghostAI';
import { PlayerController } from '../gameplay/player';
import { buildTropicalFoliage, type FoliageController } from '../graphics/foliage';
import { InvestigatorAvatarManager } from '../graphics/investigatorAvatars';
import { buildKampungMap, type KampungMapRuntime } from '../graphics/kampungMap';
import { createTextureBank, type TextureBank } from '../graphics/textures';
import { MultiplayerClient, type ConnectionStatus } from '../net/multiplayerClient';
import type {
  AvatarId,
  MultiplayerMissionResult,
  PersonalHallucinationEvent,
  PlayerAnimState,
  SharedWorldEvent,
  WorldSnapshot,
} from '../net/protocol';
import { PhysicsWorld } from '../physics/physicsWorld';
import { HudOverlay } from '../ui/hud';
import { renderJournalPanel } from '../ui/journal';
import {
  renderContractPanel,
  renderEquipmentPanel,
  renderMainMenu,
  renderPausePanel,
  renderResultsPanel,
  renderSettingsPanel,
  renderSimpleInfoPanel,
} from '../ui/menu';
import {
  renderMultiplayerLobbyPanel,
  renderMultiplayerResultsPanel,
} from '../ui/multiplayerLobby';
import { MobileControlsOverlay } from '../ui/mobileControls';
import type {
  AppScreen,
  BehaviorClueId,
  ContractDef,
  DifficultyId,
  EquipmentId,
  EvidenceId,
  FpsLimit,
  GameSettings,
  GhostSpeciesId,
  InteractionTarget,
  InvestigationResult,
  JournalState,
  PerfSnapshot,
  ProgressionData,
  QualityPreset,
} from '../core/types';

function emptyJournal(): JournalState {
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
    selectedGuess: null,
  };
}

export class GameApp {
  private canvas: HTMLCanvasElement;
  private uiLayer: HTMLElement;
  private fearOverlay: HTMLElement;
  private flashOverlay: HTMLElement;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private textures!: TextureBank;
  private map!: KampungMapRuntime;
  private foliage!: FoliageController;
  private physics!: PhysicsWorld;
  private audio: AudioEngine;
  private player: PlayerController;
  private equipment: EquipmentManager;
  private ghost: GhostAI | null = null;
  private evidence: EvidenceSystem | null = null;
  private eventDirector: EventDirector;

  private hud: HudOverlay;
  private mobileControls: MobileControlsOverlay;
  private overlayEl: HTMLElement | null = null;

  private settings: GameSettings;
  private progression: ProgressionData;
  private screen: AppScreen = 'menu';
  private previousScreen: AppScreen = 'menu';
  private settingsReturnScreen: AppScreen = 'menu';
  private journalReturnScreen: AppScreen = 'menu';
  private contract: ContractDef;
  private journal: JournalState = emptyJournal();
  private lastResult: InvestigationResult | null = null;

  private powerOn = true;
  private prepRemainingSec = 300;
  private missionElapsedSec = 0;
  private huntsSurvived = 0;
  private currentPrompt: InteractionTarget | null = null;
  private pointerLocked = false;
  private isDraggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private subtitleText: string | null = null;
  private subtitleTimer = 0;
  private menuSilhouetteTimer = 9;
  private menuSilhouetteHideTimer = 0;

  // Frame pacing & actual FPS measurement
  private rafId = 0;
  private lastTickMs = performance.now();
  private lastRenderMs = 0;
  private simAccum = 0;
  private clockSec = 0;
  private fpsWindowStart = performance.now();
  private renderedInWindow = 0;
  private smoothRenderMs = 16.6;
  private perf: PerfSnapshot = {
    fps: 0,
    frameMs: 16.6,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    fpsLimit: 60,
  };

  private raycaster = new THREE.Raycaster();
  private centerNdc = new THREE.Vector2(0, 0);
  private interactables: THREE.Object3D[] = [];
  private activeHidingIds = new Set<string>();
  private closeupActive = false;
  private vanMonitorTimer = 0;
  private lastVanMonitorKey = '';
  private lastEmfLevel = 0;
  private lastTempC = 26.5;
  private lastRayTimer = 0;
  private lastWallPullback = 0;
  private qaRecorder: MediaRecorder | null = null;
  private qaChunks: Blob[] = [];
  private qaRecordedUrl: string | null = null;
  private qaRenderPaused = false;

  // Phase 2.0 / 2.1 Multiplayer & Voice runtime state
  private multiplayerMode = false;
  private mpClient!: MultiplayerClient;
  private voice!: VoiceChatManager;
  private avatars!: InvestigatorAvatarManager;
  private mpVoiceHudEl: HTMLDivElement | null = null;
  private remoteFootstepTimers = new Map<string, number>();
  private qaShowcaseMode: { active: boolean; cameraPos: THREE.Vector3; lookAt: THREE.Vector3 } = {
    active: false,
    cameraPos: new THREE.Vector3(),
    lookAt: new THREE.Vector3(),
  };
  private mpDifficulty: DifficultyId = 'amateur';
  private mpIsPublic = true;
  private mpRoomCodeInput = '';
  private mpError: string | null = null;
  private mpCopiedToast = false;
  private mpSnapshot: WorldSnapshot | null = null;
  private mpLastResult: MultiplayerMissionResult | null = null;
  private mpLastGhostFootstepSeq = 0;
  private mpSnapshotsReceived = 0;
  private mpHallucinationsReceived: PersonalHallucinationEvent[] = [];
  private mpInteractPulseTimer = 0;
  private mpSpectating = false;
  private mpSpectateTargetId: string | null = null;
  private netGhostMesh!: THREE.Group;
  private netGhostTargetPos = new THREE.Vector3();
  private netGhostTargetYaw = 0;
  private hallucinationMesh!: THREE.Group;
  private hallucinationVisibleTimer = 0;
  private netDroppedGroup = new THREE.Group();
  private netDroppedMeshes = new Map<string, THREE.Group>();
  private spectatorBannerEl: HTMLDivElement | null = null;
  private mpHudStripEl: HTMLDivElement | null = null;

  constructor() {
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.uiLayer = document.getElementById('ui-layer')!;
    this.fearOverlay = document.getElementById('fear-overlay')!;
    this.flashOverlay = document.getElementById('flash-overlay')!;

    this.settings = loadSettings();
    // Optional URL override for testing/emulation: ?mobile=1
    const params = new URLSearchParams(window.location.search);
    if (params.get('mobile') === '1') {
      this.settings.mobileControlsMode = 'on';
    }

    this.progression = loadProgression();
    this.contract = generateContract('amateur', Date.now());

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: this.settings.antiAliasing,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.38 * this.settings.brightness;
    this.renderer.shadowMap.enabled = this.settings.shadowQuality !== 'low' && this.settings.shadowQuality !== 'mobile_perf';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1212);
    this.scene.fog = new THREE.FogExp2(0x101a19, 0.024);

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, window.innerWidth / window.innerHeight, 0.05, 150);
    this.scene.add(this.camera);

    this.audio = new AudioEngine(this.settings);
    this.player = new PlayerController(this.scene);
    this.equipment = new EquipmentManager(this.scene, this.camera);
    this.hud = new HudOverlay(this.uiLayer);
    this.mobileControls = new MobileControlsOverlay(this.uiLayer, {
      onMoveVector: (x, y) => this.player.setTouchMove(x, y),
      onLookDelta: (dx, dy) => {
        if (this.screen !== 'playing') return;
        this.player.applyLookDelta(dx, dy);
        this.equipment.addLookSway(dx, dy);
      },
      onSprint: (down) => this.player.setTouchSprint(down),
      onToggleCrouch: () => this.player.toggleTouchCrouch(),
      onInteract: () => this.performInteract(),
      onToggleFlashlight: () => {
        this.equipment.toggleFlashlight();
        this.audio.playSwitchClick();
      },
      onUseTool: () => this.handleUseTool(),
      onDropTool: () => {
        if (this.multiplayerMode) {
          this.handleMultiplayerDropTool();
          return;
        }
        const dropped = this.equipment.dropActiveTool(
          this.player.pos,
          this.player.getForwardVector(),
          this.physics,
        );
        if (dropped) {
          this.collectInteractables();
          this.audio.playSwitchClick();
        }
      },
      onSelectSlot: (idx) => {
        this.equipment.selectSlot(idx);
        this.audio.playSwitchClick();
      },
      onJournal: () => this.setScreen('journal'),
      onPause: () => this.setScreen('paused'),
      onFullscreen: () => this.toggleFullscreen(),
      onPttProximity: (held) => this.voice?.setPttProximity(held),
      onPttRadio: (held) => this.voice?.setPttRadio(held),
    });

    this.applyRendererSettings();

    this.eventDirector = new EventDirector(
      new SeededRng(4411),
      (key, dur) => this.showSubtitleKey(key, dur),
      () => this.triggerLightningFlash(),
      (sanityLoss, fearGain) => {
        if (this.player.currentRoom !== 'van_safe_zone') {
          this.player.sanity = Math.max(0, this.player.sanity - sanityLoss);
          this.player.fear = Math.min(100, this.player.fear + fearGain);
        }
      },
    );

    this.bindEvents();
  }

  async init(): Promise<void> {
    const validation = validateGhostEvidenceMatrix();
    if (!validation.valid) {
      console.error('Ghost evidence validation failed:', validation.issues);
    }

    this.textures = createTextureBank(this.settings.textureQuality);
    this.map = buildKampungMap(this.textures);
    this.scene.add(this.map.group);

    this.foliage = buildTropicalFoliage(this.textures);
    this.scene.add(this.foliage.group);

    this.avatars = new InvestigatorAvatarManager(this.scene);
    this.avatars.preloadAll();
    this.netGhostMesh = this.buildNeutralShadowMesh();
    this.netGhostMesh.visible = false;
    this.scene.add(this.netGhostMesh);

    this.hallucinationMesh = this.buildNeutralShadowMesh();
    this.hallucinationMesh.visible = false;
    this.scene.add(this.hallucinationMesh);

    this.netDroppedGroup.name = 'mp_dropped_tools';
    this.scene.add(this.netDroppedGroup);

    this.voice = new VoiceChatManager(this.audio, this.settings, {
      sendSignal: (kind, payload) => this.mpClient.sendRtcSignal(kind, payload),
      sendVoiceActivity: (channel, level, speaking) => this.mpClient.sendVoiceActivity(channel, level, speaking),
      onStatusChange: () => {
        if (this.screen === 'settings') {
          const permEl = document.getElementById('s-vperm');
          if (permEl) permEl.textContent = this.voice.micPermission.toUpperCase();
        }
      },
    });

    this.mpClient = new MultiplayerClient({
      onStatusChange: (status: ConnectionStatus, detail?: string) => {
        if (status === 'error' && detail) this.mpError = detail;
        else if (status === 'connected') {
          this.mpError = null;
          void this.mpClient.fetchIceServers().then((servers) => {
            if (servers.length > 0) this.voice.setIceServers(servers);
          });
        }
        if (this.screen === 'multiplayer') this.setScreen('multiplayer');
      },
      onPublicRooms: () => {
        if (this.screen === 'multiplayer' && !this.mpClient.lobbyState) {
          this.setScreen('multiplayer');
        }
      },
      onLobbyState: (room) => {
        void this.mpClient.requestAuthenticatedIceServers().then((res) => {
          if (res.iceServers.length > 0) this.voice.setIceServers(res.iceServers);
        });
        this.voice.syncPeerRoster(
          this.mpClient.playerId,
          room.players.map((p) => ({ playerId: p.playerId, alive: true })),
          true,
        );
        if (this.screen === 'multiplayer') {
          this.avatars.syncLobbyPlayers(room.players);
          this.setScreen('multiplayer');
        }
      },
      onRtcSignal: (kind, payload) => {
        void this.voice.handleSignal(kind, payload);
      },
      onPlayerReconcile: (payload) => {
        if (!this.multiplayerMode || this.mpSpectating) return;
        this.player.pos = { ...payload.pos };
      },
      onMissionStarted: ({ contract, snapshot }) => {
        this.startMultiplayerMission(contract, snapshot);
      },
      onWorldSnapshot: (snapshot) => {
        this.applyMultiplayerSnapshot(snapshot);
      },
      onWorldEvent: (ev) => {
        this.handleMultiplayerWorldEvent(ev);
      },
      onPersonalHallucination: (ev) => {
        this.handlePersonalHallucination(ev);
      },
      onPlayerDied: (payload) => {
        this.handleMultiplayerPlayerDied(payload);
      },
      onMissionResults: (result) => {
        this.finishMultiplayerMission(result);
      },
      onReturnedToLobby: (room) => {
        this.multiplayerMode = false;
        this.mpSpectating = false;
        this.mpSpectateTargetId = null;
        this.mpSnapshot = null;
        this.netGhostMesh.visible = false;
        this.hallucinationMesh.visible = false;
        this.clearNetDroppedTools();
        this.clearMpOverlays();
        this.avatars.syncLobbyPlayers(room.players);
        this.setScreen('multiplayer');
      },
      onRoomNotice: (notice) => {
        this.subtitleText = `${notice.playerName} disconnected`;
        this.subtitleTimer = 3.0;
      },
      onSessionReplaced: (reason) => {
        this.mpError = reason;
        this.multiplayerMode = false;
        this.clearMpOverlays();
        this.setScreen('multiplayer');
      },
    });

    this.physics = await PhysicsWorld.create(PLAYER_SPAWN_POS);
    this.collectInteractables();

    const rng = new SeededRng(Date.now());
    this.spawnGhostForContract(rng);
    this.ghost?.setMenuSilhouetteMode(true, { x: -5.4, y: DECK_Y, z: 5.75 }, false);

    this.applyRendererSettings();
    this.map.updateVanMonitor({
      caseNumber: this.contract.caseNumber,
      sanity: 100,
      fear: 6,
      prepRemainingSec: 300,
      powerOn: true,
      ghostStateHint: 'STANDBY',
    });

    if (import.meta.env.DEV || import.meta.env.VITE_ENABLE_QA === 'true') {
      this.exposeQaHook();
    }
    this.setScreen('menu');

    const now = performance.now();
    this.lastTickMs = now;
    this.lastRenderMs = now - 100;
    this.fpsWindowStart = now;
    this.loop(now);
  }

  private collectInteractables(): void {
    this.interactables = [];
    this.map.group.traverse((obj) => {
      if (obj.userData.interact) {
        this.interactables.push(obj);
      }
    });
    this.netDroppedGroup.traverse((obj) => {
      if (obj.userData.interact) {
        this.interactables.push(obj);
      }
    });
  }

  private toggleFullscreen(): void {
    const doc = document as Document & {
      webkitFullscreenElement?: Element;
      webkitExitFullscreen?: () => Promise<void>;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        void (doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.());
      } else {
        void (root.requestFullscreen?.() ?? root.webkitRequestFullscreen?.());
      }
    } catch {
      // Ignore fullscreen denial on restricted browsers (e.g. iPhone Safari)
    }
  }

  private applyRendererSettings(): void {
    const s = this.settings;
    const isMobilePerf = s.quality === 'mobile_perf';
    const maxDpr = isMobilePerf || s.quality === 'low' ? 1.0 : shouldShowMobileControls(s) ? 1.5 : 2.0;
    const ratio = Math.min(window.devicePixelRatio || 1, maxDpr) * s.resolutionScale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMappingExposure = 1.38 * s.brightness;

    // Fog quality & far plane tuned for expanded 62m x 80m Sabah estate
    const fogParams: Record<QualityPreset, { density: number; far: number }> = {
      mobile_perf: { density: 0.022, far: 82 },
      low: { density: 0.02, far: 98 },
      medium: { density: 0.024, far: 132 },
      high: { density: 0.026, far: 152 },
      ultra: { density: 0.028, far: 172 },
    };
    const fp = fogParams[s.fogQuality];
    this.camera.fov = s.fov;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.far = fp.far;
    this.camera.updateProjectionMatrix();
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = fp.density;
    }

    // Shadow quality (strictly off on mobile_perf & low)
    const shadowsEnabled = s.shadowQuality !== 'low' && s.shadowQuality !== 'mobile_perf' && !isMobilePerf;
    this.renderer.shadowMap.enabled = shadowsEnabled;
    if (this.map) {
      const sz = presetToShadowSize(s.shadowQuality);
      this.map.moonLight.castShadow = shadowsEnabled;
      this.map.moonLight.shadow.mapSize.set(sz, sz);
      this.map.moonLight.shadow.map?.dispose();
      this.map.moonLight.shadow.map = null;
      this.map.setParticleQuality(s.particleQuality);
    }

    // Vegetation density
    this.foliage?.setDensity(s.vegetationDensity);

    // Equipment optics quality (dual-beam + shadow on high/ultra only)
    this.equipment?.applyGraphicsSettings(s.quality, s.shadowQuality);
    this.avatars?.setQuality(s.quality);

    // Film grain & color grading toggle
    document.body.classList.toggle('pp-off', !s.postProcessing);

    // Input & Audio & Mobile Touch controls
    this.player?.setSensitivity(s.mouseSensitivity);
    this.audio?.applySettings(s);
    this.mobileControls?.applySettings(s);
    this.perf.fpsLimit = s.fpsLimit;
  }

  private spawnGhostForContract(rng: SeededRng): void {
    if (this.ghost) {
      this.scene.remove(this.ghost.mesh);
      this.ghost = null;
    }
    const profile = rng.pick(GHOST_LIST);
    const personality = rng.pick(PERSONALITY_LIST);
    const diff = DIFFICULTIES[this.contract.difficultyId];
    const plan = buildEvidencePlan(profile, diff, rng);
    this.evidence = new EvidenceSystem(plan, rng);

    this.ghost = new GhostAI({
      scene: this.scene,
      profile,
      personality,
      difficulty: diff,
      rng,
      onHuntStart: () => {
        for (const d of this.map.doors.values()) {
          if (d.def.isExterior) {
            d.isOpen = false;
            d.targetAngle = d.def.closedAngle;
            this.audio.playDoorCreak(d.def.hingePos, true);
          }
        }
        this.audio.playTensionSting();
        this.showSubtitleKey('hunt_warning', 4.5);
      },
      onHuntEnd: () => {
        this.huntsSurvived++;
        this.markObjectiveComplete('survive_hunt');
      },
      onPlayerCaught: () => {
        this.player.isAlive = false;
        this.finishInvestigation(false);
      },
      onDoorInteract: (doorId, slam) => {
        const d = this.map.doors.get(doorId);
        if (!d) return;
        d.isOpen = !d.isOpen;
        d.targetAngle = d.isOpen ? d.def.openAngle : d.def.closedAngle;
        this.audio.playDoorCreak(d.def.hingePos, slam);
      },
      onFuseTrip: () => {
        this.powerOn = false;
        this.map.setFusePower(false);
        this.audio.playSwitchClick(FUSEBOX_POS);
        this.showSubtitleKey('fuse_tripped', 3.4);
      },
    });
  }

  private startInvestigation(): void {
    this.multiplayerMode = false;
    this.mpSpectating = false;
    this.mpSpectateTargetId = null;
    this.netGhostMesh.visible = false;
    this.hallucinationMesh.visible = false;
    this.avatars?.clearAll();
    this.clearNetDroppedTools();
    this.clearMpOverlays();
    this.audio.unlock();
    this.audio.stopMenuMusic();

    const rng = new SeededRng(this.contract.seed);
    this.powerOn = true;
    this.map.setFusePower(true);
    this.map.setFamilyPhotoAltered(false);
    for (const d of this.map.doors.values()) {
      d.isOpen = Boolean(d.def.startsOpen);
      d.currentAngle = d.isOpen ? d.def.openAngle : d.def.closedAngle;
      d.targetAngle = d.currentAngle;
      d.pivot.rotation.y = d.currentAngle;
      this.map.setDoorTrace(d.def.id, false);
    }

    const diff = DIFFICULTIES[this.contract.difficultyId];
    const spotCount = Math.max(1, Math.round(HIDING_SPOTS.length * diff.hidingSpotsEnabledRatio));
    this.activeHidingIds = new Set(rng.shuffle(HIDING_SPOTS).slice(0, spotCount).map((s) => s.id));

    this.prepRemainingSec = diff.prepTimeSec;
    this.missionElapsedSec = 0;
    this.huntsSurvived = 0;
    this.journal = emptyJournal();
    this.player.reset(PLAYER_SPAWN_POS);
    this.equipment.reset();
    this.eventDirector.reset(rng);
    this.spawnGhostForContract(rng);
    this.ghost?.setMenuSilhouetteMode(false);
    this.collectInteractables();

    this.setScreen('playing');
    if (!shouldShowMobileControls(this.settings)) {
      this.tryLockPointer();
    }
  }

  private finishInvestigation(survived: boolean): void {
    if (!this.ghost || !this.evidence) return;
    if (document.pointerLockElement) document.exitPointerLock();
    this.audio.setSpiritRadioStatic(false);
    this.player.clearKeys();
    this.mobileControls.resetTransient();

    const diff = DIFFICULTIES[this.contract.difficultyId];
    const correctGhost = this.journal.selectedGuess === this.ghost.profile.id;
    const objRM = this.contract.optionalObjectives
      .filter((o) => o.completed)
      .reduce((acc, o) => acc + o.rewardRM, 0);
    const objXP = this.contract.optionalObjectives
      .filter((o) => o.completed)
      .reduce((acc, o) => acc + o.rewardXP, 0);

    let rewardRM = 0;
    let rewardXP = 0;
    if (survived) {
      rewardRM = (correctGhost ? this.contract.baseRewardRM : 45) * diff.rewardMultiplier + objRM;
      rewardXP = (correctGhost ? this.contract.baseRewardXP : 30) * diff.rewardMultiplier + objXP;
    } else {
      rewardRM = Math.round(objRM * 0.5);
      rewardXP = Math.round(objXP * 0.5) + 25;
    }

    const result: InvestigationResult = {
      survived,
      correctGhost,
      contract: this.contract,
      actualGhost: this.ghost.profile,
      actualPersonality: this.ghost.personality,
      selectedGuess: this.journal.selectedGuess,
      activeEvidences: [...this.evidence.plan.reliableEvidences],
      durationSec: this.missionElapsedSec,
      eventsWitnessed: this.eventDirector.eventsWitnessed,
      huntsSurvived: this.huntsSurvived,
      rewardRM,
      rewardXP,
      penaltiesNoteEn: survived
        ? correctGhost
          ? 'Full contract payout authorized by Sabah Paranormal Archive.'
          : 'Incorrect entity filing: base fee reduced. Optional objectives retained.'
        : 'Field investigator lost. Insurance deducted; partial objective credit logged.',
      penaltiesNoteMs: survived
        ? correctGhost
          ? 'Bayaran penuh diluluskan oleh Arkib Paranormal Sabah.'
          : 'Pengenalan entiti tidak tepat: bayaran asas dikurangkan.'
        : 'Penyiasat terkorban. Pampasan insurans dipotong; sebahagian kredit direkodkan.',
    };

    this.lastResult = result;
    this.progression = recordCaseResult(this.progression, {
      caseNumber: this.contract.caseNumber,
      ghostId: this.ghost.profile.id,
      difficultyId: this.contract.difficultyId,
      correct: correctGhost,
      survived,
      rewardRM,
      rewardXP,
    });

    this.setScreen('results');
  }

  private markObjectiveComplete(id: ContractDef['optionalObjectives'][number]['id']): void {
    const obj = this.contract.optionalObjectives.find((o) => o.id === id);
    if (obj && !obj.completed) obj.completed = true;
  }

  private setScreen(next: AppScreen): void {
    if (next === 'settings' && this.screen !== 'settings') {
      this.settingsReturnScreen = this.screen === 'paused' ? 'paused' : 'menu';
    }
    if (next === 'journal' && this.screen !== 'journal') {
      this.journalReturnScreen =
        this.screen === 'playing' || this.screen === 'paused' ? 'playing' : 'menu';
    }

    this.previousScreen = this.screen;
    this.screen = next;
    if (this.overlayEl) {
      this.overlayEl.remove();
      this.overlayEl = null;
    }

    if (next !== 'playing') {
      this.audio.setSpiritRadioStatic(false);
      this.mobileControls.resetTransient();
    }

    const lang = this.settings.language;

    switch (next) {
      case 'menu':
        this.overlayEl = renderMainMenu({
          lang,
          progression: this.progression,
          onPlay: () => {
            this.audio.unlock();
            this.contract = generateContract(this.contract.difficultyId, Date.now());
            this.setScreen('contracts');
          },
          onMultiplayer: () => this.setScreen('multiplayer'),
          onEquipment: () => this.setScreen('equipment'),
          onJournal: () => this.setScreen('journal'),
          onSettings: () => this.setScreen('settings'),
          onQuit: () => this.setScreen('quit'),
          onLanguage: (l) => {
            this.settings = { ...this.settings, language: l };
            saveSettings(this.settings);
            this.setScreen('menu');
          },
        });
        break;

      case 'contracts':
        this.overlayEl = renderContractPanel({
          lang,
          contract: this.contract,
          onSelectDifficulty: (diffId: DifficultyId) => {
            this.contract = generateContract(diffId, this.contract.seed);
            this.setScreen('contracts');
          },
          onDeploy: () => this.startInvestigation(),
          onBack: () => this.setScreen('menu'),
        });
        break;

      case 'equipment':
        this.overlayEl = renderEquipmentPanel({
          lang,
          onBack: () => this.setScreen('menu'),
        });
        break;

      case 'settings':
        this.overlayEl = renderSettingsPanel({
          settings: this.settings,
          voiceCtx: {
            permission: this.voice.micPermission,
            error: this.voice.micError,
            devices: this.voice.micDevices,
            micTestActive: this.voice.micTestActive,
            inputLevel: this.voice.currentInputLevel,
            peers: (this.mpClient.lobbyState?.players ?? [])
              .filter((p) => p.playerId !== this.mpClient.playerId)
              .map((p) => ({
                playerId: p.playerId,
                displayName: p.displayName,
                muted: this.voice.isPeerMuted(p.playerId),
              })),
            onRequestMic: () => {
              void this.voice.enableMicrophone().then(() => {
                if (this.screen === 'settings') this.setScreen('settings');
              });
            },
            onToggleMicTest: () => {
              this.voice.setMicTest(!this.voice.micTestActive);
              if (this.screen === 'settings') this.setScreen('settings');
            },
            onTogglePeerMute: (pid) => {
              this.voice.togglePeerMute(pid);
              if (this.screen === 'settings') this.setScreen('settings');
            },
          },
          onChange: (updated) => {
            this.settings = updated;
            saveSettings(updated);
            this.applyRendererSettings();
            this.voice.applySettings(updated);
            this.setScreen('settings');
          },
          onBack: () => {
            this.voice.setMicTest(false);
            this.setScreen(this.settingsReturnScreen);
          },
        });
        break;

      case 'multiplayer':
        if (this.mpClient.status === 'disconnected') {
          this.mpClient.connect();
        }
        if (this.mpClient.lobbyState) {
          this.avatars.syncLobbyPlayers(this.mpClient.lobbyState.players);
        } else {
          this.avatars.clearAll();
        }
        this.overlayEl = renderMultiplayerLobbyPanel({
          lang,
          status: this.mpClient.status,
          statusDetail: this.mpClient.statusDetail,
          serverUrl: this.mpClient.serverUrl,
          displayName: this.mpClient.lastDisplayName,
          selectedAvatar: this.mpClient.lastAvatarId,
          selectedDifficulty: this.mpDifficulty,
          isPublic: this.mpIsPublic,
          roomCodeInput: this.mpRoomCodeInput,
          errorMessage: this.mpError,
          copiedToast: this.mpCopiedToast,
          playerId: this.mpClient.playerId,
          lobby: this.mpClient.lobbyState,
          publicRooms: this.mpClient.publicRooms,
          onConnectServer: (url) => {
            this.mpError = null;
            this.mpClient.connect(url);
            this.setScreen('multiplayer');
          },
          onChangeName: (name) => {
            this.mpClient.lastDisplayName = name;
          },
          onSelectAvatar: (avatar) => {
            this.mpClient.lastAvatarId = avatar;
            if (this.mpClient.lobbyState) {
              void this.mpClient.updatePlayerChoice({ avatarId: avatar }).then((res) => {
                if (!res.ok && res.error) {
                  this.mpError = res.error;
                  this.setScreen('multiplayer');
                }
              });
            } else {
              this.setScreen('multiplayer');
            }
          },
          onSelectDifficulty: (diff) => {
            this.mpDifficulty = diff;
            if (this.mpClient.lobbyState) {
              void this.mpClient.updateLobbySettings({ difficultyId: diff });
            } else {
              this.setScreen('multiplayer');
            }
          },
          onTogglePublic: (isPub) => {
            this.mpIsPublic = isPub;
            if (this.mpClient.lobbyState) {
              void this.mpClient.updateLobbySettings({ isPublic: isPub });
            } else {
              this.setScreen('multiplayer');
            }
          },
          onChangeRoomCodeInput: (code) => {
            this.mpRoomCodeInput = code;
          },
          onCreateRoom: () => {
            this.mpError = null;
            const platform = shouldShowMobileControls(this.settings) ? 'mobile' : 'desktop';
            void this.mpClient
              .createRoom({
                displayName: this.mpClient.lastDisplayName,
                avatarId: this.mpClient.lastAvatarId,
                isPublic: this.mpIsPublic,
                difficultyId: this.mpDifficulty,
                platform,
              })
              .then((res) => {
                if (!res.ok) this.mpError = res.error ?? 'Failed to create room.';
                this.setScreen('multiplayer');
              });
          },
          onJoinRoom: (code) => {
            this.mpError = null;
            const platform = shouldShowMobileControls(this.settings) ? 'mobile' : 'desktop';
            void this.mpClient
              .joinRoom({
                roomCode: code,
                displayName: this.mpClient.lastDisplayName,
                avatarId: this.mpClient.lastAvatarId,
                platform,
              })
              .then((res) => {
                if (!res.ok) {
                  this.mpError = res.error ?? 'Could not join room.';
                  this.setScreen('multiplayer');
                } else if (res.data?.reconnected && res.data.snapshot) {
                  this.startMultiplayerMission(this.contract, res.data.snapshot);
                } else {
                  this.setScreen('multiplayer');
                }
              });
          },
          onRefreshPublic: () => this.mpClient.refreshPublicRooms(),
          onCopyCode: (code) => {
            void navigator.clipboard?.writeText(code).catch(() => {});
            this.mpCopiedToast = true;
            this.setScreen('multiplayer');
            window.setTimeout(() => {
              this.mpCopiedToast = false;
              if (this.screen === 'multiplayer') this.setScreen('multiplayer');
            }, 1500);
          },
          onToggleReady: () => {
            const me = this.mpClient.lobbyState?.players.find((p) => p.playerId === this.mpClient.playerId);
            void this.mpClient.updatePlayerChoice({ ready: !me?.ready });
          },
          onToggleLoadout: (eq) => {
            const me = this.mpClient.lobbyState?.players.find((p) => p.playerId === this.mpClient.playerId);
            if (!me) return;
            const next = me.loadout.includes(eq)
              ? me.loadout.filter((x) => x !== eq)
              : [...me.loadout, eq];
            if (next.length === 0) return;
            void this.mpClient.updatePlayerChoice({ loadout: next });
          },
          onStartMission: () => {
            this.mpError = null;
            void this.mpClient.startMission().then((res) => {
              if (!res.ok) {
                this.mpError = res.error ?? 'Unable to deploy.';
                this.setScreen('multiplayer');
              }
            });
          },
          onLeaveRoom: () => {
            this.mpError = null;
            this.avatars.clearAll();
            this.voice.shutdown();
            void this.mpClient.leaveRoom().then(() => this.setScreen('multiplayer'));
          },
          onBack: () => {
            this.avatars.clearAll();
            this.voice.shutdown();
            void this.mpClient.leaveRoom().then(() => this.setScreen('menu'));
          },
        });
        break;

      case 'quit':
        this.overlayEl = renderSimpleInfoPanel({
          eyebrow: 'PENUNGGU',
          title: t('menu_quit', lang),
          body: t('quit_note', lang),
          backLabel: t('back', lang),
          onBack: () => this.setScreen('menu'),
        });
        break;

      case 'journal': {
        const inActiveRun = this.journalReturnScreen === 'playing';
        if (document.pointerLockElement) document.exitPointerLock();
        this.player.clearKeys();
        this.overlayEl = renderJournalPanel({
          lang,
          journal: this.journal,
          inGame: inActiveRun,
          difficultyId: this.contract.difficultyId,
          unlockedDossiers: this.progression.unlockedDossiers,
          onToggleEvidence: (ev: EvidenceId) => {
            const cur = this.journal.evidenceStatus[ev];
            const nextSt = cur === 'unknown' ? 'confirmed' : cur === 'confirmed' ? 'ruled_out' : 'unknown';
            this.journal.evidenceStatus[ev] = nextSt;
            if (this.multiplayerMode && inActiveRun) {
              this.mpClient.sendJournalUpdate({ evidence: { id: ev, status: nextSt } });
            }
            this.setScreen('journal');
          },
          onToggleClue: (cl: BehaviorClueId) => {
            const nextVal = !this.journal.observedClues[cl];
            this.journal.observedClues[cl] = nextVal;
            if (this.multiplayerMode && inActiveRun) {
              this.mpClient.sendJournalUpdate({ clue: { id: cl, value: nextVal } });
            }
            this.setScreen('journal');
          },
          onSelectGuess: (id: GhostSpeciesId | null) => {
            this.journal.selectedGuess = id;
            if (this.multiplayerMode && inActiveRun) {
              this.mpClient.sendJournalUpdate({ guess: id });
            }
            this.setScreen('journal');
          },
          onClose: () => {
            this.setScreen(this.journalReturnScreen);
            if (inActiveRun && !shouldShowMobileControls(this.settings)) this.tryLockPointer();
          },
          onSubmitExtract: () => {
            if (this.multiplayerMode) {
              void this.mpClient.requestExtract().then((res) => {
                if (!res.ok && res.error) {
                  this.subtitleText = res.error;
                  this.subtitleTimer = 3.2;
                  this.setScreen('playing');
                }
              });
              return;
            }
            this.finishInvestigation(true);
          },
        });
        break;
      }

      case 'paused':
        if (document.pointerLockElement) document.exitPointerLock();
        this.player.clearKeys();
        this.overlayEl = renderPausePanel({
          lang,
          onResume: () => {
            this.setScreen('playing');
            if (!shouldShowMobileControls(this.settings)) this.tryLockPointer();
          },
          onJournal: () => this.setScreen('journal'),
          onSettings: () => this.setScreen('settings'),
          onQuitToMenu: () => {
            if (this.multiplayerMode) {
              this.multiplayerMode = false;
              this.mpSpectating = false;
              this.mpSpectateTargetId = null;
              this.netGhostMesh.visible = false;
              this.hallucinationMesh.visible = false;
              this.avatars.clearAll();
              this.clearNetDroppedTools();
              this.clearMpOverlays();
              this.voice.shutdown();
              void this.mpClient.leaveRoom();
            }
            this.ghost?.setMenuSilhouetteMode(true, { x: -5.4, y: DECK_Y, z: 5.75 }, false);
            this.setScreen('menu');
          },
        });
        break;

      case 'results':
        if (this.multiplayerMode && this.mpLastResult) {
          this.overlayEl = renderMultiplayerResultsPanel({
            lang,
            result: this.mpLastResult,
            localPlayerId: this.mpClient.playerId,
            isHost: this.mpClient.lobbyState?.hostPlayerId === this.mpClient.playerId,
            onReturnLobby: () => {
              void this.mpClient.returnToLobby();
            },
            onMenu: () => {
              this.multiplayerMode = false;
              this.mpLastResult = null;
              this.avatars.clearAll();
              this.clearMpOverlays();
              void this.mpClient.leaveRoom();
              this.ghost?.setMenuSilhouetteMode(true, { x: -5.4, y: DECK_Y, z: 5.75 }, false);
              this.setScreen('menu');
            },
          });
        } else if (this.lastResult) {
          this.overlayEl = renderResultsPanel({
            lang,
            result: this.lastResult,
            onPlayAgain: () => {
              this.contract = generateContract(this.contract.difficultyId, Date.now());
              this.setScreen('contracts');
            },
            onMenu: () => {
              this.ghost?.setMenuSilhouetteMode(true, { x: -5.4, y: DECK_Y, z: 5.75 }, false);
              this.setScreen('menu');
            },
          });
        }
        break;

      case 'playing':
      default:
        break;
    }

    if (this.overlayEl) {
      this.uiLayer.appendChild(this.overlayEl);
    }
    void this.previousScreen;
  }

  private showSubtitleKey(key: StringKey, durationSec: number): void {
    if (!this.settings.subtitles) return;
    this.subtitleText = t(key, this.settings.language);
    this.subtitleTimer = durationSec;
  }

  private triggerLightningFlash(): void {
    this.flashOverlay.style.opacity = '0.24';
    this.map.moonLight.intensity = 4.2;
    window.setTimeout(() => {
      this.flashOverlay.style.opacity = '0.0';
      this.map.moonLight.intensity = 1.85;
    }, 110);
  }

  private tryLockPointer(): void {
    if (this.canvas.requestPointerLock && !shouldShowMobileControls(this.settings)) {
      try {
        this.canvas.requestPointerLock();
      } catch {
        // Sandboxed/mobile browsers ignore pointer lock cleanly
      }
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => this.applyRendererSettings());

    // Mobile & Desktop audio unlock on first user interaction
    const unlockMenuAudio = () => {
      this.audio.unlock();
      if (
        this.screen === 'menu' ||
        this.screen === 'contracts' ||
        this.screen === 'equipment' ||
        this.screen === 'settings'
      ) {
        this.audio.startMenuMusic();
      }
      window.removeEventListener('pointerdown', unlockMenuAudio);
    };
    window.addEventListener('pointerdown', unlockMenuAudio);

    // Pause gracefully & immediately mute outgoing voice on focus loss / tab hide / unload
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.voice?.setFocusMuted(true);
        if (this.screen === 'playing') this.setScreen('paused');
      } else {
        this.voice?.setFocusMuted(false);
      }
    });
    window.addEventListener('blur', () => {
      this.voice?.setFocusMuted(true);
      if (this.screen === 'playing' && shouldShowMobileControls(this.settings)) {
        this.setScreen('paused');
      }
    });
    window.addEventListener('focus', () => {
      if (!document.hidden) {
        this.voice?.setFocusMuted(false);
      }
    });
    window.addEventListener('beforeunload', () => {
      this.voice?.shutdown();
    });

    // Prevent pinch zoom & Safari gesture zoom during gameplay
    document.addEventListener('gesturestart', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.screen !== 'playing' || shouldShowMobileControls(this.settings)) return;
      this.audio.unlock();
      if (!this.pointerLocked) {
        this.tryLockPointer();
      }
      if (e.button === 0 && this.pointerLocked) {
        this.handleUseTool();
      } else if (e.button === 0) {
        this.isDraggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
    });

    window.addEventListener('mouseup', () => {
      this.isDraggingLook = false;
    });

    window.addEventListener('mousemove', (e) => {
      if (this.screen !== 'playing' || shouldShowMobileControls(this.settings)) return;
      if (this.pointerLocked) {
        this.player.applyLookDelta(e.movementX, e.movementY);
        this.equipment.addLookSway(e.movementX, e.movementY);
      } else if (this.isDraggingLook) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.player.applyLookDelta(dx * 1.4, dy * 1.4);
        this.equipment.addLookSway(dx, dy);
      }
    });

    window.addEventListener('keydown', (e) => {
      if (this.screen === 'playing') {
        this.player.setKey(e.code, true);
        if (e.code === 'KeyF') {
          this.equipment.toggleFlashlight();
          this.audio.playSwitchClick();
        } else if (e.code === 'Digit1') {
          this.equipment.selectSlot(0);
          this.audio.playSwitchClick();
        } else if (e.code === 'Digit2') {
          this.equipment.selectSlot(1);
          this.audio.playSwitchClick();
        } else if (e.code === 'Digit3') {
          this.equipment.selectSlot(2);
          this.audio.playSwitchClick();
        } else if (e.code === 'KeyG') {
          if (this.multiplayerMode) {
            this.handleMultiplayerDropTool();
          } else {
            const dropped = this.equipment.dropActiveTool(
              this.player.pos,
              this.player.getForwardVector(),
              this.physics,
            );
            if (dropped) {
              this.collectInteractables();
              this.audio.playSwitchClick();
            }
          }
        } else if (e.code === 'KeyQ' && this.multiplayerMode && this.mpSpectating) {
          this.cycleSpectateTarget();
        } else if (e.code === 'KeyV' && this.multiplayerMode && !e.repeat) {
          this.voice.setPttProximity(true);
        } else if (e.code === 'KeyB' && this.multiplayerMode && !e.repeat) {
          this.voice.setPttRadio(true);
        } else if (e.code === 'KeyE') {
          this.performInteract();
        } else if (e.code === 'KeyJ') {
          this.setScreen('journal');
        } else if (e.code === 'Escape') {
          this.setScreen('paused');
        }
      } else if (this.screen === 'journal' && (e.code === 'KeyJ' || e.code === 'Escape')) {
        this.setScreen(this.journalReturnScreen);
        if (this.journalReturnScreen === 'playing' && !shouldShowMobileControls(this.settings)) {
          this.tryLockPointer();
        }
      } else if (this.screen === 'paused' && e.code === 'Escape') {
        this.setScreen('playing');
        if (!shouldShowMobileControls(this.settings)) this.tryLockPointer();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.player.setKey(e.code, false);
      if (e.code === 'KeyV') this.voice?.setPttProximity(false);
      if (e.code === 'KeyB') this.voice?.setPttRadio(false);
    });
  }

  private handleUseTool(): void {
    if (this.multiplayerMode && this.mpSpectating) return;
    const res = this.equipment.useActiveTool();
    if (res === 'radio_toggled') {
      this.audio.playSwitchClick();
      if (this.equipment.radioOn) {
        this.showSubtitleKey('call_prompt_5', 2.2);
        if (this.multiplayerMode) {
          this.mpClient.sendRadioCall();
          return;
        }
        if (this.ghost && this.evidence) {
          this.ghost.notifyPlayerRadioCall(this.player.pos);
          const dist = Math.hypot(
            this.ghost.pos.x - this.player.pos.x,
            this.ghost.pos.z - this.player.pos.z,
          );
          const inGhostRoom = this.player.currentRoom === this.ghost.homeRoom;
          const curLight = this.map.roomLights.get(this.player.currentRoom);
          const roomLightOff = !(curLight && curLight.isOn && this.powerOn);
          if (this.evidence.tryTriggerRadioResponse(this.clockSec, dist, inGhostRoom, roomLightOff)) {
            this.audio.playRadioResponseBurst(this.ghost.pos);
            this.markObjectiveComplete('confirm_radio_response');
            this.showSubtitleKey('call_prompt_4', 2.8);
          }
        }
      }
    }
  }

  private computeWallPullback(): number {
    this.raycaster.setFromCamera(this.centerNdc, this.camera);
    this.raycaster.far = 0.52;
    const hits = this.raycaster.intersectObjects(this.interactables, true);
    if (hits.length > 0 && hits[0].distance < 0.48) {
      return Math.min(0.11, (0.48 - hits[0].distance) * 0.42);
    }
    return 0;
  }

  private updateInteractionRaycast(): void {
    if (this.screen !== 'playing' || this.player.hidingSpot || (this.multiplayerMode && this.mpSpectating)) {
      this.currentPrompt = null;
      return;
    }
    this.raycaster.setFromCamera(this.centerNdc, this.camera);
    this.raycaster.far = 3.2;
    const hits = this.raycaster.intersectObjects(this.interactables, true);
    if (hits.length === 0) {
      this.currentPrompt = null;
      return;
    }
    let obj: THREE.Object3D | null = hits[0].object;
    while (obj && !obj.userData.interact) obj = obj.parent;
    if (!obj) {
      this.currentPrompt = null;
      return;
    }
    const meta = obj.userData.interact as { kind: InteractionTarget['kind']; id: string };
    const dist = hits[0].distance;

    if (meta.kind === 'door') {
      const d = this.map.doors.get(meta.id);
      if (!d) return;
      const isHunt = this.multiplayerMode
        ? this.mpSnapshot?.ghost.state === 'hunting'
        : this.ghost?.state === 'hunting';
      const huntLocked = d.def.isExterior && isHunt;
      this.currentPrompt = {
        id: meta.id,
        kind: 'door',
        distance: dist,
        promptEn: huntLocked ? '[E] Locked during hunt' : d.isOpen ? '[E] Close door' : '[E] Open door',
        promptMs: huntLocked ? '[E] Berkunci semasa buruan' : d.isOpen ? '[E] Tutup pintu' : '[E] Buka pintu',
      };
    } else if (meta.kind === 'light_switch') {
      const rt = this.map.roomLights.get(meta.id as InteractionTarget['roomId'] & string);
      if (!rt) return;
      this.currentPrompt = {
        id: meta.id,
        kind: 'light_switch',
        distance: dist,
        promptEn: rt.isOn ? '[E] Switch light off' : '[E] Switch light on',
        promptMs: rt.isOn ? '[E] Padamkan lampu' : '[E] Hidupkan lampu',
      };
    } else if (meta.kind === 'fusebox') {
      this.currentPrompt = {
        id: meta.id,
        kind: 'fusebox',
        distance: dist,
        promptEn: this.powerOn ? '[E] Breaker Online' : '[E] Restore Breaker',
        promptMs: this.powerOn ? '[E] Kotak Fius Aktif' : '[E] Pulihkan Kotak Fius',
      };
    } else if (meta.kind === 'hiding_spot') {
      const spot = HIDING_SPOTS.find((s) => s.id === meta.id);
      if (!spot) return;
      const available = this.activeHidingIds.has(spot.id);
      this.currentPrompt = {
        id: spot.id,
        kind: 'hiding_spot',
        distance: dist,
        promptEn: available ? `[E] Hide in ${spot.labelEn}` : `${spot.labelEn} (Blocked)`,
        promptMs: available ? `[E] Sembunyi dalam ${spot.labelMs}` : `${spot.labelMs} (Terhalang)`,
      };
    } else if (meta.kind === 'dropped_tool') {
      this.currentPrompt = {
        id: meta.id,
        kind: 'dropped_tool',
        equipmentId: meta.id as EquipmentId,
        distance: dist,
        promptEn: '[E] Pick up equipment',
        promptMs: '[E] Ambil peralatan',
      };
    } else if (meta.kind === 'van_terminal') {
      this.currentPrompt = {
        id: meta.id,
        kind: 'van_terminal',
        distance: dist,
        promptEn: '[E] Open Journal & Submit Report',
        promptMs: '[E] Buka Jurnal & Hantar Laporan',
      };
    } else if (meta.kind === 'family_photo') {
      this.currentPrompt = {
        id: meta.id,
        kind: 'family_photo',
        distance: dist,
        promptEn: '[E] Inspect old family photo',
        promptMs: '[E] Periksa gambar keluarga lama',
      };
    } else if (meta.kind === 'prop') {
      this.currentPrompt = {
        id: meta.id,
        kind: 'prop',
        distance: dist,
        promptEn: '[E] Nudge object',
        promptMs: '[E] Gerakkan objek',
      };
    }
  }

  private performInteract(): void {
    if (this.multiplayerMode && this.mpSpectating) return;
    if (this.player.hidingSpot) {
      const piv = this.map.hidingDoorPivots.get(this.player.hidingSpot.id);
      if (piv) piv.rotation.y = 0;
      this.player.exitHiding();
      this.audio.playDoorCreak(this.player.pos, false);
      return;
    }

    const p = this.currentPrompt;
    if (!p) return;
    this.mpInteractPulseTimer = 0.5;

    if (p.kind === 'door') {
      const d = this.map.doors.get(p.id);
      if (!d) return;
      const isHunt = this.multiplayerMode
        ? this.mpSnapshot?.ghost.state === 'hunting'
        : this.ghost?.state === 'hunting';
      if (d.def.isExterior && isHunt) {
        this.audio.playSwitchClick(d.def.hingePos);
        this.showSubtitleKey('hunt_warning', 2.2);
        return;
      }
      if (this.multiplayerMode) {
        this.mpClient.sendInteract({ kind: 'door', id: p.id });
        if (d.hasTrace) this.showSubtitleKey('call_prompt_2', 2.4);
        return;
      }
      d.isOpen = !d.isOpen;
      d.targetAngle = d.isOpen ? d.def.openAngle : d.def.closedAngle;
      this.audio.playDoorCreak(d.def.hingePos, false);
      if (d.hasTrace) this.showSubtitleKey('call_prompt_2', 2.4);
    } else if (p.kind === 'light_switch') {
      const rt = this.map.roomLights.get(p.id as Parameters<typeof this.map.roomLights.get>[0]);
      if (!rt) return;
      if (this.multiplayerMode) {
        this.mpClient.sendInteract({ kind: 'light_switch', id: p.id });
        this.audio.playSwitchClick(rt.switchMesh.position);
        return;
      }
      rt.isOn = !rt.isOn;
      this.map.setFusePower(this.powerOn);
      this.audio.playSwitchClick(rt.switchMesh.position);
      this.ghost?.notifyLightToggled(rt.roomId);
    } else if (p.kind === 'fusebox') {
      if (!this.powerOn) {
        if (this.multiplayerMode) {
          this.mpClient.sendInteract({ kind: 'fusebox', id: 'fusebox_main' });
          this.audio.playSwitchClick(this.map.fuseboxMesh.position);
          this.showSubtitleKey('fuse_restored', 2.5);
          return;
        }
        this.powerOn = true;
        this.map.setFusePower(true);
        this.audio.playSwitchClick(this.map.fuseboxMesh.position);
        this.showSubtitleKey('fuse_restored', 2.5);
      }
    } else if (p.kind === 'hiding_spot') {
      const spot = HIDING_SPOTS.find((s) => s.id === p.id);
      if (spot && this.activeHidingIds.has(spot.id)) {
        this.player.enterHiding(spot);
        const piv = this.map.hidingDoorPivots.get(spot.id);
        if (piv) piv.rotation.y = -0.18;
        this.audio.playDoorCreak(spot.pos, false);
      }
    } else if (p.kind === 'dropped_tool' && p.equipmentId) {
      if (this.multiplayerMode) {
        this.mpClient.sendInteract({ kind: 'pickup_tool', id: p.id });
        this.audio.playSwitchClick();
        return;
      }
      this.equipment.pickupTool(p.equipmentId, this.physics);
      this.collectInteractables();
      this.audio.playSwitchClick();
    } else if (p.kind === 'van_terminal') {
      this.setScreen('journal');
    } else if (p.kind === 'family_photo') {
      this.showSubtitleKey('call_prompt_2', 2.6);
    } else if (p.kind === 'prop') {
      if (this.multiplayerMode) {
        this.mpClient.sendInteract({ kind: 'prop', id: p.id });
        return;
      }
      const item = this.map.movableProps.find((m) => m.id === p.id);
      if (item) {
        item.mesh.rotation.y += 0.65;
        this.audio.playParanormalKnock(item.mesh.position, 1);
      }
    }
  }

  private stepSimulation(dt: number): void {
    this.clockSec += dt;

    const isMenuBackdrop =
      this.screen === 'menu' ||
      this.screen === 'contracts' ||
      this.screen === 'equipment' ||
      this.screen === 'settings' ||
      this.screen === 'multiplayer' ||
      this.screen === 'quit';

    if (this.closeupActive) {
      this.equipment.setHidden(true);
      this.fearOverlay.style.opacity = '0';
      return;
    }

    if (this.qaShowcaseMode.active) {
      this.equipment.setHidden(true);
      this.camera.position.copy(this.qaShowcaseMode.cameraPos);
      this.camera.lookAt(this.qaShowcaseMode.lookAt);
      this.avatars.update(dt);
      this.map.update(this.clockSec, dt, true, false, this.qaShowcaseMode.lookAt);
      return;
    }

    if (isMenuBackdrop) {
      this.equipment.setHidden(true);
      if (this.screen === 'multiplayer' && this.mpClient.lobbyState) {
        // Frame the 3D Investigation Van staging clearing with physical investigator avatars!
        const cx = 1.65 + Math.sin(this.clockSec * 0.25) * 0.35;
        this.camera.position.set(cx, 1.72, 21.85);
        this.camera.lookAt(-0.15, 1.25, 26.2);
        this.avatars.update(dt);
        this.map.update(this.clockSec, dt, true, false, { x: 0, y: 1.4, z: 26.0 });
        return;
      }
      const cx = 4.8 + Math.sin(this.clockSec * 0.14) * 1.6;
      const cz = 20.4 + Math.cos(this.clockSec * 0.1) * 0.7;
      this.camera.position.set(cx, 2.38 + Math.sin(this.clockSec * 0.18) * 0.12, cz);
      this.camera.lookAt(-0.8, 3.15, 1.8);

      this.menuSilhouetteTimer -= dt;
      if (this.menuSilhouetteTimer <= 0 && this.ghost) {
        this.menuSilhouetteTimer = 14 + Math.random() * 12;
        this.menuSilhouetteHideTimer = 2.6;
        this.ghost.setMenuSilhouetteMode(true, { x: -5.4, y: DECK_Y, z: 5.75 }, true);
      }
      if (this.menuSilhouetteHideTimer > 0 && this.ghost) {
        this.menuSilhouetteHideTimer -= dt;
        if (this.menuSilhouetteHideTimer <= 0) {
          this.ghost.setMenuSilhouetteMode(true, undefined, false);
        }
      }
      this.ghost?.update(dt, this.clockSec, {
        playerPos: this.camera.position,
        playerRoom: 'exterior_front',
        playerSanity: 100,
        playerNoise: 0,
        playerHiding: false,
        flashlightOn: false,
        prepRemainingSec: 999,
        powerOn: true,
        map: this.map,
        physics: this.physics,
        audio: this.audio,
        evidence: this.evidence!,
      });
      this.map.update(this.clockSec, dt, true, false, { x: 0, y: DECK_Y, z: 3.0 });
      this.eventDirector.update(dt, {
        inHouse: false,
        ghost: this.ghost!,
        map: this.map,
        audio: this.audio,
        evidence: this.evidence!,
        playerPos: this.camera.position,
        isMenu: true,
      });
    } else if (this.screen === 'playing' && this.multiplayerMode) {
      this.stepMultiplayerSimulation(dt);
    } else if (this.screen === 'playing' && this.ghost && this.evidence) {
      this.missionElapsedSec += dt;
      if (this.prepRemainingSec > 0) {
        this.prepRemainingSec = Math.max(0, this.prepRemainingSec - dt);
      }

      const roomLight = this.map.roomLights.get(this.player.currentRoom);
      const roomLightOff = !(roomLight && roomLight.isOn && this.powerOn);
      const inDarkRoom = roomLightOff && !this.equipment.flashlightOn;
      const roomDef = ROOM_BY_ID[this.player.currentRoom];
      const isGhostRoom = this.player.currentRoom === this.ghost.homeRoom;
      const ambientTempC = this.evidence.computeRoomTempC(
        roomDef.baseTempC,
        isGhostRoom,
        this.clockSec,
      );
      const isHunting = this.ghost.state === 'hunting';

      for (const d of this.map.doors.values()) {
        this.physics.updateDoorTransform(d.def.id, d.currentAngle);
      }

      this.player.update(dt, this.camera, this.physics, this.audio, {
        controlsLocked: true,
        inDarkRoom,
        sanityDrainMult: DIFFICULTIES[this.contract.difficultyId].sanityDrainMult,
        isHunting,
        ambientTempC,
      });

      this.physics.step(dt);
      const ghostInHomeRoom = this.ghost.getRoomId() === this.ghost.homeRoom;
      this.evidence.update(
        dt,
        this.clockSec,
        ambientTempC,
        ghostInHomeRoom,
        this.equipment.activeSlot === 'thermometer',
      );
      this.lastTempC = this.evidence.displayedTempC;
      this.ghost.update(dt, this.clockSec, {
        playerPos: this.player.pos,
        playerRoom: this.player.currentRoom,
        playerSanity: this.player.sanity,
        playerNoise: this.player.noiseLevel,
        playerHiding: Boolean(this.player.hidingSpot),
        flashlightOn: this.equipment.flashlightOn,
        prepRemainingSec: this.prepRemainingSec,
        powerOn: this.powerOn,
        map: this.map,
        physics: this.physics,
        audio: this.audio,
        evidence: this.evidence,
      });

      const ghostDist = Math.hypot(
        this.ghost.pos.x - this.player.pos.x,
        this.ghost.pos.z - this.player.pos.z,
      );
      let hasSpikeLos = true;
      if (this.evidence.emfSpikeTimer > 0) {
        const spikeDist = Math.hypot(
          this.player.pos.x - this.evidence.emfSpikePos.x,
          this.player.pos.z - this.evidence.emfSpikePos.z,
        );
        if (spikeDist < 3.8) {
          hasSpikeLos = this.physics.hasLineOfSight(
            this.player.getEyePosition(),
            this.evidence.emfSpikePos,
          );
        }
      }
      const emfLevel = this.evidence.computeEmfAt(
        this.player.pos,
        ghostDist,
        isHunting,
        hasSpikeLos,
      );
      this.lastEmfLevel = emfLevel;
      if (emfLevel >= 4 && this.equipment.activeSlot === 'emf_reader') {
        this.markObjectiveComplete('trigger_emf_spike');
      }

      this.equipment.stepLogic(
        dt,
        { emfLevel, playEmfBeep: (lvl) => this.audio.playEmfBeep(lvl) },
        false,
      );

      if (
        this.equipment.radioOn &&
        this.equipment.activeSlot === 'spirit_radio' &&
        roomLightOff &&
        (isGhostRoom || ghostDist < 5.0)
      ) {
        if (this.evidence.tryTriggerRadioResponse(this.clockSec, ghostDist, isGhostRoom, roomLightOff)) {
          this.audio.playRadioResponseBurst(this.ghost.pos);
          this.markObjectiveComplete('confirm_radio_response');
          this.showSubtitleKey('call_prompt_1', 2.4);
        }
      }
      this.audio.setSpiritRadioStatic(
        this.equipment.radioOn && this.equipment.activeSlot === 'spirit_radio',
        this.equipment.radioSweepRatio,
      );

      if (this.eventDirector.eventsWitnessed > 0) {
        this.markObjectiveComplete('witness_event');
      }

      this.eventDirector.update(dt, {
        inHouse: roomDef.isInterior,
        ghost: this.ghost,
        map: this.map,
        audio: this.audio,
        evidence: this.evidence,
        playerPos: this.player.pos,
        isMenu: false,
      });

      this.map.update(this.clockSec, dt, this.powerOn, isHunting, this.player.pos);
      this.audio.updateDynamicLoops(dt, this.player.fear, roomDef.isInterior, isHunting);

      const fearAlpha = this.settings.postProcessing
        ? Math.max(0, (this.player.fear - 35) / 65) * 0.72
        : 0;
      this.fearOverlay.style.opacity = String(isHunting ? Math.max(0.5, fearAlpha) : fearAlpha);
    } else {
      this.equipment.setHidden(true);
      this.fearOverlay.style.opacity = '0';
    }

    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) this.subtitleText = null;
    }
  }

  /**
   * Visual-only updates (foliage sway, active LCD canvas upload, raycasts, van monitor)
   * executed strictly ONCE per rendered frame to prevent 5x substep stalls on slow devices.
   */
  private updateFrameVisuals(renderDt: number): void {
    this.foliage.update(this.clockSec, renderDt, 1.0);
    if (this.multiplayerMode && this.screen === 'playing') {
      this.updateMultiplayerFrameVisuals(renderDt);
      return;
    }
    if (this.closeupActive || this.screen !== 'playing' || !this.ghost || !this.evidence) {
      return;
    }

    // Throttle interaction & wall-pullback raycasts (~18 Hz) to cut CPU overhead
    this.lastRayTimer += renderDt;
    if (this.lastRayTimer >= 0.055) {
      this.lastRayTimer = 0;
      this.lastWallPullback = this.computeWallPullback();
      this.updateInteractionRaycast();
    }

    const isHunting = this.ghost.state === 'hunting';
    this.equipment.updateVisuals(
      renderDt,
      this.clockSec,
      this.physics,
      {
        emfLevel: this.lastEmfLevel,
        tempC: this.lastTempC,
        radioResponseActive: this.evidence.radioResponseActive,
        isHunting,
        isCrouching: this.player.isCrouching,
        isSprinting: this.player.isSprinting,
        isMoving: this.player.noiseLevel > 0.1,
        wallPullback: this.lastWallPullback,
      },
      false,
    );

    // Only redraw & upload 512x256 Van Monitor when player is near front driveway/van AND values changed (~2 Hz max)
    this.vanMonitorTimer += renderDt;
    if (this.vanMonitorTimer >= 0.5 && this.player.pos.z > 18.0) {
      this.vanMonitorTimer = 0;
      const hint = isHunting
        ? 'INTERFERENCE SPIKE'
        : this.ghost.isManifested
          ? 'ACTIVITY DETECTED'
          : 'MONITORING';
      const prepSec = Math.floor(Math.max(0, this.prepRemainingSec));
      const key = `${this.contract.caseNumber}|${Math.round(this.player.sanity)}|${Math.round(this.player.fear)}|${prepSec}|${this.powerOn}|${hint}`;
      if (key !== this.lastVanMonitorKey) {
        this.lastVanMonitorKey = key;
        this.map.updateVanMonitor({
          caseNumber: this.contract.caseNumber,
          sanity: this.player.sanity,
          fear: this.player.fear,
          prepRemainingSec: this.prepRemainingSec,
          powerOn: this.powerOn,
          ghostStateHint: hint,
        });
      }
    }
  }

  private loop = (nowMs: number): void => {
    if (this.qaRenderPaused) {
      this.rafId = requestAnimationFrame(this.loop);
      this.lastTickMs = nowMs;
      return;
    }

    const tickDt = Math.min(0.1, Math.max(0, (nowMs - this.lastTickMs) / 1000));
    this.lastTickMs = nowMs;

    // Fixed-timestep simulation stays identical regardless of 30 / 45 / 60 FPS cap!
    const FIXED_DT = 1 / 60;
    this.simAccum = Math.min(0.12, this.simAccum + tickDt);
    let steps = 0;
    while (this.simAccum >= FIXED_DT && steps < 5) {
      this.stepSimulation(FIXED_DT);
      this.simAccum -= FIXED_DT;
      steps++;
    }

    // Genuine requestAnimationFrame render pacing to honor fpsLimit (30 / 45 / 60)
    const minIntervalMs = 1000 / this.settings.fpsLimit;
    const elapsedSinceRender = nowMs - this.lastRenderMs;
    if (elapsedSinceRender < minIntervalMs - 1.0) {
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }
    const renderDt = Math.min(0.12, Math.max(0.001, elapsedSinceRender / 1000));
    this.lastRenderMs =
      elapsedSinceRender > minIntervalMs * 2 ? nowMs : this.lastRenderMs + minIntervalMs;

    this.updateFrameVisuals(renderDt);

    const renderStart = performance.now();
    this.renderer.render(this.scene, this.camera);
    const renderCostMs = performance.now() - renderStart;
    this.smoothRenderMs = this.smoothRenderMs * 0.8 + Math.max(renderCostMs, elapsedSinceRender) * 0.2;

    // Measure actual rendered FPS over rolling 0.6s window
    this.renderedInWindow++;
    const winMs = nowMs - this.fpsWindowStart;
    if (winMs >= 600) {
      this.perf.fps = (this.renderedInWindow * 1000) / winMs;
      this.renderedInWindow = 0;
      this.fpsWindowStart = nowMs;
    } else if (this.renderedInWindow === 1 && this.perf.fps === 0) {
      this.perf.fps = Math.min(this.settings.fpsLimit, 1000 / Math.max(1, elapsedSinceRender));
    }

    this.perf.frameMs = this.smoothRenderMs;
    this.perf.drawCalls = this.renderer.info.render.calls;
    this.perf.triangles = this.renderer.info.render.triangles;
    this.perf.geometries = this.renderer.info.memory.geometries;
    this.perf.textures = this.renderer.info.memory.textures;
    this.perf.fpsLimit = this.settings.fpsLimit;

    const mobileEnabled = shouldShowMobileControls(this.settings);
    this.hud.update({
      visible: this.screen === 'playing' && !this.closeupActive,
      lang: this.settings.language,
      roomId: this.player.currentRoom,
      prompt: this.currentPrompt,
      activeSlot: this.equipment.activeSlot,
      ownedSlots: this.equipment.ownedSlots,
      flashlightOn: this.equipment.flashlightOn,
      radioOn: this.equipment.radioOn,
      subtitleText: this.subtitleText,
      pointerLocked: this.pointerLocked,
      mobileControlsActive: mobileEnabled,
      isHiding: Boolean(this.player.hidingSpot),
      prepRemainingSec: this.prepRemainingSec,
      showFps: this.settings.showFps,
      perf: this.perf,
    });

    this.mobileControls.update({
      showControls: this.screen === 'playing' && mobileEnabled && !this.closeupActive,
      mobileEnabled,
      lang: this.settings.language,
      prompt: this.currentPrompt,
      isHiding: Boolean(this.player.hidingSpot),
      flashlightOn: this.equipment.flashlightOn,
      radioOn: this.equipment.radioOn,
      isCrouching: this.player.isCrouching,
      activeSlot: this.equipment.activeSlot,
      ownedSlots: this.equipment.ownedSlots,
    });

    this.rafId = requestAnimationFrame(this.loop);
  };

  private exposeQaHook(): void {
    (window as unknown as { __PENUNGGU__: Record<string, unknown> }).__PENUNGGU__ = {
      getState: () => ({
        screen: this.screen,
        contract: this.contract.caseNumber,
        difficulty: this.contract.difficultyId,
        playerPos: { ...this.player.pos },
        playerRoom: this.player.currentRoom,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        sanity: this.player.sanity,
        fear: this.player.fear,
        activeSlot: this.equipment.activeSlot,
        ownedSlots: [...this.equipment.ownedSlots],
        flashlightOn: this.equipment.flashlightOn,
        radioOn: this.equipment.radioOn,
        isCrouching: this.player.isCrouching,
        powerOn: this.powerOn,
        prepRemainingSec: this.prepRemainingSec,
        missionElapsedSec: this.missionElapsedSec,
        ghostSpecies: this.multiplayerMode ? null : this.ghost?.profile.id,
        ghostPersonality: this.multiplayerMode ? null : this.ghost?.personality.id,
        ghostHomeRoom: this.multiplayerMode ? null : this.ghost?.homeRoom,
        ghostState: this.multiplayerMode ? (this.mpSnapshot?.ghost.state ?? 'dormant') : this.ghost?.state,
        ghostPos: this.multiplayerMode
          ? this.mpSnapshot
            ? { ...this.mpSnapshot.ghost.pos }
            : null
          : this.ghost
            ? { ...this.ghost.pos }
            : null,
        reliableEvidences: this.multiplayerMode ? [] : (this.evidence?.plan.reliableEvidences ?? []),
        multiplayerMode: this.multiplayerMode,
        mpStatus: this.mpClient?.status ?? 'disconnected',
        mpRoomCode: this.mpClient?.currentRoomCode ?? null,
        mpPlayerId: this.mpClient?.playerId ?? null,
        mpAlive: this.player.isAlive,
        mpSpectating: this.mpSpectating,
        mpSpectateTargetId: this.mpSpectateTargetId,
        mpPlayersCount: this.mpSnapshot?.players.length ?? this.mpClient?.lobbyState?.players.length ?? 0,
        mpSnapshotsReceived: this.mpSnapshotsReceived,
        mpHallucinationsReceived: this.mpHallucinationsReceived.map((h) => ({ id: h.id, kind: h.kind })),
        mpRttMs: this.mpClient?.rttMs ?? 0,
        journal: {
          evidenceStatus: { ...this.journal.evidenceStatus },
          selectedGuess: this.journal.selectedGuess,
        },
        settings: { ...this.settings },
        batchStats: { ...this.map.batchStats },
        perf: { ...this.perf },
      }),
      qaTeleport: (x: number, y: number, z: number, yaw = 0, pitch = 0) => {
        this.player.pos = { x, y, z };
        this.player.yaw = yaw;
        this.player.pitch = pitch;
      },
      qaManifestGhost: (x: number, y: number, z: number) => {
        this.ghost?.forceManifest(12, { x, y, z });
      },
      qaStartHunt: () => {
        this.prepRemainingSec = 0;
        this.player.sanity = 20;
        this.ghost?.forceStartHunt(this.player.pos);
      },
      qaTriggerEmfSpike: (lvl = 5) => {
        if (!this.evidence) return;
        this.evidence.emfSpikePos = { ...this.player.pos };
        this.evidence.emfSpikeTimer = 20;
        this.evidence.emfSpikeLevel = lvl;
      },
      qaSetSettings: (patch: Partial<GameSettings>) => {
        this.settings = { ...this.settings, ...patch };
        saveSettings(this.settings);
        this.applyRendererSettings();
        this.renderedInWindow = 0;
        this.fpsWindowStart = performance.now();
      },
      qaSetShowFps: (show: boolean) => {
        this.settings = { ...this.settings, showFps: show };
      },
      qaSetFpsLimit: (cap: FpsLimit) => {
        this.settings = { ...this.settings, fpsLimit: cap };
        saveSettings(this.settings);
        this.perf.fpsLimit = cap;
        this.renderedInWindow = 0;
        this.fpsWindowStart = performance.now();
      },
      qaShowFlashlightCloseup: (show: boolean) => {
        this.closeupActive = show;
        if (show) {
          this.camera.position.set(0, 35, 0);
          this.camera.lookAt(0, 35, -1);
          const fwd = new THREE.Vector3();
          this.camera.getWorldDirection(fwd);
          this.equipment.showFlashlightCloseup(true, this.camera.position, fwd);
        } else {
          this.equipment.showFlashlightCloseup(false, this.camera.position, new THREE.Vector3(0, 0, -1));
        }
      },
      qaToggleDoor: (doorId: string, open: boolean) => {
        const d = this.map.doors.get(doorId);
        if (!d) return;
        d.isOpen = open;
        d.currentAngle = open ? d.def.openAngle : d.def.closedAngle;
        d.targetAngle = d.currentAngle;
        d.pivot.rotation.y = d.currentAngle;
      },
      qaStepDeterministic: (simFps: number, totalSec: number, holdForward = false) => {
        // Steps simulation using fixed-timestep accumulator at an arbitrary simulated render FPS
        const frameDt = 1 / simFps;
        const frames = Math.round(totalSec * simFps);
        let acc = 0;
        const FIXED_DT = 1 / 60;
        if (holdForward) this.player.setKey('KeyW', true);
        for (let i = 0; i < frames; i++) {
          acc = Math.min(0.12, acc + frameDt);
          let steps = 0;
          while (acc >= FIXED_DT && steps < 5) {
            this.stepSimulation(FIXED_DT);
            acc -= FIXED_DT;
            steps++;
          }
        }
        if (holdForward) this.player.setKey('KeyW', false);
        return {
          prepRemainingSec: this.prepRemainingSec,
          missionElapsedSec: this.missionElapsedSec,
          playerPos: { ...this.player.pos },
          ghostState: this.ghost?.state,
          ghostPos: this.ghost ? { ...this.ghost.pos } : null,
        };
      },
      qaSetCanvasResolution: (w: number, h: number) => {
        this.renderer.setPixelRatio(1);
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      },
      qaSetRenderPaused: (paused: boolean) => {
        this.qaRenderPaused = paused;
      },
      qaResetFpsCounter: () => {
        this.renderedInWindow = 0;
        this.fpsWindowStart = performance.now();
        this.perf.fps = 0;
      },
      qaTriggerAudioCue: (cue: 'door' | 'emf' | 'whisper' | 'radio' | 'thunder' | 'sting') => {
        this.audio.unlock();
        if (cue === 'door') this.audio.playDoorCreak(this.player.pos, false);
        else if (cue === 'emf') this.audio.playEmfBeep(5);
        else if (cue === 'whisper') this.audio.playWhisperEvent({ x: this.player.pos.x + 1.5, y: this.player.pos.y + 1.5, z: this.player.pos.z - 2 });
        else if (cue === 'radio') this.audio.playRadioResponseBurst(this.player.pos);
        else if (cue === 'thunder') this.audio.playThunder();
        else if (cue === 'sting') this.audio.playTensionSting();
      },
      qaStartAvRecording: (fps = 15) => {
        this.audio.unlock();
        this.qaChunks = [];
        if (this.qaRecordedUrl) {
          URL.revokeObjectURL(this.qaRecordedUrl);
          this.qaRecordedUrl = null;
        }
        const videoStream = this.canvas.captureStream(fps);
        const audioStream = this.audio.getCaptureStream();
        const combined = new MediaStream();
        for (const t of videoStream.getVideoTracks()) combined.addTrack(t);
        if (audioStream) {
          for (const t of audioStream.getAudioTracks()) combined.addTrack(t);
        }
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
            ? 'video/webm;codecs=vp9,opus'
            : 'video/webm';
        const rec = new MediaRecorder(combined, { mimeType: mime, videoBitsPerSecond: 1800000 });
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) this.qaChunks.push(ev.data);
        };
        this.qaRecorder = rec;
        rec.start(250);
        return {
          mime,
          videoTracks: combined.getVideoTracks().length,
          audioTracks: combined.getAudioTracks().length,
        };
      },
      qaStopAvRecording: () =>
        new Promise<{ url: string; size: number; mime: string }>((resolve) => {
          const rec = this.qaRecorder;
          if (!rec || rec.state === 'inactive') {
            resolve({ url: '', size: 0, mime: '' });
            return;
          }
          rec.onstop = () => {
            const blob = new Blob(this.qaChunks, { type: rec.mimeType || 'video/webm' });
            const url = URL.createObjectURL(blob);
            this.qaRecordedUrl = url;
            const a = document.createElement('a');
            a.href = url;
            a.download = 'penunggu_av_recording.webm';
            a.id = 'qa-av-download';
            document.body.appendChild(a);
            resolve({ url, size: blob.size, mime: blob.type });
          };
          rec.stop();
        }),
      qaReadAvBase64: async () => {
        if (!this.qaRecordedUrl) return '';
        const resp = await fetch(this.qaRecordedUrl);
        const buf = await resp.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        return btoa(binary);
      },
      qaMpOpen: (serverUrl?: string) => {
        if (serverUrl) this.mpClient.connect(serverUrl);
        this.setScreen('multiplayer');
      },
      qaMpCreateRoom: async (opts: {
        displayName: string;
        avatarId: AvatarId;
        isPublic?: boolean;
        difficultyId?: DifficultyId;
        platform?: 'desktop' | 'mobile';
      }) => {
        const res = await this.mpClient.createRoom({
          displayName: opts.displayName,
          avatarId: opts.avatarId,
          isPublic: opts.isPublic ?? true,
          difficultyId: opts.difficultyId ?? 'amateur',
          platform: opts.platform ?? (shouldShowMobileControls(this.settings) ? 'mobile' : 'desktop'),
        });
        if (this.screen === 'multiplayer') this.setScreen('multiplayer');
        return res;
      },
      qaMpJoinRoom: async (opts: {
        roomCode: string;
        displayName: string;
        avatarId: AvatarId;
        platform?: 'desktop' | 'mobile';
      }) => {
        const res = await this.mpClient.joinRoom({
          roomCode: opts.roomCode,
          displayName: opts.displayName,
          avatarId: opts.avatarId,
          platform: opts.platform ?? (shouldShowMobileControls(this.settings) ? 'mobile' : 'desktop'),
        });
        if (res.ok && res.data?.reconnected && res.data.snapshot) {
          this.startMultiplayerMission(this.contract, res.data.snapshot);
        } else if (this.screen === 'multiplayer') {
          this.setScreen('multiplayer');
        }
        return res;
      },
      qaMpReady: (ready = true) => this.mpClient.updatePlayerChoice({ ready }),
      qaMpStart: () => this.mpClient.startMission(),
      qaMpInteract: (kind: string, id: string, pos?: { x: number; y: number; z: number }) => {
        this.mpClient.sendInteract({ kind, id, pos });
      },
      qaMpToggleEvidence: (id: EvidenceId, status: 'unknown' | 'confirmed' | 'ruled_out') => {
        this.journal.evidenceStatus[id] = status;
        this.mpClient.sendJournalUpdate({ evidence: { id, status } });
      },
      qaMpSetGuess: (guess: GhostSpeciesId | null) => {
        this.journal.selectedGuess = guess;
        this.mpClient.sendJournalUpdate({ guess });
      },
      qaMpOpenJournal: () => this.setScreen('journal'),
      qaMpCloseJournal: () => this.setScreen('playing'),
      qaMpExtract: () => this.mpClient.requestExtract(),
      qaMpServerQa: (cmd: string, arg?: Record<string, unknown>) => this.mpClient.sendQaCommand(cmd, arg),
      qaMpDisconnect: () => this.mpClient.disconnect(),
      qaMpReconnect: () => this.mpClient.connect(this.mpClient.serverUrl),
      qaMpLeave: () => {
        this.voice.shutdown();
        return this.mpClient.leaveRoom();
      },
      qaOpenSettings: () => this.setScreen('settings'),
      qaVoiceState: () => this.voice.getDebugSnapshot(),
      qaEnableSyntheticMic: (freqHz = 235) => {
        this.audio.unlock();
        const ctx = this.audio.getAudioContext();
        if (!ctx) return { ok: false };
        const dest = ctx.createMediaStreamDestination();
        const osc = ctx.createOscillator();
        const mod = ctx.createOscillator();
        const modGain = ctx.createGain();
        const outGain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = freqHz;
        mod.type = 'sine';
        mod.frequency.value = 4.2; // Speech-syllable cadence modulation
        modGain.gain.value = 45;
        outGain.gain.value = 0.22;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 780;
        bp.Q.value = 1.6;
        mod.connect(modGain);
        modGain.connect(osc.frequency);
        osc.connect(bp);
        bp.connect(outGain);
        outGain.connect(dest);
        osc.start();
        mod.start();
        this.voice.setSyntheticTestStream(dest.stream);
        return { ok: true, freqHz };
      },
      qaSetPtt: (channel: 'proximity' | 'radio', held: boolean) => {
        if (channel === 'radio') this.voice.setPttRadio(held);
        else this.voice.setPttProximity(held);
      },
      qaSetVoiceMode: (mode: 'ptt' | 'vad') => {
        this.settings.voiceMode = mode;
        this.voice.applySettings(this.settings);
      },
      qaSetMicTest: (active: boolean) => this.voice.setMicTest(active),
      qaSetFocusMuted: (muted: boolean) => this.voice.setFocusMuted(muted),
      qaToggleSelfMute: () => this.voice.toggleSelfMute(),
      qaTogglePeerMute: (pid: string) => this.voice.togglePeerMute(pid),
      qaShowCharacterShowcase: (opts?: {
        active?: boolean;
        avatarId?: AvatarId | 'all';
        yawDeg?: number;
        closeUp?: boolean;
        anims?: PlayerAnimState[];
        flashlightOn?: boolean;
        activeSlot?: EquipmentId | null;
      }) => {
        if (!opts || opts.active === false) {
          this.qaShowcaseMode.active = false;
          return;
        }
        this.qaShowcaseMode.active = true;
        this.overlayEl?.remove();
        this.overlayEl = null;
        this.hud.el.classList.add('hidden');
        this.clearMpOverlays();
        const yawRad = ((opts.yawDeg ?? 0) * Math.PI) / 180;
        const ids: AvatarId[] = opts.avatarId && opts.avatarId !== 'all' ? [opts.avatarId] : ['amir', 'farah', 'daniel', 'maya'];
        const spacing = 0.92;
        const startX = -((ids.length - 1) * spacing) * 0.5;
        const fakeSnaps = ids.map((id, i) => {
          const anim = opts.anims?.[i] ?? ('idle' as PlayerAnimState);
          const isDead = anim === 'dead';
          return {
            playerId: `showcase_${id}`,
            displayName: opts.anims?.[i] ? `${id.toUpperCase()} (${anim.toUpperCase()})` : id.toUpperCase(),
            avatarId: id,
            isHost: i === 0,
            connected: true,
            alive: !isDead,
            pos: { x: startX + i * spacing, y: 0, z: 21.5 },
            yaw: yawRad + Math.PI,
            pitch: 0,
            anim,
            isCrouching: anim === 'crouch',
            flashlightOn: opts.flashlightOn ?? false,
            activeSlot: opts.activeSlot ?? (anim === 'radio' ? null : 'emf_reader'),
            radioOn: false,
            hidingSpotId: null,
            currentRoom: 'van_safe_zone' as const,
            inSafeZone: true,
            sanity: 100,
            fear: anim === 'frightened' ? 85 : 0,
            selectedGuess: null,
            ownedSlots: ['emf_reader' as const],
            voiceChannel: (anim === 'radio' ? 'radio' : 'none') as 'none' | 'proximity' | 'radio',
            voiceLevel: anim === 'radio' ? 0.6 : 0,
          };
        });
        this.avatars.syncRemoteSnapshots(fakeSnaps, null, null);
        // Add temporary soft studio rim/key light for crisp turnaround inspection
        if (!this.scene.getObjectByName('qa_showcase_key')) {
          const key = new THREE.DirectionalLight(0xfff4e6, 2.2);
          key.name = 'qa_showcase_key';
          key.position.set(2.5, 4.2, 26.5);
          const fill = new THREE.DirectionalLight(0xbcd2e8, 1.0);
          fill.name = 'qa_showcase_fill';
          fill.position.set(-3.0, 2.8, 17.5);
          this.scene.add(key, fill);
        }
        if (opts.closeUp) {
          this.qaShowcaseMode.cameraPos.set(0, 1.58, 22.38);
          this.qaShowcaseMode.lookAt.set(0, 1.54, 21.5);
        } else if (ids.length === 1) {
          this.qaShowcaseMode.cameraPos.set(0, 1.15, 24.0);
          this.qaShowcaseMode.lookAt.set(0, 1.02, 21.5);
        } else {
          this.qaShowcaseMode.cameraPos.set(0, 1.22, 24.9);
          this.qaShowcaseMode.lookAt.set(0, 1.02, 21.5);
        }
      },
    };
  }

  // ===== Phase 2.0 Multiplayer Runtime Methods =====

  private buildNeutralShadowMesh(): THREE.Group {
    const g = new THREE.Group();
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x050706,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const veilMat = new THREE.MeshBasicMaterial({
      color: 0x161c19,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 1.55, 9), coreMat);
    torso.position.y = 1.05;
    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), coreMat);
    shoulders.scale.set(1.25, 0.55, 0.72);
    shoulders.position.y = 1.7;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 9, 8), coreMat);
    head.scale.set(0.88, 1.15, 0.9);
    head.position.y = 1.98;
    const veil = new THREE.Mesh(new THREE.ConeGeometry(0.46, 2.08, 10, 1, true), veilMat);
    veil.position.y = 1.06;
    g.add(torso, shoulders, head, veil);
    return g;
  }

  private startMultiplayerMission(contract: ContractDef, snapshot: WorldSnapshot): void {
    this.audio.unlock();
    this.audio.stopMenuMusic();

    this.multiplayerMode = true;
    this.contract = contract;
    this.mpSnapshot = snapshot;
    this.mpLastResult = null;
    this.mpSnapshotsReceived = 0;
    this.mpHallucinationsReceived = [];
    this.mpLastGhostFootstepSeq = 0;
    this.mpSpectating = false;
    this.mpSpectateTargetId = null;
    this.hallucinationVisibleTimer = 0;
    this.hallucinationMesh.visible = false;

    // Hide single-player ghost during authoritative multiplayer
    if (this.ghost) this.ghost.mesh.visible = false;

    this.powerOn = snapshot.powerOn;
    this.map.setFusePower(snapshot.powerOn);
    this.map.setFamilyPhotoAltered(snapshot.familyPhotoAltered);
    this.activeHidingIds = new Set(snapshot.activeHidingIds);
    this.prepRemainingSec = snapshot.prepRemainingSec;
    this.missionElapsedSec = snapshot.missionElapsedSec;
    this.journal = emptyJournal();
    this.equipment.reset();

    const me = snapshot.players.find((p) => p.playerId === this.mpClient.playerId);
    this.player.reset(me ? me.pos : PLAYER_SPAWN_POS);
    if (me) {
      this.equipment.setOwnedSlots(me.ownedSlots);
      this.player.isAlive = me.alive;
      if (!me.alive) this.enterSpectatorMode();
    }

    this.applyMultiplayerSnapshot(snapshot);
    this.collectInteractables();
    this.setScreen('playing');
    if (!shouldShowMobileControls(this.settings)) {
      this.tryLockPointer();
    }
  }

  private applyMultiplayerSnapshot(snapshot: WorldSnapshot): void {
    this.mpSnapshot = snapshot;
    this.mpSnapshotsReceived++;
    this.prepRemainingSec = snapshot.prepRemainingSec;
    this.missionElapsedSec = snapshot.missionElapsedSec;
    this.activeHidingIds = new Set(snapshot.activeHidingIds);

    if (this.powerOn !== snapshot.powerOn) {
      this.powerOn = snapshot.powerOn;
      this.map.setFusePower(snapshot.powerOn);
    }
    this.map.setFamilyPhotoAltered(snapshot.familyPhotoAltered);

    for (const d of snapshot.doors) {
      const rt = this.map.doors.get(d.id);
      if (!rt) continue;
      rt.isOpen = d.isOpen;
      rt.targetAngle = d.isOpen ? rt.def.openAngle : rt.def.closedAngle;
      if (rt.hasTrace !== d.hasTrace) {
        this.map.setDoorTrace(d.id, d.hasTrace);
      }
    }

    let lightsChanged = false;
    for (const [roomId, isOn] of Object.entries(snapshot.roomLightsOn)) {
      const rt = this.map.roomLights.get(roomId as Parameters<typeof this.map.roomLights.get>[0]);
      if (rt && rt.isOn !== isOn) {
        rt.isOn = isOn;
        lightsChanged = true;
      }
    }
    if (lightsChanged) this.map.setFusePower(this.powerOn);

    for (const pr of snapshot.props) {
      const localProp = this.map.movableProps.find((m) => m.id === pr.id);
      if (localProp) {
        localProp.mesh.position.set(pr.pos.x, pr.pos.y, pr.pos.z);
        localProp.mesh.rotation.y = pr.rotY;
      }
    }

    this.syncNetDroppedTools(snapshot.droppedTools);

    // Sync shared journal evidence & behavioral clues while keeping local selectedGuess independent!
    this.journal.evidenceStatus = { ...snapshot.journal.evidenceStatus };
    this.journal.observedClues = { ...snapshot.journal.observedClues };

    // Sync authoritative local player vitals & owned tool slots
    const me = snapshot.players.find((p) => p.playerId === this.mpClient.playerId);
    if (me) {
      this.player.sanity = me.sanity;
      this.player.fear = me.fear;
      if (me.ownedSlots.join(',') !== this.equipment.ownedSlots.join(',')) {
        this.equipment.setOwnedSlots(me.ownedSlots);
      }
      if (!me.alive && !this.mpSpectating) {
        this.enterSpectatorMode();
      }
    }

    // Update ghost interpolation target & spatial footstep pulses
    this.netGhostTargetPos.set(snapshot.ghost.pos.x, snapshot.ghost.pos.y, snapshot.ghost.pos.z);
    this.netGhostTargetYaw = snapshot.ghost.yaw;
    this.netGhostMesh.visible = snapshot.ghost.visibleAlpha > 0.05;
    const fp = snapshot.ghost.footstepPulse;
    if (fp && fp.seq > this.mpLastGhostFootstepSeq) {
      this.mpLastGhostFootstepSeq = fp.seq;
      this.audio.playFootstep(fp.surface, fp.volume, fp.pos);
      if (snapshot.ghost.state === 'hunting') {
        this.audio.playHuntDrone(fp.pos, Math.random() < 0.35);
      }
    }

    // Sync 3D teammate avatars & WebRTC voice peers (with transport-level dead-player isolation!)
    this.voice.syncPeerRoster(
      this.mpClient.playerId,
      snapshot.players.map((p) => ({ playerId: p.playerId, alive: p.alive })),
      !this.mpSpectating,
    );
    this.avatars.syncRemoteSnapshots(snapshot.players, this.mpClient.playerId, this.mpSpectateTargetId);
    this.updateMpOverlays(snapshot);
  }

  private handleMultiplayerWorldEvent(ev: SharedWorldEvent): void {
    if (!this.multiplayerMode) return;
    if (ev.kind === 'lightning') {
      this.triggerLightningFlash();
      window.setTimeout(() => this.audio.playThunder(), 900 + Math.random() * 1200);
    } else if (ev.kind === 'door_interact' && ev.pos) {
      this.audio.playDoorCreak(ev.pos, Boolean(ev.slam));
    } else if (ev.kind === 'door_knock' && ev.pos) {
      this.audio.playParanormalKnock(ev.pos, 3);
    } else if (ev.kind === 'prop_knock' && ev.pos) {
      this.audio.playParanormalKnock(ev.pos, 2);
    } else if (ev.kind === 'whisper' && ev.pos) {
      this.audio.playWhisperEvent(ev.pos);
      this.audio.playMalayParanormalWhisper(ev.pos);
    } else if (ev.kind === 'voice_callout' && ev.pos) {
      this.audio.playMalayParanormalWhisper(ev.pos);
      if (ev.subtitleKey) this.showSubtitleKey(ev.subtitleKey as StringKey, ev.durationSec ?? 3.4);
    } else if (ev.kind === 'phantom_steps' && ev.pos) {
      for (let i = 0; i < 4; i++) {
        const sp = { x: ev.pos.x + i * 0.45, y: ev.pos.y, z: ev.pos.z };
        window.setTimeout(() => this.audio.playFootstep('wood', 0.95, sp), i * 420);
      }
    } else if (ev.kind === 'apparition_glimpse') {
      this.audio.playTensionSting();
    } else if (ev.kind === 'dead_silence') {
      this.audio.triggerDeadSilence(ev.durationSec ?? 10.5);
    } else if (ev.kind === 'fuse_trip' && ev.pos) {
      this.audio.playSwitchClick(ev.pos);
      this.showSubtitleKey('fuse_tripped', 3.4);
    } else if (ev.kind === 'radio_response' && ev.pos) {
      this.audio.playRadioResponseBurst(ev.pos);
      this.showSubtitleKey('call_prompt_4', 2.8);
    } else if (ev.kind === 'hunt_start') {
      this.audio.playTensionSting();
      this.showSubtitleKey('hunt_warning', 4.5);
    }
  }

  private handlePersonalHallucination(ev: PersonalHallucinationEvent): void {
    if (!this.multiplayerMode || this.mpSpectating) return;
    this.mpHallucinationsReceived.push(ev);
    if (ev.kind === 'personal_whisper') {
      this.audio.playMalayParanormalWhisper(ev.pos);
      if (ev.subtitleKey) this.showSubtitleKey(ev.subtitleKey as StringKey, ev.durationSec);
    } else if (ev.kind === 'phantom_footsteps') {
      for (let i = 0; i < 4; i++) {
        const sp = { x: ev.pos.x + i * 0.4, y: ev.pos.y, z: ev.pos.z };
        window.setTimeout(() => this.audio.playFootstep('wood', 0.9, sp), i * 380);
      }
    } else if (ev.kind === 'shadow_manifestation' || ev.kind === 'false_silhouette') {
      this.hallucinationMesh.position.set(ev.pos.x, ev.pos.y, ev.pos.z);
      this.hallucinationMesh.lookAt(this.player.pos.x, ev.pos.y, this.player.pos.z);
      this.hallucinationMesh.visible = true;
      this.hallucinationVisibleTimer = ev.durationSec;
      this.audio.playTensionSting();
    }
  }

  private handleMultiplayerPlayerDied(payload: { playerId: string; displayName: string; pos: { x: number; y: number; z: number } }): void {
    this.audio.playTensionSting();
    if (payload.playerId === this.mpClient.playerId) {
      this.player.isAlive = false;
      this.enterSpectatorMode();
    } else {
      this.subtitleText = `${payload.displayName} was lost...`;
      this.subtitleTimer = 4.0;
    }
  }

  private enterSpectatorMode(): void {
    this.mpSpectating = true;
    this.player.isAlive = false;
    this.player.hidingSpot = null;
    this.equipment.setHidden(true);
    this.audio.setSpiritRadioStatic(false);
    this.cycleSpectateTarget();
  }

  private cycleSpectateTarget(): void {
    const alive = (this.mpSnapshot?.players ?? []).filter(
      (p) => p.alive && p.connected && p.playerId !== this.mpClient.playerId,
    );
    if (alive.length === 0) {
      this.mpSpectateTargetId = null;
      return;
    }
    const idx = alive.findIndex((p) => p.playerId === this.mpSpectateTargetId);
    this.mpSpectateTargetId = alive[(idx + 1) % alive.length].playerId;
    if (this.mpSnapshot) {
      this.avatars.syncRemoteSnapshots(this.mpSnapshot.players, this.mpClient.playerId, this.mpSpectateTargetId);
      this.updateMpOverlays(this.mpSnapshot);
    }
  }

  private finishMultiplayerMission(result: MultiplayerMissionResult): void {
    if (document.pointerLockElement) document.exitPointerLock();
    this.audio.setSpiritRadioStatic(false);
    this.player.clearKeys();
    this.mobileControls.resetTransient();
    this.clearMpOverlays();
    this.mpLastResult = result;

    const myOutcome = result.playerOutcomes.find((o) => o.playerId === this.mpClient.playerId);
    if (myOutcome) {
      this.progression = recordCaseResult(this.progression, {
        caseNumber: result.contract.caseNumber,
        ghostId: result.actualGhost.id,
        difficultyId: result.contract.difficultyId,
        correct: myOutcome.correctGhost,
        survived: myOutcome.survived,
        rewardRM: myOutcome.rewardRM,
        rewardXP: myOutcome.rewardXP,
      });
    }
    this.setScreen('results');
  }

  private handleMultiplayerDropTool(): void {
    if (this.mpSpectating || !this.equipment.activeSlot) return;
    const eqId = this.equipment.activeSlot;
    const fwd = this.player.getForwardVector();
    const dropPos = {
      x: this.player.pos.x + fwd.x * 0.65,
      y: this.player.pos.y + 0.08,
      z: this.player.pos.z + fwd.z * 0.65,
    };
    this.mpClient.sendInteract({ kind: 'drop_tool', id: eqId, pos: dropPos, rotY: this.player.yaw });
    this.audio.playSwitchClick();
  }

  private syncNetDroppedTools(tools: WorldSnapshot['droppedTools']): void {
    const keep = new Set(tools.map((t) => t.id));
    let changed = false;
    for (const [id, mesh] of this.netDroppedMeshes.entries()) {
      if (!keep.has(id)) {
        this.netDroppedGroup.remove(mesh);
        this.netDroppedMeshes.delete(id);
        changed = true;
      }
    }
    for (const t of tools) {
      let mesh = this.netDroppedMeshes.get(t.id);
      if (!mesh) {
        mesh = new THREE.Group();
        const col = t.equipmentId === 'emf_reader' ? 0x3b4d3f : t.equipmentId === 'thermometer' ? 0x394b54 : 0x4f3f30;
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.045, 0.17),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.55, metalness: 0.25 }),
        );
        box.userData.interact = { kind: 'dropped_tool', id: t.id };
        mesh.add(box);
        mesh.userData.interact = { kind: 'dropped_tool', id: t.id };
        this.netDroppedGroup.add(mesh);
        this.netDroppedMeshes.set(t.id, mesh);
        changed = true;
      }
      mesh.position.set(t.pos.x, t.pos.y, t.pos.z);
      mesh.rotation.y = t.rotY;
    }
    if (changed) this.collectInteractables();
  }

  private clearNetDroppedTools(): void {
    for (const mesh of this.netDroppedMeshes.values()) {
      this.netDroppedGroup.remove(mesh);
    }
    this.netDroppedMeshes.clear();
  }

  private stepMultiplayerSimulation(dt: number): void {
    const snap = this.mpSnapshot;
    const isHunting = snap?.ghost.state === 'hunting';

    for (const d of this.map.doors.values()) {
      this.physics.updateDoorTransform(d.def.id, d.currentAngle);
    }

    if (this.mpInteractPulseTimer > 0) {
      this.mpInteractPulseTimer = Math.max(0, this.mpInteractPulseTimer - dt);
    }

    if (this.hallucinationVisibleTimer > 0) {
      this.hallucinationVisibleTimer -= dt;
      if (this.hallucinationVisibleTimer <= 0) {
        this.hallucinationMesh.visible = false;
      }
    }

    const roomDef = ROOM_BY_ID[this.player.currentRoom];
    const targetTempC = snap?.roomTempsC[this.player.currentRoom] ?? roomDef.baseTempC;
    const settle = this.equipment.activeSlot === 'thermometer' ? 0.52 : 0.22;
    this.lastTempC += (targetTempC - this.lastTempC) * (1 - Math.exp(-settle * dt));

    if (!this.mpSpectating) {
      const roomLight = this.map.roomLights.get(this.player.currentRoom);
      const roomLightOff = !(roomLight && roomLight.isOn && this.powerOn);
      const inDarkRoom = roomLightOff && !this.equipment.flashlightOn;

      this.player.update(dt, this.camera, this.physics, this.audio, {
        controlsLocked: true,
        inDarkRoom,
        sanityDrainMult: DIFFICULTIES[this.contract.difficultyId].sanityDrainMult,
        isHunting,
        ambientTempC: this.lastTempC,
      });
      this.physics.step(dt);

      const activeVoiceChan = this.voice.getActiveChannel();
      const anim: PlayerAnimState = !this.player.isAlive
        ? 'dead'
        : this.mpInteractPulseTimer > 0
          ? 'interact'
          : activeVoiceChan === 'radio'
            ? 'radio'
            : this.player.isCrouching
              ? 'crouch'
              : this.player.isSprinting && this.player.noiseLevel > 0.2
                ? 'run'
                : this.player.noiseLevel > 0.12
                  ? 'walk'
                  : this.player.fear >= 72
                    ? 'frightened'
                    : 'idle';

      this.mpClient.sendMotionThrottled({
        pos: this.player.pos,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        anim,
        isCrouching: this.player.isCrouching,
        isSprinting: this.player.isSprinting,
        flashlightOn: this.equipment.flashlightOn,
        activeSlot: this.equipment.activeSlot,
        radioOn: this.equipment.radioOn,
        noiseLevel: this.player.noiseLevel,
        hidingSpotId: this.player.hidingSpot?.id ?? null,
        voiceChannel: activeVoiceChan,
        voiceLevel: this.voice.currentInputLevel,
      });

      // Compute EMF from authoritative server spike + local Rapier LOS wall occlusion
      let emfLevel = 1;
      if (snap) {
        const gDist = Math.hypot(
          snap.ghost.pos.x - this.player.pos.x,
          snap.ghost.pos.z - this.player.pos.z,
        );
        if (isHunting && gDist < 9.0) {
          emfLevel = gDist < 5.5 ? 4 : 3;
        } else if (snap.emfSpike.active) {
          const sd = Math.hypot(
            this.player.pos.x - snap.emfSpike.pos.x,
            this.player.pos.z - snap.emfSpike.pos.z,
          );
          if (sd < 3.8) {
            const hasLos = this.physics.hasLineOfSight(this.player.getEyePosition(), snap.emfSpike.pos);
            const wallPenalty = hasLos ? 0 : 2;
            emfLevel =
              sd < 1.9
                ? Math.max(1, snap.emfSpike.level - wallPenalty)
                : Math.max(1, snap.emfSpike.level - 2 - wallPenalty);
          }
        } else if (gDist < 2.2) {
          emfLevel = 2;
        }
      }
      this.lastEmfLevel = emfLevel;
      this.equipment.stepLogic(dt, { emfLevel, playEmfBeep: (lvl) => this.audio.playEmfBeep(lvl) }, false);
      this.audio.setSpiritRadioStatic(
        this.equipment.radioOn && this.equipment.activeSlot === 'spirit_radio',
        this.equipment.radioSweepRatio,
      );
    } else {
      // Restricted Spectator camera smoothly follows surviving teammate
      const target = snap?.players.find((p) => p.playerId === this.mpSpectateTargetId && p.alive);
      if (target) {
        const eyeY = target.pos.y + (target.isCrouching ? 1.12 : 1.66);
        this.camera.position.lerp(new THREE.Vector3(target.pos.x, eyeY, target.pos.z), 1 - Math.exp(-10 * dt));
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.y = target.yaw;
        this.camera.rotation.x = target.pitch;
        this.camera.rotation.z = 0;
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        this.audio.updateListener(
          { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
          { x: fwd.x, y: fwd.y, z: fwd.z },
        );
      }
    }

    // Phase 2.1: Update 3D Proximity & Walkie-Talkie WebRTC Voice + Spatial Teammate Footsteps
    const closedDoorSegs: Array<{ x1: number; z1: number; x2: number; z2: number }> = [];
    for (const d of this.map.doors.values()) {
      if (!d.isOpen) {
        const ang = d.def.closedAngle;
        closedDoorSegs.push({
          x1: d.def.hingePos.x,
          z1: d.def.hingePos.z,
          x2: d.def.hingePos.x + Math.cos(ang) * d.def.width,
          z2: d.def.hingePos.z - Math.sin(ang) * d.def.width,
        });
      }
    }
    this.voice.update(
      dt,
      { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
      !this.mpSpectating,
      isHunting,
      snap?.players ?? [],
      closedDoorSegs,
    );
    this.mobileControls.setMultiplayerVoiceVisible(true, !this.mpSpectating);

    // Spatial teammate footsteps with surface-dependent timbres
    for (const rp of snap?.players ?? []) {
      if (rp.playerId === this.mpClient.playerId || !rp.alive) continue;
      if (rp.anim === 'walk' || rp.anim === 'run') {
        const prev = this.remoteFootstepTimers.get(rp.playerId) ?? 0;
        const next = prev - dt;
        if (next <= 0) {
          const isRun = rp.anim === 'run';
          this.remoteFootstepTimers.set(rp.playerId, isRun ? 0.34 : 0.54);
          const rRoom = ROOM_BY_ID[rp.currentRoom];
          this.audio.playTeammateFootstep(rp.pos, rRoom?.surface ?? 'wood', isRun);
        } else {
          this.remoteFootstepTimers.set(rp.playerId, next);
        }
      }
    }

    // Interpolate authoritative neutral ghost mesh smoothly
    this.netGhostMesh.position.lerp(this.netGhostTargetPos, 1 - Math.exp(-12 * dt));
    this.netGhostMesh.position.y += Math.sin(this.clockSec * 2.1) * 0.002;
    this.netGhostMesh.rotation.y = this.netGhostTargetYaw;

    this.avatars.update(dt);
    this.map.update(this.clockSec, dt, this.powerOn, isHunting, {
      x: this.camera.position.x,
      y: this.camera.position.y,
      z: this.camera.position.z,
    });
    this.audio.updateDynamicLoops(dt, this.player.fear, roomDef.isInterior, isHunting);

    const fearAlpha = this.settings.postProcessing
      ? Math.max(0, (this.player.fear - 35) / 65) * 0.72
      : 0;
    this.fearOverlay.style.opacity = String(isHunting ? Math.max(0.5, fearAlpha) : fearAlpha);
  }

  private updateMultiplayerFrameVisuals(renderDt: number): void {
    if (this.closeupActive || !this.mpSnapshot) return;
    if (!this.mpSpectating) {
      this.lastRayTimer += renderDt;
      if (this.lastRayTimer >= 0.055) {
        this.lastRayTimer = 0;
        this.lastWallPullback = this.computeWallPullback();
        this.updateInteractionRaycast();
      }
      this.equipment.updateVisuals(
        renderDt,
        this.clockSec,
        this.physics,
        {
          emfLevel: this.lastEmfLevel,
          tempC: this.lastTempC,
          radioResponseActive: false,
          isHunting: this.mpSnapshot.ghost.state === 'hunting',
          isCrouching: this.player.isCrouching,
          isSprinting: this.player.isSprinting,
          isMoving: this.player.noiseLevel > 0.1,
          wallPullback: this.lastWallPullback,
        },
        false,
      );
    }

    this.vanMonitorTimer += renderDt;
    if (this.vanMonitorTimer >= 0.5 && this.player.pos.z > 18.0) {
      this.vanMonitorTimer = 0;
      const isHunting = this.mpSnapshot.ghost.state === 'hunting';
      const hint = isHunting ? 'INTERFERENCE SPIKE' : `TEAM ${this.mpSnapshot.players.filter((p) => p.alive).length}/${this.mpSnapshot.players.length}`;
      this.map.updateVanMonitor({
        caseNumber: this.contract.caseNumber,
        sanity: this.player.sanity,
        fear: this.player.fear,
        prepRemainingSec: this.prepRemainingSec,
        powerOn: this.powerOn,
        ghostStateHint: hint,
      });
    }
  }

  private updateMpOverlays(snapshot: WorldSnapshot): void {
    if (this.screen !== 'playing' || !this.multiplayerMode) {
      this.clearMpOverlays();
      return;
    }

    if (!this.mpHudStripEl) {
      this.mpHudStripEl = document.createElement('div');
      this.mpHudStripEl.className = 'mp-hud-strip';
      this.uiLayer.appendChild(this.mpHudStripEl);
    }
    const teamLines = snapshot.players
      .map((p) => `${p.alive ? '●' : '✕'} ${p.displayName}${p.inSafeZone ? ' [VAN]' : ''}`)
      .join(' · ');
    this.mpHudStripEl.textContent = `ROOM ${this.mpClient.currentRoomCode ?? '---'} · ${this.mpClient.rttMs}ms | ${teamLines}`;

    // Phase 2.1: Compact non-obstructive outgoing/incoming voice HUD chips
    if (!this.mpVoiceHudEl) {
      this.mpVoiceHudEl = document.createElement('div');
      this.mpVoiceHudEl.className = 'mp-voice-hud';
      this.uiLayer.appendChild(this.mpVoiceHudEl);
    }
    const chips: string[] = [];
    const myChan = this.voice.getActiveChannel();
    if (this.settings.selfMuted) {
      chips.push(`<div class="mp-voice-chip muted">MIC MUTED</div>`);
    } else if (myChan === 'radio') {
      chips.push(`<div class="mp-voice-chip radio">TX WALKIE-TALKIE</div>`);
    } else if (myChan === 'proximity') {
      chips.push(`<div class="mp-voice-chip">MIC PROXIMITY</div>`);
    }
    for (const inc of this.voice.activeIncomingPeers) {
      const cls = inc.channel === 'radio' ? 'mp-voice-chip radio' : 'mp-voice-chip';
      const tag = inc.channel === 'radio' ? 'RX RADIO' : 'VOICE';
      chips.push(`<div class="${cls}">${tag} · ${inc.displayName}</div>`);
    }
    this.mpVoiceHudEl.innerHTML = chips.join('');

    if (this.mpSpectating) {
      if (!this.spectatorBannerEl) {
        this.spectatorBannerEl = document.createElement('div');
        this.spectatorBannerEl.className = 'spectator-banner';
        this.uiLayer.appendChild(this.spectatorBannerEl);
      }
      const target = snapshot.players.find((p) => p.playerId === this.mpSpectateTargetId);
      this.spectatorBannerEl.innerHTML = `
        <span>${this.settings.language === 'ms' ? 'TERKORBAN · MOD PEMERHATI' : 'INVESTIGATOR LOST · SPECTATOR MODE'}${target ? ` — ${target.displayName}` : ''}</span>
        <button class="btn-ghost btn-xs" data-act="next-spec">[Q] ${this.settings.language === 'ms' ? 'TUKAR KAMERA' : 'NEXT TEAMMATE'}</button>
      `;
      this.spectatorBannerEl.querySelector('[data-act="next-spec"]')?.addEventListener('click', () => {
        this.cycleSpectateTarget();
      });
    } else if (this.spectatorBannerEl) {
      this.spectatorBannerEl.remove();
      this.spectatorBannerEl = null;
    }
  }

  private clearMpOverlays(): void {
    if (this.spectatorBannerEl) {
      this.spectatorBannerEl.remove();
      this.spectatorBannerEl = null;
    }
    if (this.mpHudStripEl) {
      this.mpHudStripEl.remove();
      this.mpHudStripEl = null;
    }
    if (this.mpVoiceHudEl) {
      this.mpVoiceHudEl.remove();
      this.mpVoiceHudEl = null;
    }
    this.mobileControls.setMultiplayerVoiceVisible(false, true);
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.voice?.shutdown();
    this.mpClient?.disconnect();
    this.audio.dispose();
    this.textures?.dispose();
    this.renderer.dispose();
  }
}
