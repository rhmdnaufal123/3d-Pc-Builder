import type { Build } from '../core/build';
import { checkRequirement, describeRequirement, measure, type BuildMetrics, type Requirement } from './evaluate';
import { rng } from './career';

export interface Challenge {
  id: string;
  title: string;
  description: string;
  requirements: Requirement[];
  /** Score to rank attempts; higher is better. */
  score: (m: BuildMetrics) => number;
  scoreLabel: string;
  stars: [number, number, number];
}

export const CHALLENGES: Challenge[] = [
  {
    id: 'budget-1080p',
    title: 'Budget 1080p Gamer',
    description: 'Build the cheapest PC that runs Iron Frontier at 1080p High above 60 FPS.',
    requirements: [{ kind: 'budget', max: 800 }, { kind: 'fps', game: 'frontier', res: '1080p', preset: 'high', min: 60 }],
    score: (m) => Math.round(m.fps('frontier', '1080p', 'high') * (800 / Math.max(300, m.cost)) * 10) / 10,
    scoreLabel: 'FPS per $800',
    stars: [60, 75, 90],
  },
  {
    id: '4k-gaming',
    title: '4K Gaming Monster',
    description: 'Hit 60+ FPS in Iron Frontier at 4K High with GPU temperatures under 80 °C.',
    requirements: [{ kind: 'fps', game: 'frontier', res: '4K', preset: 'high', min: 60 }, { kind: 'gpuTemp', max: 80 }],
    score: (m) => Math.round(m.fps('frontier', '4K', 'high')),
    scoreLabel: 'FPS @ 4K High',
    stars: [60, 75, 95],
  },
  {
    id: 'workstation',
    title: 'Render Workstation',
    description: 'Maximise CPU multi-thread performance with ≥ 64 GB RAM under $4,500.',
    requirements: [{ kind: 'budget', max: 4500 }, { kind: 'ram', min: 64 }, { kind: 'multi', min: 35000 }],
    score: (m) => m.multi,
    scoreLabel: 'Multi-thread Sim-Score',
    stars: [35000, 42000, 55000],
  },
  {
    id: 'sff',
    title: 'Small Form Factor',
    description: 'A Mini-ITX build doing 120+ FPS in Neon Drift at 1440p High without throttling.',
    requirements: [{ kind: 'formFactor', value: 'Mini-ITX' }, { kind: 'fps', game: 'drift', res: '1440p', preset: 'high', min: 120 }],
    score: (m) => Math.round(m.fps('drift', '1440p', 'high') - (m.throttles ? 50 : 0)),
    scoreLabel: 'FPS (−50 if throttling)',
    stars: [120, 160, 220],
  },
  {
    id: 'silent',
    title: 'Silent Running',
    description: 'The quietest PC that still runs Iron Frontier at 1440p High above 60 FPS.',
    requirements: [{ kind: 'noise', max: 32 }, { kind: 'fps', game: 'frontier', res: '1440p', preset: 'high', min: 60 }],
    score: (m) => Math.round((45 - m.gamingNoise) * 10) / 10,
    scoreLabel: 'dB below 45',
    stars: [13, 16, 19],
  },
  {
    id: 'airflow',
    title: 'Airflow King',
    description: 'Reach the best airflow score while keeping the GPU under 65 °C in games.',
    requirements: [{ kind: 'airflow', min: 80 }, { kind: 'gpuTemp', max: 65 }],
    score: (m) => m.airflowScore,
    scoreLabel: 'Airflow score',
    stars: [80, 90, 98],
  },
  {
    id: 'low-power',
    title: 'Efficiency Champion',
    description: 'Full-load wall power under 250 W but 300+ FPS in Arena Pulse at 1080p Low.',
    requirements: [{ kind: 'power', max: 250 }, { kind: 'fps', game: 'arena', res: '1080p', preset: 'low', min: 300 }],
    score: (m) => Math.round((m.fps('arena', '1080p', 'low') / Math.max(1, m.wallPowerFull)) * 100) / 100,
    scoreLabel: 'FPS per watt',
    stars: [1.3, 1.6, 2],
  },
  {
    id: 'rgb',
    title: 'RGB Masterpiece',
    description: 'Light up at least 5 RGB zones with immaculate cable management.',
    requirements: [{ kind: 'rgb', min: 5 }, { kind: 'cable', min: 80 }],
    score: (m) => m.rgbZones * 10 + m.cableScore,
    scoreLabel: 'Zones×10 + cable score',
    stars: [130, 145, 160],
  },
];

export interface ChallengeResult {
  passed: boolean;
  score: number;
  stars: number;
  lines: { label: string; ok: boolean; value: string }[];
  blocked: string | null;
}

export function evaluateChallenge(c: Challenge, b: Build): ChallengeResult {
  const m = measure(b);
  const lines = c.requirements.map((r) => ({ label: describeRequirement(r), ...checkRequirement(m, r) }));
  lines.unshift({ label: 'PC boots successfully', ok: m.boots, value: m.boots ? 'yes' : m.postError ?? 'no' });
  if (!m.boots) return { passed: false, score: 0, stars: 0, lines, blocked: m.postError };
  const passed = lines.every((l) => l.ok);
  const score = c.score(m);
  const stars = passed ? c.stars.filter((s) => score >= s).length : 0;
  return { passed, score, stars, lines, blocked: null };
}

/** Deterministic daily challenge with a twist. */
export function dailyChallenge(date = new Date()): { challenge: Challenge; key: string; bonusXp: number } {
  const key = date.toISOString().slice(0, 10);
  const r = rng(Number(key.replace(/-/g, '')));
  const challenge = CHALLENGES[Math.floor(r() * CHALLENGES.length)];
  return { challenge, key, bonusXp: 150 };
}
