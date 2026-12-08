// Performance model. All figures are SIMULATED from specifications using a
// workload model – they are not measured results from physical hardware.

import type { Build } from './build';
import { resolve, storageDevices } from './build';
import type { CpuItem, StorageItem } from '../types/hardware';

/** Relative instructions-per-clock by microarchitecture (Zen 3 = 1.00). */
export const ARCH_IPC: Record<string, { p: number; e: number; smt: number }> = {
  'Zen 2': { p: 0.86, e: 0, smt: 1.25 },
  'Zen 3': { p: 1.0, e: 0, smt: 1.25 },
  'Zen 4': { p: 1.13, e: 0, smt: 1.25 },
  'Zen 5': { p: 1.25, e: 0, smt: 1.22 },
  'Alder Lake': { p: 1.07, e: 0.72, smt: 1.2 },
  'Raptor Lake': { p: 1.1, e: 0.74, smt: 1.2 },
  'Arrow Lake': { p: 1.2, e: 0.95, smt: 1.0 },
  'Sapphire Rapids': { p: 1.05, e: 0, smt: 1.2 },
};

export type Resolution = '1080p' | '1440p' | '4K';
export type Preset = 'low' | 'medium' | 'high' | 'ultra';

export interface GameProfile {
  id: string;
  name: string;
  genre: string;
  gpuBase: number; // fps at 1080p ultra for perfIndex 100
  cpuBase: number; // fps cap for the reference CPU (cpuGameIndex = 1)
  threads: number; // useful threads
  cacheSensitivity: number; // 0..1
  vram: number; // GB at 1080p ultra
}

/** Fictional game workloads used by the benchmark lab. */
export const GAMES: GameProfile[] = [
  { id: 'arena', name: 'Arena Pulse', genre: 'Competitive shooter', gpuBase: 620, cpuBase: 520, threads: 6, cacheSensitivity: 0.9, vram: 4 },
  { id: 'frontier', name: 'Iron Frontier', genre: 'Open-world action', gpuBase: 175, cpuBase: 210, threads: 10, cacheSensitivity: 0.5, vram: 8.5 },
  { id: 'starfall', name: 'Starfall Tactics', genre: 'Grand strategy', gpuBase: 260, cpuBase: 140, threads: 8, cacheSensitivity: 1, vram: 5 },
  { id: 'drift', name: 'Neon Drift', genre: 'Racing', gpuBase: 290, cpuBase: 330, threads: 6, cacheSensitivity: 0.6, vram: 6 },
  { id: 'aftermath', name: 'Aftermath 2087', genre: 'Path-traced RPG', gpuBase: 115, cpuBase: 190, threads: 12, cacheSensitivity: 0.4, vram: 10.5 },
];

const RES_FACTOR: Record<Resolution, number> = { '1080p': 1, '1440p': 0.7, '4K': 0.4 };
const RES_VRAM: Record<Resolution, number> = { '1080p': 1, '1440p': 1.15, '4K': 1.45 };
const PRESET_FACTOR: Record<Preset, number> = { low: 1.95, medium: 1.5, high: 1.18, ultra: 1 };
const PRESET_VRAM: Record<Preset, number> = { low: 0.55, medium: 0.72, high: 0.86, ultra: 1 };
const PRESET_CPU: Record<Preset, number> = { low: 1.12, medium: 1.06, high: 1.02, ultra: 1 };

const IGPU_INDEX: Record<string, number> = {
  'Radeon Graphics (2 CU)': 2.2,
  'UHD Graphics 770': 2.6,
  'Intel Graphics (4 Xe-cores)': 5.5,
};

export interface MemoryConfig {
  channels: number;
  speed: number; // effective MT/s
  cas: number;
  capacity: number; // GB
  type: string;
  rated?: number; // kit rated MT/s (XMP/EXPO)
}

export function memoryConfig(b: Build): MemoryConfig | null {
  const p = resolve(b);
  if (!p.ram.length || !p.mb) return null;
  const capacity = p.ram.reduce((s, r) => s + r.item.specs.capacity / r.item.specs.modules, 0);
  const rated = Math.min(...p.ram.map((r) => r.item.specs.speed));
  const type = p.mb.specs.memoryType;
  const jedec = type === 'DDR4' ? Math.min(rated, 2400) : Math.min(rated, 4800);
  const hasProfile = p.ram.every((r) => r.item.specs.profile);
  let speed = b.bios.xmp && hasProfile ? Math.min(rated, p.mb.specs.maxMemSpeed) : jedec;
  if (p.ram.length > 2 && type !== 'DDR5-RDIMM') speed = Math.min(speed, type === 'DDR4' ? 3600 : 5200); // 2DPC limits
  const cas = b.bios.xmp && hasProfile ? Math.max(...p.ram.map((r) => r.item.specs.cas)) : type === 'DDR4' ? 17 : 40;
  let channels = 1;
  const slots = p.ram.map((r) => r.slot);
  if (p.mb.specs.memorySlots === 2) channels = Math.min(2, p.ram.length);
  else if (p.mb.specs.memorySlots === 4) {
    const a = slots.some((s) => s < 2);
    const bb = slots.some((s) => s >= 2);
    channels = a && bb ? 2 : 1;
  } else channels = Math.min(p.ram.length, p.mb.specs.memorySlots / 2);
  return { channels, speed, cas, capacity, type, rated };
}

