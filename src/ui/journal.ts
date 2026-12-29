import { t } from '../core/i18n';
import { ALL_EVIDENCES, filterMatchingGhosts, GHOST_LIST, PLANNED_GHOST_NAMES } from '../data/ghosts';
import type { BehaviorClueId, DifficultyId, EvidenceId, GhostSpeciesId, JournalState, Language } from '../core/types';

const ALL_CLUES: BehaviorClueId[] = [
  'veranda_window_bias',
  'heavy_electrical_surge',
  'anchored_cold_drop',
  'single_thud_cadence',
  'double_stride_heavy',
  'light_aggression',
];

function evidenceLabel(id: EvidenceId, lang: Language): string {
  return t(`ev_${id}` as const, lang);
}

function clueLabel(id: BehaviorClueId, lang: Language): string {
  return t(`cl_${id}` as const, lang);
}

export function renderJournalPanel(opts: {
  lang: Language;
  journal: JournalState;
  inGame: boolean;
  difficultyId: DifficultyId;
  unlockedDossiers: GhostSpeciesId[];
  onToggleEvidence: (ev: EvidenceId) => void;
  onToggleClue: (cl: BehaviorClueId) => void;
  onSelectGuess: (id: GhostSpeciesId | null) => void;
  onClose: () => void;
  onSubmitExtract?: () => void;
}): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'overlay-panel ui-interactive';

  const matching = filterMatchingGhosts(opts.journal.evidenceStatus);
  const matchingIds = new Set(matching.map((g) => g.id));

  const frame = document.createElement('div');
  frame.className = 'dossier-frame';

  frame.innerHTML = `
    <div class="panel-header">
      <div>
        <div class="panel-eyebrow">${t('subtitle', opts.lang)}</div>
        <h2>${t('journal_title', opts.lang)}</h2>
      </div>
      <button class="action-btn ghost" id="journal-close-btn">${t('close', opts.lang)}</button>
    </div>
    ${
      opts.difficultyId === 'professional'
        ? `<p style="font-size:12px;color:var(--ash-dim);border-left:2px solid var(--blood);padding:8px 14px;margin-bottom:20px;background:rgba(120,46,46,0.12);">${t('journal_hint_pro', opts.lang)}</p>`
        : ''
    }
    <div class="grid-2">
      <div>
        <div class="section-label">${t('journal_evidence', opts.lang)}</div>
        <div class="ev-check-list" id="journal-ev-list"></div>
        <div class="section-label" style="margin-top:22px;">${t('journal_behavior', opts.lang)}</div>
        <div class="ev-check-list" id="journal-clue-list"></div>
      </div>
      <div>
        <div class="section-label">${t('journal_entities', opts.lang)} (${matching.length}/${GHOST_LIST.length})</div>
        <div style="display:flex;flex-direction:column;gap:10px;" id="journal-ghost-list"></div>
        <div style="margin-top:18px;border-top:1px solid var(--moss-line);padding-top:12px;">
          <div class="section-label">${t('planned_phase2', opts.lang)}</div>
          <p style="font-family:var(--font-mono);font-size:10px;letter-spacing:0.14em;color:var(--ash-faint);">
            ${PLANNED_GHOST_NAMES.join(' · ')}
          </p>
        </div>
      </div>
    </div>
    <div class="footer-actions">
      ${
        opts.inGame && opts.onSubmitExtract
          ? `<button class="action-btn blood" id="journal-submit-btn">${t('submit_report', opts.lang)}</button>`
          : ''
      }
      <button class="action-btn ghost" id="journal-close-btn-2">${t('back', opts.lang)}</button>
    </div>
  `;

  wrap.appendChild(frame);

  frame.querySelector('#journal-close-btn')!.addEventListener('click', opts.onClose);
  frame.querySelector('#journal-close-btn-2')!.addEventListener('click', opts.onClose);
  if (opts.inGame && opts.onSubmitExtract) {
    frame.querySelector('#journal-submit-btn')!.addEventListener('click', opts.onSubmitExtract);
  }

  const evList = frame.querySelector('#journal-ev-list')!;
  for (const ev of ALL_EVIDENCES) {
    const status = opts.journal.evidenceStatus[ev];
    const row = document.createElement('button');
    row.className = `ev-row ${status === 'confirmed' ? 'confirmed' : status === 'ruled_out' ? 'ruled_out' : ''}`;
    row.innerHTML = `<span>${evidenceLabel(ev, opts.lang)}</span><span class="ev-badge">${
      status === 'confirmed' ? 'CONFIRMED' : status === 'ruled_out' ? 'RULED OUT' : 'UNCHECKED'
    }</span>`;
    row.addEventListener('click', () => opts.onToggleEvidence(ev));
    evList.appendChild(row);
  }

  const clueList = frame.querySelector('#journal-clue-list')!;
  for (const cl of ALL_CLUES) {
    const active = opts.journal.observedClues[cl];
    const row = document.createElement('button');
    row.className = `ev-row ${active ? 'confirmed' : ''}`;
    row.innerHTML = `<span>${clueLabel(cl, opts.lang)}</span><span class="ev-badge">${active ? 'NOTED' : '—'}</span>`;
    row.addEventListener('click', () => opts.onToggleClue(cl));
    clueList.appendChild(row);
  }

  const ghostList = frame.querySelector('#journal-ghost-list')!;
  for (const ghost of GHOST_LIST) {
    const eliminated = !matchingIds.has(ghost.id);
    const selected = opts.journal.selectedGuess === ghost.id;
    const unlocked = opts.unlockedDossiers.includes(ghost.id);
    const card = document.createElement('div');
    card.className = `ghost-card ${eliminated ? 'eliminated' : ''} ${selected ? 'selected' : ''}`;
    card.dataset.ghostId = ghost.id;
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div class="ghost-card-title">${ghost.name}</div>
        <span class="ev-badge" style="color:${selected ? 'var(--blood-bright)' : 'var(--moss)'};">
          ${selected ? 'SELECTED' : unlocked ? 'ARCHIVE LOGGED' : 'UNCONFIRMED'}
        </span>
      </div>
      <div class="ghost-card-sub">${opts.lang === 'ms' ? ghost.subtitleMs : ghost.subtitleEn}</div>
      <div class="ghost-card-desc">${opts.lang === 'ms' ? ghost.summaryMs : ghost.summaryEn}</div>
      <div class="ghost-ev-tags">
        ${ghost.evidences.map((e) => `<span class="ghost-ev-tag">${evidenceLabel(e, opts.lang)}</span>`).join('')}
      </div>
    `;
    card.addEventListener('click', () => {
      opts.onSelectGuess(selected ? null : ghost.id);
    });
    ghostList.appendChild(card);
  }

  return wrap;
}
