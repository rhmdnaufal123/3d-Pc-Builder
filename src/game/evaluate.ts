// Measures a build against objective metrics. Used by career orders,
// challenges and achievements so they all agree on the numbers.

import type { Build } from '../core/build';
import { buildCost, installedSlots, isSecured, resolve, screwsRequired } from '../core/build';
import { cableManagementScore } from '../core/cables';
import { checkBuild } from '../core/compatibility';
import { runPost } from '../core/bios';
import { GAMES, cpuScores, memoryConfig, simulateGame, type Preset, type Resolution } from '../core/performance';
import { analyzeAirflow, ThermalSim } from '../core/thermal';
import { estimatePower, wallPower } from '../core/power';

export interface BuildMetrics {
  cost: number;
  boots: boolean;
  postError: string | null;
  errors: number;
  warnings: number;
  multi: number;
  single: number;
  ramGb: number;
  storageGb: number;
  formFactor: string | null;
  caseType: string | null;
  wifi: boolean;
  rgbZones: number;
  cableScore: number;
  secured: number; // 0..1 fraction of screws driven
  panelOn: boolean;
  gamingNoise: number;
  gamingCpuTemp: number;
  gamingGpuTemp: number;
  stressCpuTemp: number;
  throttles: boolean;
  wallPowerFull: number;
  airflowScore: number;
  fps: (game: string, res: Resolution, preset: Preset) => number;
}

export function measure(b: Build): BuildMetrics {
  const p = resolve(b);
  const post = runPost(b);
  const issues = checkBuild(b);
  const mem = memoryConfig(b);
  const cs = p.cpu ? cpuScores(p.cpu, mem) : null;
  const gaming = new ThermalSim(b).settle(0.55, 0.95);
  const stress = new ThermalSim(b).settle(1, 1);
  const slots = installedSlots(b).filter((s) => screwsRequired(b, s) > 0);
  const secured = slots.length ? slots.filter((s) => isSecured(b, s)).length / slots.length : 0;
  let rgbZones = 0;
  if (p.fans.some((f) => f.item.visual.rgb)) rgbZones++;
  if (p.cooler?.visual.rgb) rgbZones++;
  if (p.ram.some((r) => r.item.visual.rgb)) rgbZones++;
  if (p.gpu?.visual.rgb) rgbZones++;
  if (p.mb?.visual.rgb) rgbZones++;
  if (p.pcCase?.visual.rgb) rgbZones++;
  if (b.rgb.mode === 'off') rgbZones = 0;
  const boots = post.powers && !post.haltAt;
  return {
    cost: buildCost(b),
    boots,
    postError: post.noPowerReason ?? post.error,
    errors: issues.filter((i) => i.level === 'error').length,
    warnings: issues.filter((i) => i.level === 'warning').length,
    multi: cs?.multi ?? 0,
    single: cs?.single ?? 0,
    ramGb: mem?.capacity ?? 0,
    storageGb: [...p.m2, ...p.bays].reduce((s, d) => s + d.item.specs.capacity, 0),
    formFactor: p.mb?.specs.formFactor ?? null,
    caseType: p.pcCase?.specs.type ?? null,
    wifi: !!p.mb?.specs.wifi || p.expansion?.specs.kind === 'wifi',
    rgbZones,
    cableScore: cableManagementScore(b).score,
    secured,
    panelOn: b.panelOn,
    gamingNoise: gaming.noiseDb,
    gamingCpuTemp: gaming.cpuTemp,
    gamingGpuTemp: gaming.gpuTemp,
    stressCpuTemp: stress.cpuTemp,
    throttles: stress.cpuThrottling || stress.gpuThrottling || !!stress.shutdown,
    wallPowerFull: wallPower(b, estimatePower(b, 1, 1).total),
    airflowScore: analyzeAirflow(b).score,
    fps: (game, res, preset) => {
      const g = GAMES.find((x) => x.id === game)!;
      const r = simulateGame(b, g, res, preset, { cpu: gaming.cpuThrottle, gpu: gaming.gpuThrottle });
      return r ? r.avg : 0;
    },
  };
}

