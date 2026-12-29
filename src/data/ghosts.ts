import type { EvidenceId, GhostProfile, GhostSpeciesId } from '../core/types';

export const ALL_EVIDENCES: EvidenceId[] = [
  'emf_5',
  'freezing',
  'spirit_radio',
  'door_trace',
];

export const GHOSTS: Record<GhostSpeciesId, GhostProfile> = {
  pontianak: {
    id: 'pontianak',
    name: 'Pontianak',
    subtitleEn: 'Restless nocturnal spirit',
    subtitleMs: 'Semangat malam yang resah',
    summaryEn:
      'Known in Malay and Bornean oral tradition to linger near banana groves, damp timber verandas, and quiet residential windows after dusk.',
    summaryMs:
      'Dikenali dalam tradisi lisan Melayu dan Borneo kerana kerap menghantui kebun pisang, serambi kayu lembap, dan tingkap rumah selepas senja.',
    folkloreNoteEn:
      'Field archive notes suggest long quiet pauses before sudden glides along dark corridors. During investigations, manifestations remain indistinct silhouettes until dossier confirmation.',
    folkloreNoteMs:
      'Nota arkib merekodkan jeda sunyi yang panjang sebelum meluncur laju di lorong gelap. Semasa siasatan, penjelmaan kekal sebagai bayangan kabur sehingga pengesahan laporan.',
    dossierImage: './assets/dossier_pontianak.jpg',
    evidences: ['emf_5', 'spirit_radio', 'door_trace'],
    behaviorClues: ['veranda_window_bias'],
    huntSanityThreshold: 64,
    baseHuntSpeed: 2.65,
    losBoostSpeed: 3.95,
    footstepIntervalSec: 0.62,
    cadenceStyle: 'glide',
    roomAffinity: [
      'porch',
      'side_veranda',
      'anjung',
      'living_room',
      'main_bedroom',
      'secondary_bedroom',
      'west_orchard',
    ],
    electricalSurgeWeight: 0.9,
    doorSlamWeight: 1.0,
    lightAggressionWeight: 0.85,
    ambientCoolExtraC: 2.0,
    anchorBias: 0.58,
  },
  pocong: {
    id: 'pocong',
    name: 'Pocong',
    subtitleEn: 'Bound shrouded entity',
    subtitleMs: 'Entiti berkapan terikat',
    summaryEn:
      'Described across Malaysia and maritime Southeast Asia as a grave-bound presence tethered to the soil or threshold where unfinished rites lingered.',
    summaryMs:
      'Digambarkan di seluruh Malaysia dan Nusantara sebagai kehadiran terikat kain kapan yang tertambat pada ruang atau tanah yang belum tenang.',
    folkloreNoteEn:
      'Tends to remain strongly anchored to a single cold chamber, drawing surrounding air far below tropical norms with rhythmic single-thud footsteps during hunts.',
    folkloreNoteMs:
      'Cenderung kekal tertambat di satu bilik sejuk dengan penurunan suhu ketara dan bunyi langkah satu hentakan berirama semasa buruan.',
    dossierImage: './assets/dossier_pocong.jpg',
    evidences: ['freezing', 'spirit_radio', 'door_trace'],
    behaviorClues: ['anchored_cold_drop', 'single_thud_cadence'],
    huntSanityThreshold: 58,
    baseHuntSpeed: 2.35,
    losBoostSpeed: 3.65,
    footstepIntervalSec: 0.78,
    cadenceStyle: 'hop_thud',
    roomAffinity: [
      'storage',
      'bathroom',
      'third_bedroom',
      'main_bedroom',
      'kitchen',
      'dining_room',
    ],
    electricalSurgeWeight: 0.75,
    doorSlamWeight: 0.8,
    lightAggressionWeight: 0.7,
    ambientCoolExtraC: 6.5,
    anchorBias: 0.88,
  },
  hantu_raya: {
    id: 'hantu_raya',
    name: 'Hantu Raya',
    subtitleEn: 'Territorial household familiar',
    subtitleMs: 'Saka penjaga rumah yang ganas',
    summaryEn:
      'A towering guardian familiar tied to old homesteads. Once abandoned without care, it grows fiercely territorial over darkened doorways and electrical lines.',
    summaryMs:
      'Saka penjaga besar yang terikat pada rumah lama. Apabila terbiar tanpa jagaan, ia menjadi amat agresif menguasai pintu dan talian elektrik rumah.',
    folkloreNoteEn:
      'Exhibits heavy double-stride pacing, frequent fusebox trips, and hostile reactions whenever room lighting is kept active in its domain.',
    folkloreNoteMs:
      'Menunjukkan langkah berat berganda, gangguan kotak fius yang kerap, dan reaksi agresif apabila lampu bilik dibiarkan menyala di kawasannya.',
    dossierImage: './assets/dossier_hantu_raya.jpg',
    evidences: ['emf_5', 'freezing', 'door_trace'],
    behaviorClues: ['heavy_electrical_surge', 'double_stride_heavy', 'light_aggression'],
    huntSanityThreshold: 62,
    baseHuntSpeed: 2.55,
    losBoostSpeed: 3.9,
    footstepIntervalSec: 0.52,
    cadenceStyle: 'heavy_double',
    roomAffinity: [
      'living_room',
      'hallway',
      'dining_room',
      'storage',
      'kitchen',
      'anjung',
      'third_bedroom',
    ],
    electricalSurgeWeight: 1.85,
    doorSlamWeight: 1.65,
    lightAggressionWeight: 1.9,
    ambientCoolExtraC: 4.0,
    anchorBias: 0.68,
  },
};

