import type { GameSettings, Vec3 } from '../core/types';
import type { IceServerConfig, RemotePlayerSnapshot, RtcSignalPayload, VoiceChannel } from '../net/protocol';
import type { AudioEngine } from './audioEngine';

export interface VoiceDistanceParams {
  clearDistM: number; // 0 - 3m: clear 100%
  midDistM: number;   // 3 - 8m: gradual rolloff
  maxDistM: number;   // 8 - 15m: faint -> inaudible beyond 15m
}

export const DEFAULT_VOICE_DISTANCE: VoiceDistanceParams = {
  clearDistM: 3.0,
  midDistM: 8.0,
  maxDistM: 15.0,
};

export type MicPermissionState = 'idle' | 'prompting' | 'granted' | 'denied' | 'unavailable';

export interface VoiceRosterMember {
  playerId: string;
  alive: boolean;
}

interface PeerVoiceGraph {
  playerId: string;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  iceRestartAttempts: number;
  iceRecoveryTimer: number | null;
  pc: RTCPeerConnection;
  remoteStream: MediaStream | null;
  hiddenAudioEl: HTMLAudioElement | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  // Proximity branch
  proxFilter: BiquadFilterNode | null;
  proxGain: GainNode | null;
  proxPanner: PannerNode | null;
  proxReverbSend: GainNode | null;
  // Walkie-Talkie branch
  radioHp: BiquadFilterNode | null;
  radioLp: BiquadFilterNode | null;
  radioShaper: WaveShaperNode | null;
  radioGain: GainNode | null;
  // State
  lastChannel: VoiceChannel;
  lastDistance: number;
  lastOccluded: boolean;
  connectionState: RTCPeerConnectionState;
}

export interface VoiceStateCallbacks {
  sendSignal: (kind: 'rtc_offer' | 'rtc_answer' | 'rtc_ice', payload: RtcSignalPayload) => void;
  sendVoiceActivity: (channel: VoiceChannel, level: number, speaking: boolean) => void;
  onStatusChange?: () => void;
}