export type Requirement =
  | { kind: 'fps'; game: string; res: Resolution; preset: Preset; min: number }
  | { kind: 'multi'; min: number }
  | { kind: 'ram'; min: number }
  | { kind: 'storage'; min: number }
  | { kind: 'formFactor'; value: string }
  | { kind: 'noise'; max: number }
  | { kind: 'wifi' }
  | { kind: 'rgb'; min: number }
  | { kind: 'cpuTemp'; max: number }
  | { kind: 'gpuTemp'; max: number }
  | { kind: 'airflow'; min: number }
  | { kind: 'power'; max: number }
  | { kind: 'cable'; min: number }
  | { kind: 'budget'; max: number };

export function describeRequirement(r: Requirement): string {
  switch (r.kind) {
    case 'fps': {
      const g = GAMES.find((x) => x.id === r.game)!;
      return `${g.name}: ≥ ${r.min} FPS avg @ ${r.res} ${r.preset}`;
    }
    case 'multi':
      return `CPU multi-thread Sim-Score ≥ ${r.min.toLocaleString()}`;
    case 'ram':
      return `At least ${r.min} GB RAM`;
    case 'storage':
      return `At least ${r.min >= 1000 ? r.min / 1000 + ' TB' : r.min + ' GB'} storage`;
    case 'formFactor':
      return `${r.value} motherboard (small form factor)`;
    case 'noise':
      return `Gaming noise ≤ ${r.max} dB(A)`;
    case 'wifi':
      return 'Wi-Fi connectivity';
    case 'rgb':
      return `RGB lighting on ≥ ${r.min} zones`;
    case 'cpuTemp':
      return `CPU ≤ ${r.max} °C under gaming load`;
    case 'gpuTemp':
      return `GPU ≤ ${r.max} °C under gaming load`;
    case 'airflow':
      return `Airflow score ≥ ${r.min}`;
    case 'power':
      return `Full-load wall power ≤ ${r.max} W`;
    case 'cable':
      return `Cable management score ≥ ${r.min}`;
    case 'budget':
      return `Total parts cost ≤ $${r.max.toLocaleString()}`;
  }
}

export function checkRequirement(m: BuildMetrics, r: Requirement): { ok: boolean; value: string } {
  switch (r.kind) {
    case 'fps': {
      const v = m.fps(r.game, r.res, r.preset);
      return { ok: v >= r.min, value: `${v.toFixed(0)} FPS` };
    }
    case 'multi':
      return { ok: m.multi >= r.min, value: m.multi.toLocaleString() };
    case 'ram':
      return { ok: m.ramGb >= r.min, value: `${m.ramGb} GB` };
    case 'storage':
      return { ok: m.storageGb >= r.min, value: `${m.storageGb} GB` };
    case 'formFactor':
      return { ok: m.formFactor === r.value, value: m.formFactor ?? '-' };
    case 'noise':
      return { ok: m.gamingNoise <= r.max, value: `${m.gamingNoise.toFixed(1)} dB` };
    case 'wifi':
      return { ok: m.wifi, value: m.wifi ? 'yes' : 'no' };
    case 'rgb':
      return { ok: m.rgbZones >= r.min, value: `${m.rgbZones} zones` };
    case 'cpuTemp':
      return { ok: m.gamingCpuTemp <= r.max, value: `${m.gamingCpuTemp.toFixed(0)} °C` };
    case 'gpuTemp':
      return { ok: m.gamingGpuTemp <= r.max, value: `${m.gamingGpuTemp.toFixed(0)} °C` };
    case 'airflow':
      return { ok: m.airflowScore >= r.min, value: String(m.airflowScore) };
    case 'power':
      return { ok: m.wallPowerFull <= r.max, value: `${m.wallPowerFull.toFixed(0)} W` };
    case 'cable':
      return { ok: m.cableScore >= r.min, value: String(m.cableScore) };
    case 'budget':
      return { ok: m.cost <= r.max, value: `$${m.cost.toLocaleString()}` };
  }
}