export interface CpuScores {
  single: number;
  multi: number;
  gameIndex: number;
}

export function cpuScores(cpu: CpuItem, mem: MemoryConfig | null, throttle = 1): CpuScores {
  const ipc = ARCH_IPC[cpu.specs.arch] ?? { p: 1, e: 0.7, smt: 1.2 };
  const s = cpu.specs;
  const pClock = s.boostClock * throttle;
  const eClock = (s.eBoostClock ?? s.boostClock * 0.75) * throttle;
  const single = Math.round(pClock * ipc.p * 380);
  const smt = s.threads > s.cores ? ipc.smt : 1;
  // all-core clocks are lower than single-core boost
  const allCore = 0.88;
  const raw = s.pCores * pClock * allCore * ipc.p * smt + s.eCores * eClock * allCore * ipc.e;
  // power limited scaling for big core counts
  const powerScale = Math.min(1, Math.pow(s.maxPower / (s.cores * 9), 0.25));
  const multi = Math.round(raw * powerScale * 380);
  // memory influences games
  let memFactor = 0.8;
  if (mem) {
    const bw = (mem.speed * mem.channels) / (mem.type === 'DDR4' ? 2 * 3600 : 2 * 6000);
    const lat = mem.cas / mem.speed / (mem.type === 'DDR4' ? 16 / 3600 : 30 / 6000);
    memFactor = Math.min(1.05, 0.72 + 0.25 * Math.min(1.2, bw) + 0.06 / Math.max(0.7, lat));
    if (mem.channels === 1) memFactor *= 0.86;
  }
  const cacheBonus = 1 + 0.16 * Math.log2(Math.max(4, s.l3Cache) / 32);
  const gameCores = Math.min(s.pCores + s.eCores * 0.4, 12);
  const gameIndex = (pClock * ipc.p * cacheBonus * memFactor * Math.pow(gameCores / 8, 0.25)) / 5.4;
  return { single, multi, gameIndex };
}

export interface GameResult {
  game: GameProfile;
  avg: number;
  low1: number;
  cpuLimit: number;
  gpuLimit: number;
  bottleneck: 'CPU' | 'GPU' | 'VRAM' | 'Balanced';
  vramUsed: number;
  vramTotal: number;
  cpuUsage: number;
  gpuUsage: number;
}

export function gpuIndex(b: Build): { index: number; vram: number; name: string } | null {
  const p = resolve(b);
  if (p.gpu) return { index: p.gpu.specs.perfIndex, vram: p.gpu.specs.vram, name: p.gpu.specs.gpu };
  if (p.cpu?.specs.igpu) return { index: IGPU_INDEX[p.cpu.specs.igpu] ?? 2, vram: 2, name: p.cpu.specs.igpu };
  return null;
}