function makeRadioDistortionCurve(amount = 14): Float32Array<ArrayBuffer> {
  const n = 256;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export function computeProximityAttenuation(distM: number, params = DEFAULT_VOICE_DISTANCE): number {
  if (distM <= params.clearDistM) return 1.0;
  if (distM >= params.maxDistM) return 0.0;
  if (distM <= params.midDistM) {
    const t = (distM - params.clearDistM) / Math.max(0.01, params.midDistM - params.clearDistM);
    return 1.0 - 0.66 * (t * t * (3 - 2 * t));
  }
  const t = (distM - params.midDistM) / Math.max(0.01, params.maxDistM - params.midDistM);
  return 0.34 * Math.pow(1 - t, 1.8);
}

export class VoiceChatManager {
  private audio: AudioEngine;
  private settings: GameSettings;
  private callbacks: VoiceStateCallbacks;
  private distanceParams: VoiceDistanceParams = { ...DEFAULT_VOICE_DISTANCE };

  private iceServers: IceServerConfig[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  // Separated Input Analysis vs Outgoing Transmission Gating:
  // raw localStream -> localSource -> localAnalyser (ALWAYS live for VAD & meter)
  //                                -> txGateGain -> txDest (gated outgoing WebRTC track)
  //                                -> localTestGain -> ctx.destination (isolated mic test)
  private localStream: MediaStream | null = null;
  private syntheticStream: MediaStream | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private txGateGain: GainNode | null = null;
  private txDest: MediaStreamAudioDestinationNode | null = null;
  private localTestGain: GainNode | null = null;
  private analyserBuf = new Float32Array(512);

  private proxMasterGain: GainNode | null = null;
  private radioMasterGain: GainNode | null = null;
  private radioCurve = makeRadioDistortionCurve(14);

  private peers = new Map<string, PeerVoiceGraph>();
  private mutedPeers = new Set<string>();

  localPlayerId: string | null = null;
  private localAlive = true;
  micPermission: MicPermissionState = 'idle';
  micError = '';
  micDevices: MediaDeviceInfo[] = [];
  micTestActive = false;
  focusMuted = false;

  // Hold-to-talk states (Desktop V/B or Mobile touch buttons)
  private pttProxHeld = false;
  private pttRadioHeld = false;
  private activeChannel: VoiceChannel = 'none';
  private lastBroadcastChannel: VoiceChannel = 'none';
  private lastActivitySentMs = 0;

  currentInputLevel = 0;
  isSpeaking = false;
  activeIncomingPeers: Array<{ playerId: string; displayName: string; channel: VoiceChannel; muted: boolean }> = [];

  private huntActive = false;
  private radioStaticTimer = 0;

  constructor(audio: AudioEngine, settings: GameSettings, callbacks: VoiceStateCallbacks) {
    this.audio = audio;
    this.settings = settings;
    this.callbacks = callbacks;
    this.loadEnvIceServers();
  }

  private loadEnvIceServers(): void {
    try {
      const raw = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_ICE_SERVERS;
      if (raw) {
        const parsed = JSON.parse(raw) as IceServerConfig[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.iceServers = parsed;
        }
      }
    } catch {
      // Keep default STUN servers
    }
  }

  setIceServers(servers: IceServerConfig[]): void {
    if (Array.isArray(servers) && servers.length > 0) {
      this.iceServers = servers;
    }
  }

  setDistanceParams(params: Partial<VoiceDistanceParams>): void {
    this.distanceParams = { ...this.distanceParams, ...params };
  }

  getDistanceParams(): VoiceDistanceParams {
    return { ...this.distanceParams };
  }

  /** Immediately mutes outgoing audio on window blur / tab hidden / pause. */
  setFocusMuted(muted: boolean): void {
    if (this.focusMuted === muted) return;
    this.focusMuted = muted;
    if (muted) {
      this.pttProxHeld = false;
      this.pttRadioHeld = false;
      this.activeChannel = 'none';
      this.isSpeaking = false;
      this.setTxGateImmediate(false);
      if (this.lastBroadcastChannel !== 'none') {
        this.lastBroadcastChannel = 'none';
        this.callbacks.sendVoiceActivity('none', 0, false);
      }
    }
    this.callbacks.onStatusChange?.();
  }

  private setTxGateImmediate(open: boolean): void {
    const ctx = this.audio.getAudioContext();
    if (this.txGateGain && ctx) {
      this.txGateGain.gain.cancelScheduledValues(ctx.currentTime);
      this.txGateGain.gain.setValueAtTime(open ? 1 : 0, ctx.currentTime);
    }
    const outTrack = this.getOutgoingTrack();
    if (outTrack && outTrack.enabled !== open) {
      outTrack.enabled = open;
    }
  }

  private getOutgoingTrack(): MediaStreamTrack | null {
    return this.txDest?.stream.getAudioTracks()[0] ?? null;
  }

  applySettings(settings: GameSettings): void {
    const prevDevice = this.settings.micDeviceId;
    const prevEnabled = this.settings.voiceEnabled;
    this.settings = settings;
    this.updateMasterGains();

    if (!settings.voiceEnabled && prevEnabled) {
      this.stopMicrophone();
      this.closeAllPeers();
    } else if (settings.selfMuted) {
      this.setTxGateImmediate(false);
    } else if (settings.voiceEnabled && prevDevice !== settings.micDeviceId && this.localStream) {
      void this.enableMicrophone();
    }
    this.callbacks.onStatusChange?.();
  }

  private ensureMasterBuses(): void {
    const ctx = this.audio.getAudioContext();
    const master = this.audio.getMasterGain();
    if (!ctx || !master) return;
    if (!this.proxMasterGain) {
      this.proxMasterGain = ctx.createGain();
      this.proxMasterGain.connect(master);
    }
    if (!this.radioMasterGain) {
      this.radioMasterGain = ctx.createGain();
      this.radioMasterGain.connect(master);
    }
    this.updateMasterGains();
  }

  private updateMasterGains(): void {
    const ctx = this.audio.getAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    if (this.proxMasterGain) {
      this.proxMasterGain.gain.setTargetAtTime(
        this.settings.voiceEnabled ? this.settings.proximityVolume : 0,
        t,
        0.04,
      );
    }
    if (this.radioMasterGain) {
      this.radioMasterGain.gain.setTargetAtTime(
        this.settings.voiceEnabled ? this.settings.radioVolume : 0,
        t,
        0.04,
      );
    }
  }

  async refreshDevices(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      this.micDevices = all.filter((d) => d.kind === 'audioinput');
      this.callbacks.onStatusChange?.();
      return this.micDevices;
    } catch {
      return [];
    }
  }

  async enableMicrophone(): Promise<boolean> {
    if (!this.settings.voiceEnabled) return false;
    this.audio.unlock();
    this.ensureMasterBuses();

    if (this.syntheticStream) {
      this.attachLocalStream(this.syntheticStream);
      this.micPermission = 'granted';
      this.micError = '';
      this.callbacks.onStatusChange?.();
      return true;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      this.micPermission = 'unavailable';
      this.micError = 'Browser microphone API unavailable (HTTPS or localhost required).';
      this.callbacks.onStatusChange?.();
      return false;
    }

    this.micPermission = 'prompting';
    this.micError = '';
    this.callbacks.onStatusChange?.();

    try {
      const constraints: MediaStreamConstraints = {
        audio: {
          deviceId: this.settings.micDeviceId ? { ideal: this.settings.micDeviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.stopMicrophoneTracksOnly();
      this.attachLocalStream(stream);
      this.micPermission = 'granted';
      this.micError = '';
      await this.refreshDevices();
      this.callbacks.onStatusChange?.();
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : String(err);
      this.micPermission = name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'denied' : 'unavailable';
      this.micError =
        this.micPermission === 'denied'
          ? 'Microphone permission denied. You can still play and hear teammates.'
          : 'No microphone detected. You can still play and hear teammates.';
      this.callbacks.onStatusChange?.();
      return false;
    }
  }

  setSyntheticTestStream(stream: MediaStream | null): void {
    this.syntheticStream = stream;
    if (stream) {
      this.audio.unlock();
      this.ensureMasterBuses();
      this.attachLocalStream(stream);
      this.micPermission = 'granted';
      this.micError = '';
      this.callbacks.onStatusChange?.();
    }
  }

  private attachLocalStream(stream: MediaStream): void {
    this.localStream = stream;
    // Keep RAW input track ALWAYS enabled so local AnalyserNode measures live RMS for VAD!
    // Outgoing transmission is gated separately via txGateGain -> txDest.
    for (const tr of stream.getAudioTracks()) {
      tr.enabled = true;
      tr.onended = () => {
        if (this.localStream === stream) {
          this.micPermission = 'unavailable';
          this.micError = 'Microphone disconnected.';
          this.stopMicrophone();
        }
      };
    }

    const ctx = this.audio.getAudioContext();
    if (ctx) {
      this.localSource?.disconnect();
      this.localSource = ctx.createMediaStreamSource(stream);

      // 1. Always-live input analyser (independent of outgoing TX gate!)
      this.localAnalyser = ctx.createAnalyser();
      this.localAnalyser.fftSize = 512;
      this.localAnalyser.smoothingTimeConstant = 0.65;
      this.localSource.connect(this.localAnalyser);

      // 2. Gated outgoing WebRTC transmission bus (starts strictly closed: gain = 0)
      if (!this.txGateGain) {
        this.txGateGain = ctx.createGain();
        this.txGateGain.gain.value = 0;
      }
      if (!this.txDest) {
        this.txDest = ctx.createMediaStreamDestination();
        this.txGateGain.connect(this.txDest);
      }
      this.localSource.connect(this.txGateGain);

      // 3. Isolated local Mic Test loopback (NEVER connected to txDest)
      if (!this.localTestGain) {
        this.localTestGain = ctx.createGain();
        this.localTestGain.gain.value = 0;
        this.localTestGain.connect(ctx.destination);
      }
      this.localSource.connect(this.localTestGain);
    }

    const outgoingTrack = this.getOutgoingTrack();
    if (outgoingTrack && this.txDest) {
      outgoingTrack.enabled = false;
      for (const peer of this.peers.values()) {
        this.attachOutgoingTrackToPeer(peer, outgoingTrack, this.txDest.stream);
      }
    }
  }

  private attachOutgoingTrackToPeer(
    peer: PeerVoiceGraph,
    track: MediaStreamTrack,
    stream: MediaStream,
  ): void {
    const sender = peer.pc.getSenders().find((s) => s.track?.kind === 'audio' || s.track === null);
    if (sender) {
      void sender.replaceTrack(track).catch(() => {});
    } else {
      peer.pc.addTrack(track, stream);
      void this.negotiatePeer(peer);
    }
  }

  /**
   * Local microphone loopback test.
   * Strictly isolated: forces outgoing TX gate to 0 so private test audio
   * can NEVER transmit to teammates.
   */
  setMicTest(active: boolean): void {
    this.micTestActive = active;
    if (active) {
      this.setTxGateImmediate(false);
      this.activeChannel = 'none';
      if (this.lastBroadcastChannel !== 'none') {
        this.lastBroadcastChannel = 'none';
        this.callbacks.sendVoiceActivity('none', 0, false);
      }
      if (!this.localStream) {
        void this.enableMicrophone().then((ok) => {
          if (ok && this.micTestActive && this.localTestGain) {
            this.localTestGain.gain.value = 0.75;
          }
        });
        return;
      }
    }
    if (this.localTestGain) {
      this.localTestGain.gain.value = active ? 0.75 : 0;
    }
    this.callbacks.onStatusChange?.();
  }

  private stopMicrophoneTracksOnly(): void {
    if (this.localStream && this.localStream !== this.syntheticStream) {
      for (const tr of this.localStream.getTracks()) {
        tr.onended = null;
        tr.stop();
      }
    }
    this.localStream = null;
  }

  stopMicrophone(): void {
    this.micTestActive = false;
    this.setTxGateImmediate(false);
    if (this.localTestGain) this.localTestGain.gain.value = 0;
    this.localSource?.disconnect();
    this.localSource = null;
    this.localAnalyser = null;
    this.stopMicrophoneTracksOnly();
    this.pttProxHeld = false;
    this.pttRadioHeld = false;
    this.activeChannel = 'none';
    this.currentInputLevel = 0;
    this.isSpeaking = false;
    if (this.lastBroadcastChannel !== 'none') {
      this.lastBroadcastChannel = 'none';
      this.callbacks.sendVoiceActivity('none', 0, false);
    }
    this.callbacks.onStatusChange?.();
  }

  setPttProximity(held: boolean): void {
    if (this.focusMuted || this.micTestActive) {
      this.pttProxHeld = false;
      return;
    }
    if (this.pttProxHeld === held) return;
    this.pttProxHeld = held;
    if (held && !this.localStream && this.settings.voiceEnabled && this.micPermission === 'idle') {
      void this.enableMicrophone();
    }
  }

  setPttRadio(held: boolean): void {
    if (this.focusMuted || this.micTestActive || !this.localAlive) {
      this.pttRadioHeld = false;
      return;
    }
    if (this.pttRadioHeld === held) return;
    const prev = this.pttRadioHeld;
    this.pttRadioHeld = held;
    if (held && !this.localStream && this.settings.voiceEnabled && this.micPermission === 'idle') {
      void this.enableMicrophone();
    }
    if (this.settings.voiceEnabled && !this.settings.selfMuted) {
      if (held && !prev) {
        this.audio.playRadioClick(true, this.huntActive);
      } else if (!held && prev) {
        this.audio.playRadioClick(false, this.huntActive);
      }
    }
  }

  toggleSelfMute(): boolean {
    this.settings.selfMuted = !this.settings.selfMuted;
    if (this.settings.selfMuted) {
      this.setTxGateImmediate(false);
    }
    this.callbacks.onStatusChange?.();
    return this.settings.selfMuted;
  }

  togglePeerMute(playerId: string): boolean {
    if (this.mutedPeers.has(playerId)) {
      this.mutedPeers.delete(playerId);
    } else {
      this.mutedPeers.add(playerId);
    }
    this.callbacks.onStatusChange?.();
    return this.mutedPeers.has(playerId);
  }

  isPeerMuted(playerId: string): boolean {
    return this.mutedPeers.has(playerId);
  }

  getActiveChannel(): VoiceChannel {
    return this.activeChannel;
  }

  // -------------------------------------------------------------------------
  // WebRTC Peer Mesh Management with Dead-Player Transport-Level Isolation
  // -------------------------------------------------------------------------
  syncPeerRoster(localPlayerId: string | null, members: VoiceRosterMember[], localAlive = true): void {
    this.localPlayerId = localPlayerId;
    this.localAlive = localAlive;
    if (!localPlayerId || !this.settings.voiceEnabled) {
      this.closeAllPeers();
      return;
    }

    // Transport-level Dead-Player Isolation:
    // Living players ONLY peer with living players; dead spectators ONLY peer with dead spectators.
    const allowedIds = new Set(
      members
        .filter((m) => m.playerId !== localPlayerId && m.alive === localAlive)
        .map((m) => m.playerId),
    );

    for (const pid of [...this.peers.keys()]) {
      if (!allowedIds.has(pid)) {
        this.closePeer(pid);
      }
    }

    for (const pid of allowedIds) {
      if (!this.peers.has(pid)) {
        const polite = localPlayerId < pid;
        this.createPeer(pid, polite);
      }
    }
  }

  private createPeer(playerId: string, polite: boolean): PeerVoiceGraph {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const graph: PeerVoiceGraph = {
      playerId,
      polite,
      makingOffer: false,
      ignoreOffer: false,
      iceRestartAttempts: 0,
      iceRecoveryTimer: null,
      pc,
      remoteStream: null,
      hiddenAudioEl: null,
      sourceNode: null,
      proxFilter: null,
      proxGain: null,
      proxPanner: null,
      proxReverbSend: null,
      radioHp: null,
      radioLp: null,
      radioShaper: null,
      radioGain: null,
      lastChannel: 'none',
      lastDistance: 0,
      lastOccluded: false,
      connectionState: pc.connectionState,
    };
    this.peers.set(playerId, graph);

    const outTrack = this.getOutgoingTrack();
    if (outTrack && this.txDest) {
      pc.addTrack(outTrack, this.txDest.stream);
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.onnegotiationneeded = () => {
      void this.negotiatePeer(graph);
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.callbacks.sendSignal('rtc_ice', {
          targetPlayerId: playerId,
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      graph.connectionState = pc.connectionState;
      if (pc.connectionState === 'connected') {
        graph.iceRestartAttempts = 0;
        if (graph.iceRecoveryTimer !== null) {
          clearTimeout(graph.iceRecoveryTimer);
          graph.iceRecoveryTimer = null;
        }
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        this.scheduleIceRecovery(graph);
      }
      this.callbacks.onStatusChange?.();
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams[0] ?? new MediaStream([ev.track]);
      graph.remoteStream = stream;
      this.mountRemoteAudioGraph(graph, stream);
    };

    // Impolite peer initiates first offer cleanly; polite peer yields on glare
    if (!polite) {
      void this.negotiatePeer(graph);
    }

    return graph;
  }

  private async negotiatePeer(graph: PeerVoiceGraph, iceRestart = false): Promise<void> {
    if (graph.makingOffer || graph.pc.signalingState === 'closed') return;
    try {
      graph.makingOffer = true;
      const offer = await graph.pc.createOffer({ offerToReceiveAudio: true, iceRestart });
      if (graph.pc.signalingState !== 'stable') return;
      await graph.pc.setLocalDescription(offer);
      this.callbacks.sendSignal('rtc_offer', {
        targetPlayerId: graph.playerId,
        sdp: { type: offer.type, sdp: offer.sdp },
      });
    } catch {
      // Non-fatal negotiation race
    } finally {
      graph.makingOffer = false;
    }
  }

  private scheduleIceRecovery(graph: PeerVoiceGraph): void {
    if (graph.iceRecoveryTimer !== null || graph.iceRestartAttempts >= 3) return;
    const delayMs = 1500 * (graph.iceRestartAttempts + 1);
    graph.iceRecoveryTimer = window.setTimeout(() => {
      graph.iceRecoveryTimer = null;
      if (!this.peers.has(graph.playerId)) return;
      if (graph.pc.connectionState === 'connected' || graph.pc.signalingState === 'closed') return;
      graph.iceRestartAttempts++;
      if (typeof graph.pc.restartIce === 'function') {
        graph.pc.restartIce();
      }
      void this.negotiatePeer(graph, true);
    }, delayMs);
  }

  private mountRemoteAudioGraph(graph: PeerVoiceGraph, stream: MediaStream): void {
    this.audio.unlock();
    this.ensureMasterBuses();
    const ctx = this.audio.getAudioContext();
    if (!ctx || !this.proxMasterGain || !this.radioMasterGain) return;

    if (!graph.hiddenAudioEl) {
      const el = document.createElement('audio');
      el.muted = true;
      el.autoplay = true;
      el.srcObject = stream;
      void el.play().catch(() => {});
      graph.hiddenAudioEl = el;
    }

    graph.sourceNode?.disconnect();
    const src = ctx.createMediaStreamSource(stream);
    graph.sourceNode = src;

    // --- Branch A: 3D Spatial Proximity Voice ---
    const proxFilter = ctx.createBiquadFilter();
    proxFilter.type = 'lowpass';
    proxFilter.frequency.value = 16000;

    const proxGain = ctx.createGain();
    proxGain.gain.value = 0;

    const proxPanner = ctx.createPanner();
    proxPanner.panningModel = 'HRTF';
    proxPanner.distanceModel = 'linear';
    proxPanner.refDistance = 1;
    proxPanner.maxDistance = 100;
    proxPanner.rolloffFactor = 0;

    const proxReverbSend = ctx.createGain();
    proxReverbSend.gain.value = 0.2;

    src.connect(proxFilter);
    proxFilter.connect(proxGain);
    proxGain.connect(proxPanner);
    proxPanner.connect(this.proxMasterGain);

    const reverb = this.audio.getReverbNode();
    if (reverb) {
      proxGain.connect(proxReverbSend);
      proxReverbSend.connect(reverb);
    }

    graph.proxFilter = proxFilter;
    graph.proxGain = proxGain;
    graph.proxPanner = proxPanner;
    graph.proxReverbSend = proxReverbSend;

    // --- Branch B: Walkie-Talkie Radio Voice ---
    const radioHp = ctx.createBiquadFilter();
    radioHp.type = 'highpass';
    radioHp.frequency.value = 380;

    const radioLp = ctx.createBiquadFilter();
    radioLp.type = 'lowpass';
    radioLp.frequency.value = 2600;
    radioLp.Q.value = 1.4;

    const radioShaper = ctx.createWaveShaper();
    radioShaper.curve = this.radioCurve;

    const radioGain = ctx.createGain();
    radioGain.gain.value = 0;

    src.connect(radioHp);
    radioHp.connect(radioLp);
    radioLp.connect(radioShaper);
    radioShaper.connect(radioGain);
    radioGain.connect(this.radioMasterGain);

    graph.radioHp = radioHp;
    graph.radioLp = radioLp;
    graph.radioShaper = radioShaper;
    graph.radioGain = radioGain;
  }

  async handleSignal(kind: 'rtc_offer' | 'rtc_answer' | 'rtc_ice', payload: RtcSignalPayload): Promise<void> {
    const fromId = payload.fromPlayerId;
    if (!fromId || !this.settings.voiceEnabled) return;

    let graph = this.peers.get(fromId);
    if (!graph && kind === 'rtc_offer' && this.localPlayerId) {
      const polite = this.localPlayerId < fromId;
      graph = this.createPeer(fromId, polite);
    }
    if (!graph || graph.pc.signalingState === 'closed') return;

    try {
      if (kind === 'rtc_offer' && payload.sdp) {
        const offerCollision = graph.makingOffer || graph.pc.signalingState !== 'stable';
        graph.ignoreOffer = !graph.polite && offerCollision;
        if (graph.ignoreOffer) return;

        await graph.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit));
        const answer = await graph.pc.createAnswer();
        await graph.pc.setLocalDescription(answer);
        this.callbacks.sendSignal('rtc_answer', {
          targetPlayerId: fromId,
          sdp: { type: answer.type, sdp: answer.sdp },
        });
      } else if (kind === 'rtc_answer' && payload.sdp) {
        if (graph.pc.signalingState === 'have-local-offer') {
          await graph.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp as RTCSessionDescriptionInit));
        }
      } else if (kind === 'rtc_ice' && payload.candidate) {
        if (!graph.ignoreOffer) {
          await graph.pc.addIceCandidate(new RTCIceCandidate(payload.candidate as RTCIceCandidateInit));
        }
      }
    } catch {
      // Non-fatal signaling race ignored cleanly
    }
  }

  private closePeer(playerId: string): void {
    const g = this.peers.get(playerId);
    if (!g) return;
    if (g.iceRecoveryTimer !== null) {
      clearTimeout(g.iceRecoveryTimer);
      g.iceRecoveryTimer = null;
    }
    try {
      g.sourceNode?.disconnect();
      g.proxFilter?.disconnect();
      g.proxGain?.disconnect();
      g.proxPanner?.disconnect();
      g.proxReverbSend?.disconnect();
      g.radioHp?.disconnect();
      g.radioLp?.disconnect();
      g.radioShaper?.disconnect();
      g.radioGain?.disconnect();
      if (g.hiddenAudioEl) {
        g.hiddenAudioEl.srcObject = null;
      }
      g.pc.close();
    } catch {
      // ignore
    }
    this.peers.delete(playerId);
  }

  closeAllPeers(): void {
    for (const id of [...this.peers.keys()]) {
      this.closePeer(id);
    }
    this.activeIncomingPeers = [];
  }

  shutdown(): void {
    this.stopMicrophone();
    this.closeAllPeers();
  }

  // -------------------------------------------------------------------------
  // Per-Frame Update: Live Input Analysis (VAD) + Separate TX Gating + Spatial DSP
  // -------------------------------------------------------------------------
  update(
    dt: number,
    listenerPos: Vec3,
    localAlive: boolean,
    huntActive: boolean,
    remotePlayers: RemotePlayerSnapshot[],
    closedDoorSegments: Array<{ x1: number; z1: number; x2: number; z2: number }>,
  ): void {
    this.huntActive = huntActive;
    this.localAlive = localAlive;
    const now = performance.now();

    // 1. Always-live input RMS analysis (independent of outgoing TX gate!)
    let rms = 0;
    if (this.localAnalyser && this.localStream) {
      this.localAnalyser.getFloatTimeDomainData(this.analyserBuf);
      let sumSq = 0;
      for (let i = 0; i < this.analyserBuf.length; i++) {
        sumSq += this.analyserBuf[i] * this.analyserBuf[i];
      }
      rms = Math.min(1, Math.sqrt(sumSq / this.analyserBuf.length) * 4.5);
    }
    this.currentInputLevel = rms;

    // 2. Compute outgoing transmission channel (strictly blocked during micTest, selfMute, or focusLoss!)
    const threshold = Math.max(0.03, (1 - this.settings.micSensitivity) * 0.22);
    let nextChannel: VoiceChannel = 'none';
    const canTransmit =
      this.settings.voiceEnabled &&
      !this.settings.selfMuted &&
      !this.focusMuted &&
      !this.micTestActive &&
      Boolean(this.localStream);

    if (canTransmit) {
      if (this.pttRadioHeld && localAlive) {
        nextChannel = 'radio';
      } else if (this.pttProxHeld) {
        nextChannel = 'proximity';
      } else if (this.settings.voiceMode === 'vad' && rms >= threshold) {
        nextChannel = 'proximity';
      }
    }

    this.activeChannel = nextChannel;
    const txOpen = nextChannel !== 'none';
    this.setTxGateImmediate(txOpen);

    this.isSpeaking = txOpen && (rms >= threshold * 0.65 || this.pttRadioHeld || this.pttProxHeld);

    if (
      nextChannel !== this.lastBroadcastChannel ||
      (this.isSpeaking && now - this.lastActivitySentMs >= 100)
    ) {
      this.lastBroadcastChannel = nextChannel;
      this.lastActivitySentMs = now;
      this.callbacks.sendVoiceActivity(nextChannel, Number(rms.toFixed(3)), this.isSpeaking);
    }

    // 3. Update peer audio routing (proximity vs walkie-talkie)
    const ctx = this.audio.getAudioContext();
    const t = ctx?.currentTime ?? 0;
    const incoming: Array<{ playerId: string; displayName: string; channel: VoiceChannel; muted: boolean }> = [];
    let anyIncomingRadio = false;

    for (const p of remotePlayers) {
      if (p.playerId === this.localPlayerId) continue;
      const g = this.peers.get(p.playerId);
      const isMuted = this.mutedPeers.has(p.playerId);
      const blockedByDeath = localAlive !== p.alive;

      const peerChan: VoiceChannel = !blockedByDeath ? (p.voiceChannel ?? 'none') : 'none';
      if (peerChan !== 'none' && !isMuted) {
        incoming.push({
          playerId: p.playerId,
          displayName: p.displayName,
          channel: peerChan,
          muted: isMuted,
        });
      }

      if (!g || !ctx || !g.proxGain || !g.proxPanner || !g.proxFilter || !g.radioGain) continue;

      if (!blockedByDeath && !isMuted) {
        if (peerChan === 'radio' && g.lastChannel !== 'radio') {
          this.audio.playRadioClick(true, huntActive);
        } else if (peerChan !== 'radio' && g.lastChannel === 'radio') {
          this.audio.playRadioClick(false, huntActive);
        }
      }
      g.lastChannel = peerChan;

      if (blockedByDeath || isMuted || !this.settings.voiceEnabled) {
        g.proxGain.gain.setTargetAtTime(0, t, 0.03);
        g.radioGain.gain.setTargetAtTime(0, t, 0.03);
        continue;
      }

      if (peerChan === 'radio') {
        anyIncomingRadio = true;
        g.proxGain.gain.setTargetAtTime(0, t, 0.025);
        const huntFlutter = huntActive
          ? 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(now * 0.037 + p.pos.x))
          : 1.0;
        g.radioGain.gain.setTargetAtTime(huntFlutter, t, 0.03);
        if (g.radioLp) {
          g.radioLp.frequency.setTargetAtTime(huntActive ? 1450 : 2600, t, 0.05);
        }
      } else {
        g.radioGain.gain.setTargetAtTime(0, t, 0.025);
        const dx = p.pos.x - listenerPos.x;
        const dy = (p.pos.y + 1.55) - listenerPos.y;
        const dz = p.pos.z - listenerPos.z;
        const dist = Math.hypot(dx, dy, dz);
        g.lastDistance = dist;

        const atten = computeProximityAttenuation(dist, this.distanceParams);
        const occluded = this.audio.isPathOccluded(listenerPos, p.pos, closedDoorSegments);
        g.lastOccluded = occluded;

        const finalProxGain = atten * (occluded ? 0.42 : 1.0);
        g.proxGain.gain.setTargetAtTime(finalProxGain, t, 0.04);
        g.proxFilter.frequency.setTargetAtTime(occluded ? 820 : 15000, t, 0.05);

        if (g.proxPanner.positionX) {
          g.proxPanner.positionX.setTargetAtTime(p.pos.x, t, 0.04);
          g.proxPanner.positionY.setTargetAtTime(p.pos.y + 1.55, t, 0.04);
          g.proxPanner.positionZ.setTargetAtTime(p.pos.z, t, 0.04);
        } else {
          g.proxPanner.setPosition(p.pos.x, p.pos.y + 1.55, p.pos.z);
        }

        if (g.proxReverbSend) {
          const reverbAmt =
            this.audio.getCurrentReverbType() === 'tile'
              ? 0.34
              : this.audio.getCurrentReverbType() === 'wood'
                ? 0.22
                : 0.06;
          g.proxReverbSend.gain.setTargetAtTime(reverbAmt, t, 0.08);
        }
      }
    }

    if (anyIncomingRadio || nextChannel === 'radio') {
      this.radioStaticTimer -= dt;
      if (this.radioStaticTimer <= 0) {
        this.radioStaticTimer = huntActive ? 0.16 : 0.32;
        this.audio.playWalkieStaticPulse(huntActive);
      }
    }

    this.activeIncomingPeers = incoming;
  }

  getDebugSnapshot(): Record<string, unknown> {
    const peerStats: Record<string, unknown> = {};
    for (const [id, g] of this.peers.entries()) {
      peerStats[id] = {
        connectionState: g.connectionState,
        hasRemoteStream: Boolean(g.remoteStream),
        lastChannel: g.lastChannel,
        lastDistance: Number(g.lastDistance.toFixed(2)),
        lastOccluded: g.lastOccluded,
        proxGain: Number((g.proxGain?.gain.value ?? 0).toFixed(3)),
        radioGain: Number((g.radioGain?.gain.value ?? 0).toFixed(3)),
        proxCutoffHz: Math.round(g.proxFilter?.frequency.value ?? 15000),
        muted: this.mutedPeers.has(id),
      };
    }
    return {
      micPermission: this.micPermission,
      activeChannel: this.activeChannel,
      currentInputLevel: Number(this.currentInputLevel.toFixed(3)),
      isSpeaking: this.isSpeaking,
      txGateOpen: Boolean((this.txGateGain?.gain.value ?? 0) > 0.5),
      micTestActive: this.micTestActive,
      focusMuted: this.focusMuted,
      selfMuted: this.settings.selfMuted,
      voiceMode: this.settings.voiceMode,
      peerCount: this.peers.size,
      peers: peerStats,
    };
  }
}
