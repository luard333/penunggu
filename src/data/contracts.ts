import { SeededRng } from '../core/math.ts';
import type { ContractDef, DifficultyId, OptionalObjective } from '../core/types';

const INCIDENTS = [
  {
    en: 'Former tenants departed abruptly after three consecutive nights of knocking along the floorboards and sudden breaker failures.',
    ms: 'Penyewa terdahulu berpindah mengejut selepas tiga malam berturut-turut terdengar ketukan pada lantai papan dan kotak fius terputus sendiri.',
    reportsEn: [
      'Neighbor heard voices calling from the veranda near 2:15 AM.',
      'Front louver curtains were found damp despite dry conditions.',
      'Electrical lamp over the kitchen sink flickered violently.',
    ],
    reportsMs: [
      'Jiran terdengar suara memanggil dari serambi sekitar jam 2:15 pagi.',
      'Langsir tingkap hadapan ditemui lembap walaupun cuaca kering.',
      'Lampu di ruang dapur berkelip kuat tanpa sebab.',
    ],
  },
  {
    en: 'A land surveyor inspecting the abandoned Sabah timber house fled after reporting cold drafts and footsteps pacing the central hallway.',
    ms: 'Seorang juruukur tanah yang memeriksa rumah kayu terbiar di Sabah melarikan diri selepas merasai angin sejuk dan bunyi langkah di lorong tengah.',
    reportsEn: [
      'Rear wooden door swung open twice against the latch.',
      'Radio receiver picked up rhythmic static bursts indoors.',
      'Old family photograph on the living room wall appeared altered.',
    ],
    reportsMs: [
      'Pintu dapur terbuka sendiri dua kali walaupun berkunci.',
      'Radio mudah alih mengesan gangguan statik berirama di dalam rumah.',
      'Gambar keluarga lama di ruang tamu kelihatan berubah.',
    ],
  },
  {
    en: 'Caretakers refused night shifts at Kampung Lembah Kabut after kitchenware shifted overnight and an indistinct silhouette stood inside the bedroom frame.',
    ms: 'Penjaga menolak syif malam di Kampung Lembah Kabut selepas perkakas dapur beralih sendiri dan bayangan samar kelihatan di ambang pintu bilik.',
    reportsEn: [
      'Water dripping from the bathroom kolam echoed abnormally.',
      'Cold patches persisted near the storage doorway.',
      'No animal tracks found outside despite loud roof creaks.',
    ],
    reportsMs: [
      'Bunyi titisan air di bilik air bergema secara luar biasa.',
      'Suhu sejuk kekal tertumpu berhampiran pintu stor.',
      'Tiada kesan haiwan di luar walaupun atap zink berkeriut kuat.',
    ],
  },
];

const WEATHER = [
  { en: 'Heavy mist · Overcast moonlight', ms: 'Kabus tebal · Cahaya bulan mendung' },
  { en: 'Post-rain damp · Distant thunder', ms: 'Lembap selepas hujan · Guruh jauh' },
  { en: 'Still humid air · Occasional gusts', ms: 'Udara lembap tenang · Tiupan angin sekali-sekala' },
];

const OBJECTIVE_POOL: Array<Omit<OptionalObjective, 'completed'>> = [
  {
    id: 'witness_event',
    labelEn: 'Witness a paranormal event inside the house',
    labelMs: 'Saksikan kejadian paranormal di dalam rumah',
    rewardRM: 60,
    rewardXP: 45,
  },
  {
    id: 'trigger_emf_spike',
    labelEn: 'Record an EMF spike of level 4 or higher',
    labelMs: 'Rekod bacaan EMF tahap 4 atau lebih tinggi',
    rewardRM: 50,
    rewardXP: 40,
  },
  {
    id: 'confirm_radio_response',
    labelEn: 'Scan with Spirit Radio inside the ghost zone',
    labelMs: 'Imbas dengan Radio Spirit di zon aktiviti',
    rewardRM: 55,
    rewardXP: 40,
  },
  {
    id: 'survive_hunt',
    labelEn: 'Survive a hunting phase',
    labelMs: 'Selamatkan diri daripada satu fasa buruan',
    rewardRM: 95,
    rewardXP: 75,
  },
];

export function generateContract(difficultyId: DifficultyId, seed = Date.now()): ContractDef {
  const rng = new SeededRng(seed);
  const inc = rng.pick(INCIDENTS);
  const weather = rng.pick(WEATHER);
  const pickedObjs = rng.shuffle(OBJECTIVE_POOL).slice(0, 2).map((o) => ({
    ...o,
    completed: false,
  }));

  const caseNum = `SBH-${rng.int(240, 899)}-${rng.int(10, 99)}`;

  return {
    caseNumber: caseNum,
    mapId: 'rumah_terbiar',
    locationEn: 'RUMAH TERBIAR — Rural Interior, Sabah',
    locationMs: 'RUMAH TERBIAR — Pedalaman, Sabah',
    difficultyId,
    incidentEn: inc.en,
    incidentMs: inc.ms,
    reportsEn: inc.reportsEn,
    reportsMs: inc.reportsMs,
    optionalObjectives: pickedObjs,
    baseRewardRM: 180,
    baseRewardXP: 120,
    weatherLabelEn: weather.en,
    weatherLabelMs: weather.ms,
    seed,
  };
}