export const GHOST_LIST: GhostProfile[] = [
  GHOSTS.pontianak,
  GHOSTS.pocong,
  GHOSTS.hantu_raya,
];

/**
 * Planned Phase 2+ species registry for Journal Archive preview (read-only metadata).
 */
export const PLANNED_GHOST_NAMES: string[] = [
  'Toyol',
  'Penanggal',
  'Balan-Balan',
  'Hantu Galah',
  'Pelesit',
  'Polong',
  'Hantu Air',
];

export function filterMatchingGhosts(
  evidenceStatus: Record<EvidenceId, 'unknown' | 'confirmed' | 'ruled_out'>,
): GhostProfile[] {
  return GHOST_LIST.filter((ghost) => {
    for (const ev of ALL_EVIDENCES) {
      const status = evidenceStatus[ev];
      const hasEv = ghost.evidences.includes(ev);
      if (status === 'confirmed' && !hasEv) return false;
      if (status === 'ruled_out' && hasEv) return false;
    }
    return true;
  });
}

/**
 * Pure validator confirming:
 * 1) Every evidence category is shared by at least 2 species.
 * 2) Every species has 3 evidences and is uniquely identifiable when all 3 are collected.
 */
export function validateGhostEvidenceMatrix(): { valid: boolean; issues: string[] } {
  const issues: string[] = [];
  for (const ev of ALL_EVIDENCES) {
    const holders = GHOST_LIST.filter((g) => g.evidences.includes(ev));
    if (holders.length < 2) {
      issues.push(`Evidence ${ev} is only assigned to ${holders.length} ghost(s); must be shared.`);
    }
  }
  for (const g of GHOST_LIST) {
    const sig = [...g.evidences].sort().join(',');
    const dupes = GHOST_LIST.filter((o) => [...o.evidences].sort().join(',') === sig);
    if (dupes.length > 1) {
      issues.push(`Duplicate full evidence signature found for ${g.id}.`);
    }
    if (g.evidences.length !== 3) {
      issues.push(`Ghost ${g.id} has ${g.evidences.length} evidences; expected 3 for Amateur.`);
    }
  }
  return { valid: issues.length === 0, issues };
}
