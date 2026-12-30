import { t } from '../core/i18n';
import { applyQualityPreset } from '../core/settings';
import { DIFFICULTY_LIST } from '../data/difficulties';
import { GHOSTS } from '../data/ghosts';
import type {
  ContractDef,
  DifficultyId,
  FpsLimit,
  GameSettings,
  InvestigationResult,
  Language,
  MobileControlsMode,
  ProgressionData,
  QualityPreset,
} from '../core/types';

export function renderMainMenu(opts: {
  lang: Language;
  progression: ProgressionData;
  onPlay: () => void;
  onMultiplayer: () => void;
  onEquipment: () => void;
  onJournal: () => void;
  onSettings: () => void;
  onQuit: () => void;
  onLanguage: (lang: Language) => void;
}): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'menu-screen';
  wrap.innerHTML = `
    <div class="menu-lang-switch">
      <button class="pill-btn ${opts.lang === 'en' ? 'active' : ''}" id="lang-en">EN</button>
      <button class="pill-btn ${opts.lang === 'ms' ? 'active' : ''}" id="lang-ms">BM</button>
    </div>
    <div class="ui-interactive menu-col">
      <div class="brand-eyebrow">${t('subtitle', opts.lang)}</div>
      <h1 class="brand-title">${t('title', opts.lang)}</h1>
      <div class="brand-rule"></div>
      <nav class="menu-nav" aria-label="Main Menu">
        <button class="menu-btn primary" id="btn-play">${t('menu_play', opts.lang)}</button>
        <button class="menu-btn" id="btn-multiplayer">${t('menu_multiplayer', opts.lang)}<span class="btn-tag">PHASE 2</span></button>
        <button class="menu-btn" id="btn-equipment">${t('menu_equipment', opts.lang)}</button>
        <button class="menu-btn" id="btn-journal">${t('menu_journal', opts.lang)}</button>
        <button class="menu-btn" id="btn-settings">${t('menu_settings', opts.lang)}</button>
        <button class="menu-btn" id="btn-quit">${t('menu_quit', opts.lang)}</button>
      </nav>
      <div class="profile-strip">
        <span>RM <strong>${opts.progression.moneyRM}</strong></span>
        <span>XP <strong>${opts.progression.xp}</strong></span>
        <span>CASES <strong>${opts.progression.completedCases}</strong></span>
      </div>
    </div>
    <div class="menu-meta">
      <div>${t('phase1_tag', opts.lang)}</div>
      <div style="margin-top:4px;">RUMAH TERBIAR · SABAH</div>
    </div>
  `;

  wrap.querySelector('#lang-en')!.addEventListener('click', () => opts.onLanguage('en'));
  wrap.querySelector('#lang-ms')!.addEventListener('click', () => opts.onLanguage('ms'));
  wrap.querySelector('#btn-play')!.addEventListener('click', opts.onPlay);
  wrap.querySelector('#btn-multiplayer')!.addEventListener('click', opts.onMultiplayer);
  wrap.querySelector('#btn-equipment')!.addEventListener('click', opts.onEquipment);
  wrap.querySelector('#btn-journal')!.addEventListener('click', opts.onJournal);
  wrap.querySelector('#btn-settings')!.addEventListener('click', opts.onSettings);
  wrap.querySelector('#btn-quit')!.addEventListener('click', opts.onQuit);

  return wrap;
}

