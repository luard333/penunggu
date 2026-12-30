import { formatTimeMMSS } from '../core/math';
import { t } from '../core/i18n';
import { DIFFICULTIES } from '../data/difficulties';
import { GHOSTS } from '../data/ghosts';
import type { DifficultyId, EquipmentId, Language } from '../core/types';
import type { ConnectionStatus } from '../net/multiplayerClient';
import {
  AVATAR_IDS,
  AVATAR_META,
  type AvatarId,
  type LobbyRoomState,
  type MultiplayerMissionResult,
  type PublicRoomSummary,
} from '../net/protocol';

export function renderMultiplayerLobbyPanel(opts: {
  lang: Language;
  status: ConnectionStatus;
  statusDetail: string;
  serverUrl: string;
  displayName: string;
  selectedAvatar: AvatarId;
  selectedDifficulty: DifficultyId;
  isPublic: boolean;
  roomCodeInput: string;
  errorMessage: string | null;
  copiedToast: boolean;
  playerId: string | null;
  lobby: LobbyRoomState | null;
  publicRooms: PublicRoomSummary[];
  onConnectServer: (url: string) => void;
  onChangeName: (name: string) => void;
  onSelectAvatar: (avatar: AvatarId) => void;
  onSelectDifficulty: (diff: DifficultyId) => void;
  onTogglePublic: (isPublic: boolean) => void;
  onChangeRoomCodeInput: (code: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onRefreshPublic: () => void;
  onCopyCode: (code: string) => void;
  onToggleReady: () => void;
  onToggleLoadout: (eq: EquipmentId) => void;
  onStartMission: () => void;
  onLeaveRoom: () => void;
  onBack: () => void;
}): HTMLElement {
  const { lang, lobby } = opts;
  const wrap = document.createElement('div');
  wrap.className = lobby ? 'panel-overlay mp-lobby-overlay' : 'panel-overlay';

  const statusLabel =
    opts.status === 'connected'
      ? lang === 'ms'
        ? 'BERSAMBUNG'
        : 'CONNECTED'
      : opts.status === 'connecting' || opts.status === 'reconnecting'
        ? lang === 'ms'
          ? 'MENYAMBUNG...'
          : 'CONNECTING...'
        : opts.status === 'error'
          ? lang === 'ms'
            ? 'RALAT PELAYAN'
            : 'SERVER OFFLINE'
          : lang === 'ms'
            ? 'TERPUTUS'
            : 'DISCONNECTED';

  if (!lobby) {
    wrap.innerHTML = `
      <div class="panel-card wide mp-panel">
        <div class="panel-head">
          <div>
            <div class="eyebrow">PHASE 2.0 · CO-OP INVESTIGATION (1–4 PLAYERS)</div>
            <h2>${t('menu_multiplayer', lang)}</h2>
          </div>
          <div class="mp-head-right">
            <span class="mp-status-pill ${opts.status}">${statusLabel}</span>
            <button class="btn-ghost" data-act="back">${t('back', lang)}</button>
          </div>
        </div>

        <div class="mp-server-bar">
          <label class="mp-label">${lang === 'ms' ? 'ALAMAT PELAYAN SOCKET.IO' : 'MULTIPLAYER SERVER URL'}</label>
          <div class="mp-server-row">
            <input class="mp-input" type="text" data-field="server-url" value="${escapeAttr(opts.serverUrl)}" placeholder="http://192.168.x.x:3001" />
            <button class="btn-ghost" data-act="reconnect">${lang === 'ms' ? 'SAMBUNG' : 'CONNECT'}</button>
          </div>
          ${opts.statusDetail ? `<div class="mp-hint-err">${escapeHtml(opts.statusDetail)}</div>` : ''}
        </div>

        ${opts.errorMessage ? `<div class="mp-alert-err">${escapeHtml(opts.errorMessage)}</div>` : ''}

        <div class="mp-grid">
          <div class="mp-col">
            <div class="field-group">
              <label class="mp-label">${lang === 'ms' ? 'NAMA PENYIASAT' : 'INVESTIGATOR NAME'}</label>
              <input class="mp-input" type="text" maxlength="18" data-field="display-name" value="${escapeAttr(opts.displayName)}" />
            </div>

            <div class="field-group">
              <label class="mp-label">${lang === 'ms' ? 'PILIH WATAK PENYIASAT (4 AVATAR)' : 'SELECT INVESTIGATOR AVATAR'}</label>
              <div class="mp-avatar-grid">
                ${AVATAR_IDS.map((id) => {
                  const meta = AVATAR_META[id];
                  return `
                    <button class="mp-avatar-card ${opts.selectedAvatar === id ? 'selected' : ''}" data-avatar="${id}">
                      <span class="mp-avatar-dot" style="background:${meta.accentHex}"></span>
                      <strong>${meta.name}</strong>
                      <small>${lang === 'ms' ? meta.roleMs : meta.roleEn}</small>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="field-group">
              <label class="mp-label">${lang === 'ms' ? 'CIPTA BILIK BAHARU' : 'CREATE ROOM'}</label>
              <div class="mp-inline-opts">
                <button class="chip-btn ${opts.selectedDifficulty === 'amateur' ? 'selected' : ''}" data-diff="amateur">
                  ${lang === 'ms' ? DIFFICULTIES.amateur.nameMs : DIFFICULTIES.amateur.nameEn}
                </button>
                <button class="chip-btn ${opts.selectedDifficulty === 'professional' ? 'selected' : ''}" data-diff="professional">
                  ${lang === 'ms' ? DIFFICULTIES.professional.nameMs : DIFFICULTIES.professional.nameEn}
                </button>
                <button class="chip-btn ${opts.isPublic ? 'selected' : ''}" data-pub="1">
                  ${lang === 'ms' ? 'AWAM' : 'PUBLIC'}
                </button>
                <button class="chip-btn ${!opts.isPublic ? 'selected' : ''}" data-pub="0">
                  ${lang === 'ms' ? 'PERIBADI' : 'PRIVATE'}
                </button>
              </div>
              <button class="btn-primary mp-full-btn" data-act="create" ${opts.status !== 'connected' ? 'disabled' : ''}>
                ${lang === 'ms' ? 'CIPTA BILIK SIASATAN' : 'CREATE INVESTIGATION ROOM'}
              </button>
            </div>
          </div>

          <div class="mp-col">
            <div class="field-group">
              <label class="mp-label">${lang === 'ms' ? 'SERTAI DENGAN KOD 6 AKSARA' : 'JOIN BY 6-CHARACTER CODE'}</label>
              <div class="mp-server-row">
                <input class="mp-input mp-code-input" type="text" maxlength="6" data-field="room-code" value="${escapeAttr(opts.roomCodeInput)}" placeholder="K7M9XP" />
                <button class="btn-primary" data-act="join-code" ${opts.status !== 'connected' ? 'disabled' : ''}>
                  ${lang === 'ms' ? 'SERTAI' : 'JOIN'}
                </button>
              </div>
            </div>

            <div class="field-group">
              <div class="mp-row-between">
                <label class="mp-label">${lang === 'ms' ? 'BILIK AWAM AKTIF' : 'PUBLIC ROOMS'}</label>
                <button class="btn-ghost btn-xs" data-act="refresh">${lang === 'ms' ? 'SEGAR SEMULA' : 'REFRESH'}</button>
              </div>
              <div class="mp-public-list">
                ${
                  opts.publicRooms.length === 0
                    ? `<div class="muted mp-empty">${lang === 'ms' ? 'Tiada bilik awam terbuka buat masa ini.' : 'No open public rooms right now.'}</div>`
                    : opts.publicRooms
                        .map(
                          (r) => `
                        <div class="mp-pub-row">
                          <div>
                            <strong>${escapeHtml(r.roomCode)}</strong> · ${escapeHtml(r.hostName)}
                            <small>${r.playerCount}/${r.maxPlayers} · ${r.difficultyId.toUpperCase()} · RUMAH TERBIAR</small>
                          </div>
                          <button class="btn-ghost btn-xs" data-join="${escapeAttr(r.roomCode)}">${lang === 'ms' ? 'MASUK' : 'JOIN'}</button>
                        </div>
                      `,
                        )
                        .join('')
                }
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const serverInput = wrap.querySelector('[data-field="server-url"]') as HTMLInputElement;
    const nameInput = wrap.querySelector('[data-field="display-name"]') as HTMLInputElement;
    const codeInput = wrap.querySelector('[data-field="room-code"]') as HTMLInputElement;

    nameInput.addEventListener('input', () => opts.onChangeName(nameInput.value));
    codeInput.addEventListener('input', () => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      opts.onChangeRoomCodeInput(codeInput.value);
    });

    wrap.querySelector('[data-act="back"]')?.addEventListener('click', opts.onBack);
    wrap.querySelector('[data-act="reconnect"]')?.addEventListener('click', () => opts.onConnectServer(serverInput.value));
    wrap.querySelector('[data-act="create"]')?.addEventListener('click', opts.onCreateRoom);
    wrap.querySelector('[data-act="join-code"]')?.addEventListener('click', () => opts.onJoinRoom(codeInput.value));
    wrap.querySelector('[data-act="refresh"]')?.addEventListener('click', opts.onRefreshPublic);

    wrap.querySelectorAll('[data-avatar]').forEach((el) => {
      el.addEventListener('click', () => opts.onSelectAvatar((el as HTMLElement).dataset.avatar as AvatarId));
    });
    wrap.querySelectorAll('[data-diff]').forEach((el) => {
      el.addEventListener('click', () => opts.onSelectDifficulty((el as HTMLElement).dataset.diff as DifficultyId));
    });
    wrap.querySelectorAll('[data-pub]').forEach((el) => {
      el.addEventListener('click', () => opts.onTogglePublic((el as HTMLElement).dataset.pub === '1'));
    });
    wrap.querySelectorAll('[data-join]').forEach((el) => {
      el.addEventListener('click', () => opts.onJoinRoom((el as HTMLElement).dataset.join ?? ''));
    });
    return wrap;
  }

  // Active Room Lobby (leaves right side clear so 3D investigator characters by the Van are visible!)
  const me = lobby.players.find((p) => p.playerId === opts.playerId);
  const isHost = lobby.hostPlayerId === opts.playerId;
  const allReady = lobby.players.every((p) => !p.connected || p.ready || p.playerId === lobby.hostPlayerId);
  const usedAvatars = new Set(lobby.players.filter((p) => p.playerId !== opts.playerId).map((p) => p.avatarId));

  const equipDefs: Array<{ id: EquipmentId; label: string }> = [
    { id: 'emf_reader', label: t('eq_emf', lang) },
    { id: 'thermometer', label: t('eq_thermo', lang) },
    { id: 'spirit_radio', label: t('eq_radio', lang) },
  ];

  wrap.innerHTML = `
    <div class="panel-card mp-room-card">
      <div class="panel-head">
        <div>
          <div class="eyebrow">RUMAH TERBIAR · ${lobby.isPublic ? (lang === 'ms' ? 'BILIK AWAM' : 'PUBLIC ROOM') : lang === 'ms' ? 'BILIK PERIBADI' : 'PRIVATE ROOM'}</div>
          <div class="mp-code-banner">
            <span class="mp-code-val">${escapeHtml(lobby.roomCode)}</span>
            <button class="btn-ghost btn-xs" data-act="copy">${opts.copiedToast ? (lang === 'ms' ? 'DISALIN' : 'COPIED') : lang === 'ms' ? 'SALIN KOD' : 'COPY CODE'}</button>
          </div>
        </div>
        <div class="mp-head-right">
          <span class="mp-status-pill ${opts.status}">${statusLabel}</span>
          <button class="btn-ghost" data-act="leave">${lang === 'ms' ? 'KELUAR BILIK' : 'LEAVE'}</button>
        </div>
      </div>

      ${opts.errorMessage ? `<div class="mp-alert-err">${escapeHtml(opts.errorMessage)}</div>` : ''}

      <div class="mp-roster">
        ${[0, 1, 2, 3]
          .map((idx) => {
            const p = lobby.players[idx];
            if (!p) {
              return `<div class="mp-slot empty"><span>${lang === 'ms' ? 'Slot Kosong' : 'Open Investigator Slot'}</span></div>`;
            }
            const meta = AVATAR_META[p.avatarId];
            return `
              <div class="mp-slot ${p.playerId === opts.playerId ? 'me' : ''}">
                <div class="mp-slot-main">
                  <span class="mp-avatar-dot" style="background:${meta.accentHex}"></span>
                  <div>
                    <strong>${escapeHtml(p.displayName)} ${p.isHost ? '<em class="mp-tag">HOST</em>' : ''}</strong>
                    <small>${meta.name} · ${p.platform.toUpperCase()} · ${p.loadout.length} ${lang === 'ms' ? 'alat' : 'tools'}</small>
                  </div>
                </div>
                <span class="mp-ready-pill ${p.isHost || p.ready ? 'ready' : ''}">
                  ${p.isHost ? 'HOST' : p.ready ? (lang === 'ms' ? 'SEDIA' : 'READY') : lang === 'ms' ? 'MENUNGGU' : 'NOT READY'}
                </span>
              </div>
            `;
          })
          .join('')}
      </div>

      <div class="mp-controls-grid">
        <div class="field-group">
          <label class="mp-label">${lang === 'ms' ? 'WATAK ANDA' : 'YOUR AVATAR'}</label>
          <div class="mp-inline-opts">
            ${AVATAR_IDS.map((id) => {
              const taken = usedAvatars.has(id);
              return `<button class="chip-btn ${me?.avatarId === id ? 'selected' : ''}" data-avatar="${id}" ${taken ? 'disabled' : ''}>${AVATAR_META[id].name}</button>`;
            }).join('')}
          </div>
        </div>

        <div class="field-group">
          <label class="mp-label">${lang === 'ms' ? 'KELENGKAPAN BAWAAN' : 'EQUIPMENT LOADOUT'}</label>
          <div class="mp-inline-opts">
            ${equipDefs
              .map((eq) => {
                const on = me?.loadout.includes(eq.id);
                return `<button class="chip-btn ${on ? 'selected' : ''}" data-loadout="${eq.id}">${eq.label}</button>`;
              })
              .join('')}
          </div>
        </div>

        ${
          isHost
            ? `
          <div class="field-group">
            <label class="mp-label">${lang === 'ms' ? 'TETAPAN HOST (MAP & KESUKARAN)' : 'HOST CONTROLS (MAP & DIFFICULTY)'}</label>
            <div class="mp-inline-opts">
              <button class="chip-btn selected" disabled>RUMAH TERBIAR</button>
              <button class="chip-btn ${lobby.difficultyId === 'amateur' ? 'selected' : ''}" data-diff="amateur">
                ${lang === 'ms' ? DIFFICULTIES.amateur.nameMs : DIFFICULTIES.amateur.nameEn}
              </button>
              <button class="chip-btn ${lobby.difficultyId === 'professional' ? 'selected' : ''}" data-diff="professional">
                ${lang === 'ms' ? DIFFICULTIES.professional.nameMs : DIFFICULTIES.professional.nameEn}
              </button>
              <button class="chip-btn ${lobby.isPublic ? 'selected' : ''}" data-pub="${lobby.isPublic ? '0' : '1'}">
                ${lobby.isPublic ? (lang === 'ms' ? 'AWAM' : 'PUBLIC') : lang === 'ms' ? 'PERIBADI' : 'PRIVATE'}
              </button>
            </div>
          </div>
        `
            : `<div class="muted small-note">${lang === 'ms' ? 'Map: RUMAH TERBIAR · Tahap:' : 'Map: RUMAH TERBIAR · Difficulty:'} <strong>${lobby.difficultyId.toUpperCase()}</strong></div>`
        }
      </div>

      <div class="panel-actions">
        ${
          isHost
            ? `<button class="btn-primary mp-full-btn" data-act="start" ${!allReady ? 'disabled' : ''}>
                ${allReady ? (lang === 'ms' ? 'BERTOLAK BERSAMA PASUKAN' : 'DEPLOY INVESTIGATION TEAM') : lang === 'ms' ? 'MENUNGGU AHLI PASUKAN SEDIA...' : 'WAITING FOR TEAMMATES TO READY...'}
              </button>`
            : `<button class="btn-primary mp-full-btn" data-act="ready">
                ${me?.ready ? (lang === 'ms' ? 'BATAL SEDIA' : 'SET NOT READY') : lang === 'ms' ? 'SEDIA UNTUK SIASATAN' : 'READY UP'}
              </button>`
        }
      </div>
    </div>
  `;

  wrap.querySelector('[data-act="copy"]')?.addEventListener('click', () => opts.onCopyCode(lobby.roomCode));
  wrap.querySelector('[data-act="leave"]')?.addEventListener('click', opts.onLeaveRoom);
  wrap.querySelector('[data-act="start"]')?.addEventListener('click', opts.onStartMission);
  wrap.querySelector('[data-act="ready"]')?.addEventListener('click', opts.onToggleReady);

  wrap.querySelectorAll('[data-avatar]').forEach((el) => {
    el.addEventListener('click', () => opts.onSelectAvatar((el as HTMLElement).dataset.avatar as AvatarId));
  });
  wrap.querySelectorAll('[data-loadout]').forEach((el) => {
    el.addEventListener('click', () => opts.onToggleLoadout((el as HTMLElement).dataset.loadout as EquipmentId));
  });
  wrap.querySelectorAll('[data-diff]').forEach((el) => {
    el.addEventListener('click', () => opts.onSelectDifficulty((el as HTMLElement).dataset.diff as DifficultyId));
  });
  wrap.querySelectorAll('[data-pub]').forEach((el) => {
    el.addEventListener('click', () => opts.onTogglePublic((el as HTMLElement).dataset.pub === '1'));
  });

  return wrap;
}