export function simulateGame(
  b: Build,
  game: GameProfile,
  res: Resolution,
  preset: Preset,
  throttle = { cpu: 1, gpu: 1 },
): GameResult | null {
  const p = resolve(b);
  const g = gpuIndex(b);
  if (!p.cpu || !g) return null;
  const mem = memoryConfig(b);
  const cs = cpuScores(p.cpu, mem, throttle.cpu);
  const cacheBoost = 1 + game.cacheSensitivity * 0.18 * Math.log2(Math.max(4, p.cpu.specs.l3Cache) / 32);
  const threadFit = Math.min(1, Math.pow((p.cpu.specs.threads * 0.8) / game.threads, 0.35));
  let cpuLimit = game.cpuBase * cs.gameIndex * (cacheBoost / (1 + 0.16 * Math.log2(Math.max(4, p.cpu.specs.l3Cache) / 32))) * threadFit * PRESET_CPU[preset];
  if (mem && mem.capacity < 16) cpuLimit *= mem.capacity < 8 ? 0.55 : 0.82;
  const gpuLimit = game.gpuBase * (g.index / 100) * RES_FACTOR[res] * PRESET_FACTOR[preset] * throttle.gpu;
  const vramNeed = game.vram * RES_VRAM[res] * PRESET_VRAM[preset];
  let vramPenalty = 1;
  if (vramNeed > g.vram) vramPenalty = Math.max(0.35, 1 - (vramNeed - g.vram) / g.vram * 0.9);
  const gl = gpuLimit * vramPenalty;
  // soft minimum of the two limits
  const k = 5;
  const avg = Math.pow(Math.pow(cpuLimit, -k) + Math.pow(gl, -k), -1 / k);
  const cpuBound = cpuLimit < gl;
  let lowRatio = cpuBound ? 0.66 + 0.1 * Math.min(1, cacheBoost - 1) * 3 : 0.78;
  if (mem?.channels === 1) lowRatio *= 0.85;
  if (vramPenalty < 1) lowRatio *= 0.6;
  if (mem && mem.capacity < 16) lowRatio *= 0.8;
  const low1 = avg * Math.min(0.88, lowRatio);
  const ratio = cpuLimit / gl;
  const bottleneck = vramPenalty < 0.95 ? 'VRAM' : ratio > 1.15 ? 'GPU' : ratio < 0.87 ? 'CPU' : 'Balanced';
  const gpuUsage = Math.min(99, (avg / gl) * 99);
  const cpuUsage = Math.min(100, (avg / cpuLimit) * Math.min(100, (game.threads / p.cpu.specs.threads) * 100 + 20));
  return {
    game,
    avg,
    low1,
    cpuLimit,
    gpuLimit: gl,
    bottleneck,
    vramUsed: Math.min(g.vram, vramNeed),
    vramTotal: g.vram,
    cpuUsage,
    gpuUsage,
  };
}

/** Synthetic GPU score (simulated). */
export function gpuScore(b: Build, throttle = 1): number {
  const g = gpuIndex(b);
  return g ? Math.round(g.index * 360 * throttle) : 0;
}

export interface RamBench {
  bandwidth: number; // GB/s
  latency: number; // ns
}

export function ramBench(b: Build): RamBench | null {
  const m = memoryConfig(b);
  if (!m) return null;
  const eff = m.type === 'DDR4' ? 0.82 : 0.78;
  const bandwidth = (m.speed * 8 * m.channels * eff) / 1000;
  const latency = (m.cas / (m.speed / 2)) * 1000 + (m.type === 'DDR4' ? 52 : 58);
  return { bandwidth, latency };
}

export interface StorageBench {
  slot: string;
  name: string;
  seqRead: number;
  seqWrite: number;
  rand4kRead: number; // MB/s
  rand4kWrite: number;
}

export function storageBench(b: Build): StorageBench[] {
  const p = resolve(b);
  return storageDevices(b).map(({ slot, item }) => {
    let read = item.specs.read;
    let write = item.specs.write;
    if (slot.startsWith('m2-') && p.mb && (item.specs.pcieGen ?? 0) > p.mb.specs.m2Gen) {
      const cap = p.mb.specs.m2Gen === 4 ? 7400 : 3500;
      read = Math.min(read, cap);
      write = Math.min(write, cap);
    }
    const r4 = rand4k(item);
    return { slot, name: item.name, seqRead: read, seqWrite: write, rand4kRead: r4[0], rand4kWrite: r4[1] };
  });
}

function rand4k(item: StorageItem): [number, number] {
  if (item.specs.kind === 'HDD') return [0.8, 1.4];
  if (item.specs.kind === 'SATA SSD') return [38, 95];
  const gen = item.specs.pcieGen ?? 3;
  return gen >= 5 ? [95, 330] : gen === 4 ? [70, 230] : [55, 160];
}

/** Rough "performance score" for a single item – used by the store filters. */
export function itemPerfScore(item: { category: string; specs: unknown }): number {
  switch (item.category) {
    case 'cpu': {
      const c = item as CpuItem;
      const s = cpuScores(c, { channels: 2, speed: 6000, cas: 30, capacity: 32, type: 'DDR5' });
      return Math.round((s.single / 25 + s.multi / 900) * 1.3);
    }
    case 'gpu':
      return Math.round((item.specs as { perfIndex: number }).perfIndex);
    case 'storage':
      return Math.round(Math.log10((item.specs as { read: number }).read) * 25);
    case 'memory': {
      const m = item.specs as { speed: number; cas: number; capacity: number };
      return Math.round((m.speed / m.cas) * 0.3 + m.capacity * 0.4);
    }
    case 'psu':
      return Math.round((item.specs as { wattage: number }).wattage / 16);
    case 'cooler':
      return Math.round((item.specs as { tdpRating: number }).tdpRating / 4);
    default:
      return 0;
  }
}