export function renderContractPanel(opts: {
  lang: Language;
  contract: ContractDef;
  onSelectDifficulty: (id: DifficultyId) => void;
  onDeploy: () => void;
  onBack: () => void;
}): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'overlay-panel ui-interactive';
  const c = opts.contract;
  const frame = document.createElement('div');
  frame.className = 'dossier-frame';
  frame.innerHTML = `
    <div class="panel-header">
      <div>
        <div class="panel-eyebrow">${c.caseNumber} · ${opts.lang === 'ms' ? c.weatherLabelMs : c.weatherLabelEn}</div>
        <h2>${t('contract_header', opts.lang)}</h2>
      </div>
      <button class="action-btn ghost" id="contract-back-btn">${t('back', opts.lang)}</button>
    </div>
    <div class="grid-2">
      <div>
        <div class="section-label">${opts.lang === 'ms' ? c.locationMs : c.locationEn}</div>
        <p style="font-size:14px;color:var(--ash);margin-bottom:14px;line-height:1.6;">
          ${opts.lang === 'ms' ? c.incidentMs : c.incidentEn}
        </p>
        <ul class="report-list">
          ${(opts.lang === 'ms' ? c.reportsMs : c.reportsEn).map((r) => `<li>${r}</li>`).join('')}
        </ul>
        <div class="section-label" style="margin-top:20px;">${t('optional_objectives', opts.lang)}</div>
        <ul class="report-list">
          ${c.optionalObjectives
            .map(
              (o) =>
                `<li>${opts.lang === 'ms' ? o.labelMs : o.labelEn} <span style="color:var(--moss);font-family:var(--font-mono);font-size:10px;">(+RM${o.rewardRM})</span></li>`,
            )
            .join('')}
        </ul>
      </div>
      <div>
        <div class="section-label">${t('select_difficulty', opts.lang)}</div>
        <div class="diff-row" id="diff-list"></div>
      </div>
    </div>
    <div class="footer-actions">
      <button class="action-btn ghost" id="contract-back-btn-2">${t('back', opts.lang)}</button>
      <button class="action-btn blood" id="contract-deploy-btn">${t('start_investigation', opts.lang)}</button>
    </div>
  `;

  const diffList = frame.querySelector('#diff-list')!;
  for (const d of DIFFICULTY_LIST) {
    const btn = document.createElement('button');
    btn.className = `diff-item ${c.difficultyId === d.id ? 'selected' : ''}`;
    btn.dataset.diffId = d.id;
    btn.disabled = !d.enabledInPhase1;
    btn.innerHTML = `
      <div class="diff-top">
        <span>${opts.lang === 'ms' ? d.nameMs : d.nameEn}</span>
        <span style="font-family:var(--font-mono);font-size:11px;color:var(--moss);">${d.rewardMultiplier}×</span>
      </div>
      <div class="diff-desc">${opts.lang === 'ms' ? d.descMs : d.descEn}</div>
    `;
    if (d.enabledInPhase1) {
      btn.addEventListener('click', () => opts.onSelectDifficulty(d.id));
    }
    diffList.appendChild(btn);
  }

  frame.querySelector('#contract-back-btn')!.addEventListener('click', opts.onBack);
  frame.querySelector('#contract-back-btn-2')!.addEventListener('click', opts.onBack);
  frame.querySelector('#contract-deploy-btn')!.addEventListener('click', opts.onDeploy);

  wrap.appendChild(frame);
  return wrap;
}

export function renderEquipmentPanel(opts: { lang: Language; onBack: () => void }): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'overlay-panel ui-interactive';
  const frame = document.createElement('div');
  frame.className = 'dossier-frame';
  frame.innerHTML = `
    <div class="panel-header">
      <div>
        <div class="panel-eyebrow">${t('phase1_tag', opts.lang)}</div>
        <h2>${t('menu_equipment', opts.lang)}</h2>
      </div>
      <button class="action-btn ghost" id="eq-back">${t('back', opts.lang)}</button>
    </div>
    <div class="grid-3">
      <div class="equipment-card">
        <div class="panel-eyebrow">SLOT 1 · ACTIVE</div>
        <h3 style="font-family:var(--font-serif);letter-spacing:0.12em;margin:4px 0 8px;">${t('eq_emf', opts.lang)}</h3>
        <p style="font-size:12px;color:var(--ash-dim);">Compact 13.5 cm 5-LED electromagnetic reader with backlit LCD bar display. Level 5 spikes correlate directly with real paranormal interactions.</p>
      </div>
      <div class="equipment-card">
        <div class="panel-eyebrow">SLOT 2 · ACTIVE</div>
        <h3 style="font-family:var(--font-serif);letter-spacing:0.12em;margin:4px 0 8px;">${t('eq_thermo', opts.lang)}</h3>
        <p style="font-size:12px;color:var(--ash-dim);">Compact digital infrared probe displaying room temperature in °C. Freezing entities drop ambient air below 0°C.</p>
      </div>
      <div class="equipment-card">
        <div class="panel-eyebrow">SLOT 3 · ACTIVE</div>
        <h3 style="font-family:var(--font-serif);letter-spacing:0.12em;margin:4px 0 8px;">${t('eq_radio', opts.lang)}</h3>
        <p style="font-size:12px;color:var(--ash-dim);">Compact band-sweeping transceiver. Activate inside active rooms to listen for distorted RX bursts confirming Spirit Radio signatures.</p>
      </div>
    </div>
    <div class="section-label" style="margin-top:26px;">${t('planned_phase2', opts.lang)}</div>
    <div class="grid-3">
      <div class="equipment-card planned"><div class="panel-eyebrow">UPCOMING</div><div>Night Vision Camera</div></div>
      <div class="equipment-card planned"><div class="panel-eyebrow">UPCOMING</div><div>Motion Sensor</div></div>
      <div class="equipment-card planned"><div class="panel-eyebrow">UPCOMING</div><div>Audio Recorder &amp; Camera</div></div>
    </div>
  `;
  frame.querySelector('#eq-back')!.addEventListener('click', opts.onBack);
  wrap.appendChild(frame);
  return wrap;
}

