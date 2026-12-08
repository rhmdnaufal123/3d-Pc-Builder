import type { Build } from './build';
import { resolve } from './build';

export interface PowerBreakdown {
  cpu: number;
  gpu: number;
  board: number;
  memory: number;
  storage: number;
  fans: number;
  cooling: number;
  expansion: number;
  total: number;
  /** Short GPU power excursions (transients) – ATX 3.x PSUs are specified for 2x. */
  transientPeak: number;
}

/**
 * Estimate DC power draw for a load level (0 = idle, 1 = full stress).
 * The CPU figure uses PL2 / PPT, the GPU figure uses total board power.
 */
export function estimatePower(b: Build, cpuLoad = 1, gpuLoad = 1): PowerBreakdown {
  const p = resolve(b);
  const powerScale = b.bios.powerLimit === 'eco' ? 0.65 : b.bios.powerLimit === 'unlimited' ? 1.15 : 1;
  // 3D V-Cache parts are voltage-limited and draw well below their PPT
  const cpuMax = p.cpu ? p.cpu.specs.maxPower * powerScale * (p.cpu.specs.l3Cache >= 96 && p.cpu.specs.cores <= 8 ? 0.62 : 1) : 0;
  const cpuIdle = p.cpu ? Math.max(8, p.cpu.specs.tdp * 0.12) : 0;
  const cpu = cpuIdle + (cpuMax - cpuIdle) * cpuLoad;
  const gpuMax = p.gpu ? p.gpu.specs.tbp : 0;
  const gpu = p.gpu ? gpuMax * 0.06 + gpuMax * 0.94 * gpuLoad : 0;
  const board = p.mb ? (p.mb.specs.formFactor === 'CEB' ? 70 : 40) : 0;
  const memory = p.ram.reduce((s, r) => s + (r.item.specs.type === 'DDR4' ? 3 : 5), 0);
  const storage = [...p.m2, ...p.bays].reduce((s, d) => s + d.item.specs.power, 0);
  const fans = p.fans.length * 2.5;
  const cooling = p.cooler ? (p.cooler.specs.radiatorMm ? 6 : 0) + p.cooler.specs.fans * 2.5 : 0;
  const expansion = p.expansion ? p.expansion.specs.power : 0;
  const total = cpu + gpu + board + memory + storage + fans + cooling + expansion;
  const transientPeak = total - gpu + gpu * (p.gpu && p.gpu.specs.tbp >= 300 ? 1.9 : 1.5);
  return { cpu, gpu, board, memory, storage, fans, cooling, expansion, total, transientPeak };
}

export function efficiencyAt(eff: string, loadFrac: number): number {
  const base: Record<string, number> = {
    '80 Plus White': 0.82,
    '80 Plus Bronze': 0.85,
    '80 Plus Silver': 0.87,
    '80 Plus Gold': 0.9,
    '80 Plus Platinum': 0.92,
    '80 Plus Titanium': 0.94,
  };
  const peak = base[eff] ?? 0.85;
  // efficiency curve: lower at very light and very heavy loads
  const penalty = loadFrac < 0.2 ? (0.2 - loadFrac) * 0.25 : loadFrac > 0.6 ? (loadFrac - 0.6) * 0.06 : 0;
  return Math.max(0.6, peak - penalty);
}

/** Wall draw (AC) for a DC load. */
export function wallPower(b: Build, dc: number): number {
  const p = resolve(b);
  if (!p.psu) return dc;
  return dc / efficiencyAt(p.psu.specs.efficiency, dc / p.psu.specs.wattage);
}
