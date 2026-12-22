import { TrackId } from './track';

export type PaintFinish = 'gloss' | 'metallic' | 'matte';

export interface CarSetup {
  downforce: number; // 0..100 (default 50)
  steeringSensitivity: number; // 0.6..1.5 (default 1.0)
  brakeBias: number; // 0..100 (default 55)
  autoGas: boolean;
}

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  rewardCr: number;
  rewardXp: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_race', title: 'Lights Out', desc: 'Complete your first race', rewardCr: 250, rewardXp: 100 },
  { id: 'first_podium', title: 'On The Box', desc: 'Finish in the Top 3', rewardCr: 500, rewardXp: 200 },
  { id: 'first_win', title: 'Grand Prix Winner', desc: 'Win a race (P1)', rewardCr: 1000, rewardXp: 350 },
  { id: 'rain_master', title: 'Rain Master', desc: 'Finish P1 in Wet weather', rewardCr: 1200, rewardXp: 400 },
  { id: 'speed_demon', title: '330+ Club', desc: 'Hit 330 km/h on track', rewardCr: 600, rewardXp: 250 },
  { id: 'endurance', title: 'Iron Driver', desc: 'Finish a 10+ lap race', rewardCr: 1500, rewardXp: 500 },
];

export interface StoreItem {
  id: string;
  name: string;
  category: 'livery' | 'finish';
  priceCr: number;
  preview: string;
  desc: string;
}

export const STORE_ITEMS: StoreItem[] = [
  { id: 'livery:emerald', name: 'Racing Green', category: 'livery', priceCr: 600, preview: '#16a34a', desc: 'British Racing Green + Gold livery' },
  { id: 'livery:plum', name: 'Hyper Pink', category: 'livery', priceCr: 800, preview: '#db2777', desc: 'Electric Magenta aero livery' },
  { id: 'finish:metallic', name: 'Metallic Clearcoat', category: 'finish', priceCr: 500, preview: '#94a3b8', desc: 'Deep metallic flake paint finish' },
  { id: 'finish:matte', name: 'Stealth Matte', category: 'finish', priceCr: 750, preview: '#334155', desc: 'Low-sheen factory matte finish' },
];

export const F1_POINTS = [25, 18, 15, 12, 10, 8];

export interface CareerSave {
  version: number;
  driverName: string;
  credits: number;
  xp: number;
  level: number;
  racesCompleted: number;
  wins: number;
  podiums: number;
  championshipPoints: number;
  driverStandings: Record<string, number>;
  bestLaps: Partial<Record<TrackId, number>>;
  unlockedItems: string[];
  achievements: string[];
  paintFinish: PaintFinish;
  setup: CarSetup;
}

const SAVE_KEY = 'apex_formula_save_v1';

export function getDefaultSave(): CareerSave {
  return {
    version: 1,
    driverName: 'DRIVER 01',
    credits: 800,
    xp: 0,
    level: 1,
    racesCompleted: 0,
    wins: 0,
    podiums: 0,
    championshipPoints: 0,
    driverStandings: { YOU: 0, 'V. ROSSI': 0, 'L. KANE': 0, 'S. ITO': 0, 'M. SILVA': 0, 'A. VANCE': 0 },
    bestLaps: {},
    unlockedItems: ['livery:crimson', 'livery:papaya', 'livery:teal', 'livery:cobalt', 'finish:gloss'],
    achievements: [],
    paintFinish: 'gloss',
    setup: {
      downforce: 55,
      steeringSensitivity: 1.0,
      brakeBias: 55,
      autoGas: false,
    },
  };
}

export function loadCareerSave(): CareerSave {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return getDefaultSave();
    const parsed = JSON.parse(raw) as Partial<CareerSave>;
    const def = getDefaultSave();
    return {
      ...def,
      ...parsed,
      setup: { ...def.setup, ...(parsed.setup ?? {}) },
      driverStandings: { ...def.driverStandings, ...(parsed.driverStandings ?? {}) },
      unlockedItems: Array.isArray(parsed.unlockedItems) ? parsed.unlockedItems : def.unlockedItems,
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
    };
  } catch {
    return getDefaultSave();
  }
}

export function persistCareerSave(save: CareerSave): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}

export interface RaceRewardSummary {
  earnedCr: number;
  earnedXp: number;
  champPts: number;
  newAchievements: AchievementDef[];
}

export function applyRaceResultsToSave(
  save: CareerSave,
  position: number,
  standingsNames: string[],
  trackId: TrackId,
  bestLapMs: number,
  isWet: boolean,
  totalLaps: number,
  topSpeedKmh: number,
  isChampionship: boolean
): { next: CareerSave; rewards: RaceRewardSummary } {
  const baseCr = Math.max(120, 650 - (position - 1) * 90);
  const lapBonus = totalLaps * 25;
  const wetBonus = isWet ? 150 : 0;
  let earnedCr = baseCr + lapBonus + wetBonus;
  let earnedXp = Math.max(80, 320 - (position - 1) * 40) + totalLaps * 15;
  const champPts = F1_POINTS[position - 1] ?? 4;

  const nextBestLaps = { ...save.bestLaps };
  if (Number.isFinite(bestLapMs) && bestLapMs > 4000) {
    const prev = nextBestLaps[trackId];
    if (!prev || bestLapMs < prev) nextBestLaps[trackId] = bestLapMs;
  }

  const nextDriverStandings = { ...save.driverStandings };
  if (isChampionship) {
    standingsNames.forEach((name, idx) => {
      nextDriverStandings[name] = (nextDriverStandings[name] ?? 0) + (F1_POINTS[idx] ?? 0);
    });
  }

  const unlockedAch = new Set(save.achievements);
  const newAchievements: AchievementDef[] = [];
  const check = (id: string, cond: boolean) => {
    if (cond && !unlockedAch.has(id)) {
      const def = ACHIEVEMENTS.find((a) => a.id === id);
      if (def) {
        unlockedAch.add(id);
        newAchievements.push(def);
        earnedCr += def.rewardCr;
        earnedXp += def.rewardXp;
      }
    }
  };

  check('first_race', true);
  check('first_podium', position <= 3);
  check('first_win', position === 1);
  check('rain_master', position === 1 && isWet);
  check('speed_demon', topSpeedKmh >= 330);
  check('endurance', totalLaps >= 10);

  const totalXp = save.xp + earnedXp;
  const level = 1 + Math.floor(totalXp / 600);

  const next: CareerSave = {
    ...save,
    credits: save.credits + earnedCr,
    xp: totalXp,
    level,
    racesCompleted: save.racesCompleted + 1,
    wins: save.wins + (position === 1 ? 1 : 0),
    podiums: save.podiums + (position <= 3 ? 1 : 0),
    championshipPoints: save.championshipPoints + (isChampionship ? champPts : 0),
    driverStandings: nextDriverStandings,
    bestLaps: nextBestLaps,
    achievements: Array.from(unlockedAch),
  };
  persistCareerSave(next);

  return {
    next,
    rewards: { earnedCr, earnedXp, champPts: isChampionship ? champPts : 0, newAchievements },
  };
}