function presetOptions(selected: QualityPreset, lang: Language): string {
  const entries: Array<{ id: QualityPreset; label: string }> = [
    { id: 'mobile_perf', label: t('preset_mobile_perf', lang) },
    { id: 'low', label: 'LOW' },
    { id: 'medium', label: 'MEDIUM' },
    { id: 'high', label: 'HIGH' },
    { id: 'ultra', label: 'ULTRA' },
  ];
  return entries
    .map((q) => `<option value="${q.id}" ${selected === q.id ? 'selected' : ''}>${q.label}</option>`)
    .join('');
}

function qualityOptions(selected: QualityPreset): string {
  const normalized = selected === 'mobile_perf' ? 'low' : selected;
  return (['low', 'medium', 'high', 'ultra'] as QualityPreset[])
    .map((q) => `<option value="${q}" ${normalized === q ? 'selected' : ''}>${q.toUpperCase()}</option>`)
    .join('');
}

export interface VoiceSettingsContext {
  permission: string;
  error: string;
  devices: MediaDeviceInfo[];
  micTestActive: boolean;
  inputLevel: number;
  peers: Array<{ playerId: string; displayName: string; muted: boolean }>;
  onRequestMic: () => void;
  onToggleMicTest: () => void;
  onTogglePeerMute: (playerId: string) => void;
}