export function renderMultiplayerResultsPanel(opts: {
  lang: Language;
  result: MultiplayerMissionResult;
  localPlayerId: string | null;
  isHost: boolean;
  onReturnLobby: () => void;
  onMenu: () => void;
}): HTMLElement {
  const { lang, result } = opts;
  const wrap = document.createElement('div');
  wrap.className = 'panel-overlay';

  wrap.innerHTML = `
    <div class="panel-card wide results-card">
      <div class="eyebrow">${result.contract.caseNumber} · ${formatTimeMMSS(result.durationSec)} · CO-OP REPORT</div>
      <h2 class="results-title">${t('survived_title', lang)}</h2>
      <p class="muted">${lang === 'ms' ? result.summaryMs : result.summaryEn}</p>

      <div class="results-grid">
        <div class="dossier-reveal">
          <img src="${result.actualGhost.dossierImage}" alt="${result.actualGhost.name}" />
          <div class="dossier-caption">
            <strong>${result.actualGhost.name}</strong>
            <span>${lang === 'ms' ? result.actualGhost.subtitleMs : result.actualGhost.subtitleEn}</span>
            <small>${t('personality_label', lang)}: ${lang === 'ms' ? result.actualPersonality.nameMs : result.actualPersonality.nameEn}</small>
          </div>
        </div>
        <div class="results-breakdown">
          <div class="mp-outcomes-list">
            ${result.playerOutcomes
              .map((o) => {
                const guessName = o.selectedGuess ? GHOSTS[o.selectedGuess].name : t('no_guess', lang);
                const isMe = o.playerId === opts.localPlayerId;
                return `
                  <div class="mp-outcome-row ${isMe ? 'me' : ''}">
                    <div>
                      <strong>${escapeHtml(o.displayName)}</strong>
                      <small>${o.survived ? (lang === 'ms' ? 'Selamat' : 'Survived') : lang === 'ms' ? 'Terkorban' : 'Lost'} · ${escapeHtml(guessName)}</small>
                    </div>
                    <div class="mp-outcome-right">
                      <span class="badge ${o.correctGhost ? 'ok' : 'warn'}">${o.correctGhost ? t('correct_label', lang) : t('incorrect_label', lang)}</span>
                      <span class="payout-mini">+RM ${o.rewardRM} · +${o.rewardXP} XP</span>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
          <p class="muted small-note">${lang === 'ms' ? result.actualGhost.folkloreNoteMs : result.actualGhost.folkloreNoteEn}</p>
        </div>
      </div>

      <div class="panel-actions">
        ${
          opts.isHost
            ? `<button class="btn-primary" data-act="lobby">${lang === 'ms' ? 'KEMBALI KE LOBI' : 'RETURN TO LOBBY'}</button>`
            : `<span class="muted">${lang === 'ms' ? 'Menunggu host kembali ke lobi...' : 'Waiting for host to return to lobby...'}</span>`
        }
        <button class="btn-ghost" data-act="menu">${t('return_menu', lang)}</button>
      </div>
    </div>
  `;

  wrap.querySelector('[data-act="lobby"]')?.addEventListener('click', opts.onReturnLobby);
  wrap.querySelector('[data-act="menu"]')?.addEventListener('click', opts.onMenu);
  return wrap;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

function escapeAttr(s: string): string {
  return escapeHtml(s);
}