export function renderSettingsPanel(opts: {
  settings: GameSettings;
  voiceCtx?: VoiceSettingsContext;
  onChange: (next: GameSettings) => void;
  onBack: () => void;
}): HTMLDivElement {
  const s = opts.settings;
  const lang = s.language;
  const vc = opts.voiceCtx;
  const wrap = document.createElement('div');
  wrap.className = 'overlay-panel ui-interactive';
  const frame = document.createElement('div');
  frame.className = 'dossier-frame settings-frame';
  const devOpts =
    vc && vc.devices.length > 0
      ? `<option value="">System Default Microphone</option>` +
        vc.devices
          .map(
            (d, i) =>
              `<option value="${d.deviceId}" ${s.micDeviceId === d.deviceId ? 'selected' : ''}>${d.label || `Microphone ${i + 1}`}</option>`,
          )
          .join('')
      : `<option value="">System Default Microphone</option>`;
  const peerRows =
    vc && vc.peers.length > 0
      ? vc.peers
          .map(
            (p) => `
          <div class="voice-peer-row">
            <span>${p.displayName}</span>
            <button type="button" class="action-btn ghost voice-mute-peer" data-pid="${p.playerId}" style="padding:4px 10px;font-size:11px;">
              ${p.muted ? 'UNMUTE' : 'MUTE'}
            </button>
          </div>`,
          )
          .join('')
      : `<div class="muted" style="font-size:11px;">No teammates in room.</div>`;
  const permLabel = vc
    ? vc.permission === 'granted'
      ? 'MIC READY'
      : vc.permission === 'denied'
        ? 'PERMISSION DENIED'
        : vc.permission === 'unavailable'
          ? 'UNAVAILABLE'
          : vc.permission === 'prompting'
            ? 'REQUESTING...'
            : 'NOT ENABLED'
    : 'NOT ENABLED';
  frame.innerHTML = `
    <div class="panel-header">
      <div>
        <div class="panel-eyebrow">SYSTEM · ${t('phase1_tag', lang)}</div>
        <h2>${t('settings_title', lang)}</h2>
      </div>
      <button class="action-btn ghost" id="set-back">${t('back', lang)}</button>
    </div>
    <div class="section-label">GRAPHICS &amp; PERFORMANCE</div>
    <div class="settings-grid">
      <div class="setting-row">
        <label>${t('graphics_quality', lang)}</label>
        <select id="s-quality">${presetOptions(s.quality, lang)}</select>
      </div>
      <div class="setting-row">
        <label>${t('fps_limit', lang)}</label>
        <select id="s-fpslimit">
          <option value="30" ${s.fpsLimit === 30 ? 'selected' : ''}>30 FPS (Battery / Mobile)</option>
          <option value="45" ${s.fpsLimit === 45 ? 'selected' : ''}>45 FPS (Balanced)</option>
          <option value="60" ${s.fpsLimit === 60 ? 'selected' : ''}>60 FPS (Desktop Target)</option>
        </select>
      </div>
      <div class="setting-row">
        <label><span>${t('resolution_scale', lang)}</span><span>${Math.round(s.resolutionScale * 100)}%</span></label>
        <input id="s-res" type="range" min="0.5" max="1.0" step="0.05" value="${s.resolutionScale}" />
      </div>
      <div class="setting-row">
        <label><span>${t('fov_label', lang)}</span><span>${Math.round(s.fov)}°</span></label>
        <input id="s-fov" type="range" min="58" max="90" step="1" value="${s.fov}" />
      </div>
      <div class="setting-row">
        <label><span>${t('brightness_label', lang)}</span><span>${Math.round(s.brightness * 100)}%</span></label>
        <input id="s-bright" type="range" min="0.7" max="1.6" step="0.05" value="${s.brightness}" />
      </div>
      <div class="setting-row">
        <label>${t('shadow_quality', lang)}</label>
        <select id="s-shadow">${qualityOptions(s.shadowQuality)}</select>
      </div>
      <div class="setting-row">
        <label>${t('texture_quality', lang)}</label>
        <select id="s-texture">${qualityOptions(s.textureQuality)}</select>
      </div>
      <div class="setting-row">
        <label>${t('fog_quality', lang)}</label>
        <select id="s-fog">${qualityOptions(s.fogQuality)}</select>
      </div>
      <div class="setting-row">
        <label>${t('vegetation_density', lang)}</label>
        <select id="s-veg">${qualityOptions(s.vegetationDensity)}</select>
      </div>
      <div class="setting-row">
        <label>${t('particle_quality', lang)}</label>
        <select id="s-part">${qualityOptions(s.particleQuality)}</select>
      </div>
    </div>
    <div style="margin-top:14px;">
      <label class="toggle-line"><span>${t('anti_aliasing', lang)}</span><input id="s-aa" type="checkbox" ${s.antiAliasing ? 'checked' : ''} /></label>
      <label class="toggle-line"><span>${t('post_processing', lang)}</span><input id="s-pp" type="checkbox" ${s.postProcessing ? 'checked' : ''} /></label>
      <label class="toggle-line"><span>${t('show_fps', lang)}</span><input id="s-fps" type="checkbox" ${s.showFps ? 'checked' : ''} /></label>
    </div>

    <div class="section-label" style="margin-top:22px;">CONTROLS, MOBILE &amp; AUDIO</div>
    <div class="settings-grid">
      <div class="setting-row">
        <label>${t('language_label', lang)}</label>
        <select id="s-lang">
          <option value="en" ${s.language === 'en' ? 'selected' : ''}>English</option>
          <option value="ms" ${s.language === 'ms' ? 'selected' : ''}>Bahasa Melayu (Sabah)</option>
        </select>
      </div>
      <div class="setting-row">
        <label>${t('mobile_controls', lang)}</label>
        <select id="s-mobmode">
          <option value="auto" ${s.mobileControlsMode === 'auto' ? 'selected' : ''}>Auto Detect</option>
          <option value="on" ${s.mobileControlsMode === 'on' ? 'selected' : ''}>Always On</option>
          <option value="off" ${s.mobileControlsMode === 'off' ? 'selected' : ''}>Off (Desktop)</option>
        </select>
      </div>
      <div class="setting-row">
        <label><span>${t('mouse_sensitivity', lang)}</span><span>${s.mouseSensitivity.toFixed(1)}×</span></label>
        <input id="s-sens" type="range" min="0.4" max="2.2" step="0.1" value="${s.mouseSensitivity}" />
      </div>
      <div class="setting-row">
        <label><span>${t('touch_sensitivity', lang)}</span><span>${s.touchSensitivity.toFixed(1)}×</span></label>
        <input id="s-tsens" type="range" min="0.4" max="2.2" step="0.1" value="${s.touchSensitivity}" />
      </div>
      <div class="setting-row">
        <label><span>${t('touch_size', lang)}</span><span>${Math.round(s.touchControlSize * 100)}%</span></label>
        <input id="s-tsize" type="range" min="0.75" max="1.35" step="0.05" value="${s.touchControlSize}" />
      </div>
      <div class="setting-row">
        <label><span>${t('touch_opacity', lang)}</span><span>${Math.round(s.touchControlOpacity * 100)}%</span></label>
        <input id="s-topac" type="range" min="0.35" max="1.0" step="0.05" value="${s.touchControlOpacity}" />
      </div>
      <div class="setting-row">
        <label><span>${t('master_volume', lang)}</span><span>${Math.round(s.masterVolume * 100)}%</span></label>
        <input id="s-vol" type="range" min="0" max="1" step="0.05" value="${s.masterVolume}" />
      </div>
      <div class="setting-row">
        <label><span>${t('ambient_volume', lang)}</span><span>${Math.round(s.ambientVolume * 100)}%</span></label>
        <input id="s-amb" type="range" min="0" max="1" step="0.05" value="${s.ambientVolume}" />
      </div>
    </div>
    <div style="margin-top:12px;">
      <label class="toggle-line"><span>${t('left_handed', lang)}</span><input id="s-left" type="checkbox" ${s.leftHanded ? 'checked' : ''} /></label>
      <label class="toggle-line"><span>${t('subtitles', lang)}</span><input id="s-sub" type="checkbox" ${s.subtitles ? 'checked' : ''} /></label>
    </div>

    <div class="section-label" style="margin-top:22px;">VOICE COMMUNICATION (PROXIMITY &amp; WALKIE-TALKIE)</div>
    <div style="margin-bottom:10px;">
      <label class="toggle-line"><span>Enable Voice Chat (WebRTC)</span><input id="s-venabled" type="checkbox" ${s.voiceEnabled ? 'checked' : ''} /></label>
      <label class="toggle-line"><span>Self-Mute Microphone</span><input id="s-vmute" type="checkbox" ${s.selfMuted ? 'checked' : ''} /></label>
    </div>
    <div class="settings-grid">
      <div class="setting-row">
        <label>Transmission Mode</label>
        <select id="s-vmode">
          <option value="ptt" ${s.voiceMode === 'ptt' ? 'selected' : ''}>Push-to-Talk (V: Local · B: Radio)</option>
          <option value="vad" ${s.voiceMode === 'vad' ? 'selected' : ''}>Voice Activation (VAD · B: Radio)</option>
        </select>
      </div>
      <div class="setting-row">
        <label>Microphone Input</label>
        <select id="s-vdev">${devOpts}</select>
      </div>
      <div class="setting-row">
        <label><span>Mic Sensitivity</span><span>${Math.round(s.micSensitivity * 100)}%</span></label>
        <input id="s-vsens" type="range" min="0.05" max="0.95" step="0.05" value="${s.micSensitivity}" />
      </div>
      <div class="setting-row">
        <label><span>Proximity Voice Volume</span><span>${Math.round(s.proximityVolume * 100)}%</span></label>
        <input id="s-vprox" type="range" min="0" max="1.5" step="0.05" value="${s.proximityVolume}" />
      </div>
      <div class="setting-row">
        <label><span>Walkie-Talkie Volume</span><span>${Math.round(s.radioVolume * 100)}%</span></label>
        <input id="s-vradio" type="range" min="0" max="1.5" step="0.05" value="${s.radioVolume}" />
      </div>
      <div class="setting-row">
        <label><span>Input Level Meter</span><span id="s-vperm">${permLabel}</span></label>
        <div class="voice-meter-track"><div class="voice-meter-fill" id="s-vmeter" style="width:${Math.round((vc?.inputLevel ?? 0) * 100)}%"></div></div>
      </div>
    </div>
    <div class="voice-actions-row">
      <button type="button" class="action-btn ghost" id="s-vmic-enable">ENABLE MICROPHONE</button>
      <button type="button" class="action-btn ghost" id="s-vmic-test">${vc?.micTestActive ? 'STOP MIC TEST' : 'TEST MICROPHONE'}</button>
    </div>
    ${vc?.error ? `<div class="voice-error-banner">${vc.error}</div>` : ''}
    <div class="voice-peers-box">
      <div class="panel-eyebrow" style="margin-bottom:6px;">TEAMMATE MUTE CONTROLS</div>
      ${peerRows}
    </div>
  `;

  const apply = (patch: Partial<GameSettings>) => opts.onChange({ ...s, ...patch });
  frame.querySelector('#set-back')!.addEventListener('click', opts.onBack);
  frame.querySelector('#s-quality')!.addEventListener('change', (e) => {
    const q = (e.target as HTMLSelectElement).value as QualityPreset;
    opts.onChange(applyQualityPreset(s, q));
  });
  frame.querySelector('#s-fpslimit')!.addEventListener('change', (e) =>
    apply({ fpsLimit: Number((e.target as HTMLSelectElement).value) as FpsLimit }),
  );
  frame.querySelector('#s-res')!.addEventListener('input', (e) =>
    apply({ resolutionScale: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-fov')!.addEventListener('input', (e) =>
    apply({ fov: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-bright')!.addEventListener('input', (e) =>
    apply({ brightness: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-shadow')!.addEventListener('change', (e) =>
    apply({ shadowQuality: (e.target as HTMLSelectElement).value as QualityPreset }),
  );
  frame.querySelector('#s-texture')!.addEventListener('change', (e) =>
    apply({ textureQuality: (e.target as HTMLSelectElement).value as QualityPreset }),
  );
  frame.querySelector('#s-fog')!.addEventListener('change', (e) =>
    apply({ fogQuality: (e.target as HTMLSelectElement).value as QualityPreset }),
  );
  frame.querySelector('#s-veg')!.addEventListener('change', (e) =>
    apply({ vegetationDensity: (e.target as HTMLSelectElement).value as QualityPreset }),
  );
  frame.querySelector('#s-part')!.addEventListener('change', (e) =>
    apply({ particleQuality: (e.target as HTMLSelectElement).value as QualityPreset }),
  );
  frame.querySelector('#s-aa')!.addEventListener('change', (e) =>
    apply({ antiAliasing: (e.target as HTMLInputElement).checked }),
  );
  frame.querySelector('#s-pp')!.addEventListener('change', (e) =>
    apply({ postProcessing: (e.target as HTMLInputElement).checked }),
  );
  frame.querySelector('#s-fps')!.addEventListener('change', (e) =>
    apply({ showFps: (e.target as HTMLInputElement).checked }),
  );
  frame.querySelector('#s-lang')!.addEventListener('change', (e) =>
    apply({ language: (e.target as HTMLSelectElement).value as Language }),
  );
  frame.querySelector('#s-mobmode')!.addEventListener('change', (e) =>
    apply({ mobileControlsMode: (e.target as HTMLSelectElement).value as MobileControlsMode }),
  );
  frame.querySelector('#s-sens')!.addEventListener('input', (e) =>
    apply({ mouseSensitivity: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-tsens')!.addEventListener('input', (e) =>
    apply({ touchSensitivity: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-tsize')!.addEventListener('input', (e) =>
    apply({ touchControlSize: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-topac')!.addEventListener('input', (e) =>
    apply({ touchControlOpacity: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-vol')!.addEventListener('input', (e) =>
    apply({ masterVolume: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-amb')!.addEventListener('input', (e) =>
    apply({ ambientVolume: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-left')!.addEventListener('change', (e) =>
    apply({ leftHanded: (e.target as HTMLInputElement).checked }),
  );
  frame.querySelector('#s-sub')!.addEventListener('change', (e) =>
    apply({ subtitles: (e.target as HTMLInputElement).checked }),
  );
  frame.querySelector('#s-venabled')!.addEventListener('change', (e) =>
    apply({ voiceEnabled: (e.target as HTMLInputElement).checked }),
  );
  frame.querySelector('#s-vmute')!.addEventListener('change', (e) =>
    apply({ selfMuted: (e.target as HTMLInputElement).checked }),
  );
  frame.querySelector('#s-vmode')!.addEventListener('change', (e) =>
    apply({ voiceMode: (e.target as HTMLSelectElement).value as 'ptt' | 'vad' }),
  );
  frame.querySelector('#s-vdev')!.addEventListener('change', (e) =>
    apply({ micDeviceId: (e.target as HTMLSelectElement).value }),
  );
  frame.querySelector('#s-vsens')!.addEventListener('input', (e) =>
    apply({ micSensitivity: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-vprox')!.addEventListener('input', (e) =>
    apply({ proximityVolume: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-vradio')!.addEventListener('input', (e) =>
    apply({ radioVolume: Number((e.target as HTMLInputElement).value) }),
  );
  frame.querySelector('#s-vmic-enable')?.addEventListener('click', () => vc?.onRequestMic());
  frame.querySelector('#s-vmic-test')?.addEventListener('click', () => vc?.onToggleMicTest());
  frame.querySelectorAll<HTMLButtonElement>('.voice-mute-peer').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.pid;
      if (pid) vc?.onTogglePeerMute(pid);
    });
  });

  wrap.appendChild(frame);
  return wrap;
}

export function renderPausePanel(opts: {
  lang: Language;
  onResume: () => void;
  onJournal: () => void;
  onSettings: () => void;
  onQuitToMenu: () => void;
}): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'overlay-panel ui-interactive';
  const frame = document.createElement('div');
  frame.className = 'dossier-frame compact';
  frame.style.maxWidth = '380px';
  frame.innerHTML = `
    <div class="panel-header">
      <div>
        <div class="panel-eyebrow">PENUNGGU</div>
        <h2>PAUSED</h2>
      </div>
    </div>
    <div class="menu-nav" style="max-width:none;">
      <button class="action-btn" id="p-resume">${t('resume', opts.lang)}</button>
      <button class="action-btn ghost" id="p-journal">${t('menu_journal', opts.lang)}</button>
      <button class="action-btn ghost" id="p-settings">${t('menu_settings', opts.lang)}</button>
      <button class="action-btn blood" id="p-menu">${t('return_menu', opts.lang)}</button>
    </div>
  `;
  frame.querySelector('#p-resume')!.addEventListener('click', opts.onResume);
  frame.querySelector('#p-journal')!.addEventListener('click', opts.onJournal);
  frame.querySelector('#p-settings')!.addEventListener('click', opts.onSettings);
  frame.querySelector('#p-menu')!.addEventListener('click', opts.onQuitToMenu);
  wrap.appendChild(frame);
  return wrap;
}

export function renderResultsPanel(opts: {
  lang: Language;
  result: InvestigationResult;
  onPlayAgain: () => void;
  onMenu: () => void;
}): HTMLDivElement {
  const r = opts.result;
  const wrap = document.createElement('div');
  wrap.className = 'overlay-panel ui-interactive';
  const frame = document.createElement('div');
  frame.className = 'dossier-frame';
  const guessName = r.selectedGuess ? GHOSTS[r.selectedGuess].name : t('no_guess', opts.lang);
  const titleText = !r.survived
    ? t('deceased_title', opts.lang)
    : t('survived_title', opts.lang);
  const statusColor = r.correctGhost ? 'var(--moss)' : 'var(--blood-bright)';

  frame.innerHTML = `
    <div class="panel-header">
      <div>
        <div class="panel-eyebrow" style="color:${statusColor};">
          ${r.contract.caseNumber} · ${r.correctGhost ? t('correct_label', opts.lang) : t('incorrect_label', opts.lang)}
        </div>
        <h2>${titleText}</h2>
      </div>
      <div style="font-family:var(--font-mono);font-size:12px;color:var(--ash-dim);">
        ${Math.floor(r.durationSec / 60)}m ${Math.floor(r.durationSec % 60)}s
      </div>
    </div>
    <div class="result-grid">
      <img class="dossier-plate" src="${r.actualGhost.dossierImage}" alt="${r.actualGhost.name} archival plate" />
      <div>
        <div class="section-label">${t('true_entity', opts.lang)}</div>
        <h3 style="font-family:var(--font-serif);font-size:32px;letter-spacing:0.18em;color:var(--ash);margin-bottom:4px;">
          ${r.actualGhost.name}
        </h3>
        <div style="font-family:var(--font-mono);font-size:11px;color:var(--moss);margin-bottom:14px;">
          ${t('personality_label', opts.lang)}: ${opts.lang === 'ms' ? r.actualPersonality.nameMs : r.actualPersonality.nameEn}
        </div>
        <p style="font-size:13px;color:var(--ash-dim);margin-bottom:16px;line-height:1.6;">
          ${opts.lang === 'ms' ? r.actualGhost.folkloreNoteMs : r.actualGhost.folkloreNoteEn}
        </p>
        <div class="stat-strip">
          <div class="stat-box">
            <div class="k">${t('your_guess', opts.lang)}</div>
            <div class="v" style="font-size:16px;color:${r.correctGhost ? 'var(--ash)' : 'var(--blood-bright)'};">${guessName}</div>
          </div>
          <div class="stat-box">
            <div class="k">${t('reward_label', opts.lang)}</div>
            <div class="v">RM ${r.rewardRM}</div>
          </div>
          <div class="stat-box">
            <div class="k">XP</div>
            <div class="v">+${r.rewardXP}</div>
          </div>
        </div>
        <div class="section-label">ACTIVE EVIDENCE SIGNATURE</div>
        <div class="ghost-ev-tags" style="margin-bottom:16px;">
          ${r.activeEvidences.map((e) => `<span class="ghost-ev-tag">${t(`ev_${e}` as const, opts.lang)}</span>`).join('')}
        </div>
        <p style="font-size:12px;color:var(--ash-faint);">
          ${opts.lang === 'ms' ? r.penaltiesNoteMs : r.penaltiesNoteEn}
        </p>
      </div>
    </div>
    <div class="footer-actions">
      <button class="action-btn ghost" id="res-menu">${t('return_menu', opts.lang)}</button>
      <button class="action-btn blood" id="res-again">${t('play_again', opts.lang)}</button>
    </div>
  `;

  frame.querySelector('#res-menu')!.addEventListener('click', opts.onMenu);
  frame.querySelector('#res-again')!.addEventListener('click', opts.onPlayAgain);
  wrap.appendChild(frame);
  return wrap;
}

export function renderSimpleInfoPanel(opts: {
  eyebrow: string;
  title: string;
  body: string;
  backLabel: string;
  onBack: () => void;
}): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'overlay-panel ui-interactive';
  const frame = document.createElement('div');
  frame.className = 'dossier-frame compact';
  frame.innerHTML = `
    <div class="panel-header">
      <div>
        <div class="panel-eyebrow">${opts.eyebrow}</div>
        <h2>${opts.title}</h2>
      </div>
    </div>
    <p style="font-size:14px;color:var(--ash-dim);line-height:1.7;">${opts.body}</p>
    <div class="footer-actions">
      <button class="action-btn ghost" id="info-back">${opts.backLabel}</button>
    </div>
  `;
  frame.querySelector('#info-back')!.addEventListener('click', opts.onBack);
  wrap.appendChild(frame);
  return wrap;
}
