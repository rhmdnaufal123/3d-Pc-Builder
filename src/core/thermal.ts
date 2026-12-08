// Lumped-capacitance thermal model of the case, CPU and GPU.
// It is a game simulation tuned to plausible behaviour, not a CFD solver.

import type { Build, FanProfile, PasteState } from './build';
import { resolve } from './build';
import { isConnected } from './cables';
import { estimatePower } from './power';

export const PASTE_FACTOR: Record<PasteState, number> = { none: 1.9, pea: 1.0, x: 0.98, spread: 1.03, excess: 1.1 };

const DENSITY: Record<string, number> = {
  'Raptor Lake': 1.4,
  'Alder Lake': 1.2,
  'Arrow Lake': 1.15,
  'Sapphire Rapids': 0.9,
  'Zen 2': 1.1,
  'Zen 3': 1.25,
  'Zen 4': 1.4,
  'Zen 5': 1.25,
};

export function fanCurve(profile: FanProfile, temp: number): number {
  const clamp = (v: number, lo: number) => Math.max(lo, Math.min(1, v));
  switch (profile) {
    case 'silent':
      return clamp((temp - 50) / 40, 0.2);
    case 'standard':
      return clamp((temp - 40) / 40, 0.3);
    case 'performance':
      return clamp((temp - 30) / 35, 0.5);
    case 'full':
      return 1;
  }
}

export interface AirflowInfo {
  intakeCfm: number;
  exhaustCfm: number;
  effectiveCfm: number;
  pressure: 'positive' | 'negative' | 'balanced';
  streams: { slot: string; direction: 'intake' | 'exhaust'; cfm: number; spinning: boolean }[];
  radiator: { mount: string; direction: 'intake' | 'exhaust'; cfm: number } | null;
  score: number; // 0..100 airflow quality
}

export function analyzeAirflow(b: Build, fanPct = 1): AirflowInfo {
  const p = resolve(b);
  const streams: AirflowInfo['streams'] = [];
  let intake = 0;
  let exhaust = 0;
  let penalty = 1;
  for (const f of p.fans) {
    const spinning = isConnected(b, `fan-${f.slot}`);
    const cfm = spinning ? f.item.specs.airflowCfm * fanPct : 0;
    streams.push({ slot: f.slot, direction: f.direction, cfm, spinning });
    if (f.direction === 'intake') intake += cfm;
    else exhaust += cfm;
    if ((f.position === 'top' || f.position === 'rear') && f.direction === 'intake') penalty *= 0.93;
    if ((f.position === 'front' || f.position === 'bottom') && f.direction === 'exhaust') penalty *= 0.95;
  }
  let radiator: AirflowInfo['radiator'] = null;
  if (p.cooler?.specs.radiatorMm && b.radiatorMount) {
    const spinning = isConnected(b, 'cpu-fan');
    const dir = b.radiatorMount === 'top' ? 'exhaust' : 'intake';
    const cfm = spinning ? p.cooler.specs.fans * 50 * fanPct * 0.75 : 0; // radiator restriction
    radiator = { mount: b.radiatorMount, direction: dir, cfm };
    if (dir === 'intake') intake += cfm;
    else exhaust += cfm;
  }
  const caseFactor = p.pcCase?.specs.airflow ?? 1;
  const passive = p.pcCase?.specs.type === 'Open Frame' ? 400 : 18 * caseFactor;
  const effective = (Math.min(intake, exhaust) + 0.55 * Math.abs(intake - exhaust)) * caseFactor * penalty + passive;
  const diff = intake - exhaust;
  const pressure = Math.abs(diff) < 15 ? 'balanced' : diff > 0 ? 'positive' : 'negative';
  const score = Math.round(Math.max(0, Math.min(100, (effective / 220) * 100 * (pressure === 'negative' ? 0.9 : 1))));
  return { intakeCfm: intake, exhaustCfm: exhaust, effectiveCfm: effective, pressure, streams, radiator, score };
}

export interface ThermalReadings {
  ambient: number;
  caseTemp: number;
  cpuTemp: number;
  gpuTemp: number;
  cpuPower: number;
  gpuPower: number;
  caseFanPct: number;
  cpuFanPct: number;
  gpuFanPct: number;
  pumpPct: number;
  cpuThrottle: number; // 1 = no throttling, <1 = throttled performance factor
  gpuThrottle: number;
  cpuThrottling: boolean;
  gpuThrottling: boolean;
  shutdown: string | null; // reason when the system shuts down
  noiseDb: number;
  coolingEfficiency: number; // 0..100
}

export class ThermalSim {
  private b: Build;
  ambient: number;
  cpuT: number;
  gpuT: number;
  caseT: number;
  private shutdown: string | null = null;
  private overTempTime = 0;

  constructor(b: Build, ambient = 25) {
    this.b = b;
    this.ambient = ambient;
    this.cpuT = ambient + 8;
    this.gpuT = ambient + 6;
    this.caseT = ambient + 2;
  }

  setBuild(b: Build) {
    this.b = b;
  }

  reset() {
    this.cpuT = this.ambient + 8;
    this.gpuT = this.ambient + 6;
    this.caseT = this.ambient + 2;
    this.shutdown = null;
    this.overTempTime = 0;
  }

  /** Advance the simulation by dt seconds (sim time) at the given loads (0..1). */
  step(dt: number, cpuLoad: number, gpuLoad: number): ThermalReadings {
    const b = this.b;
    const p = resolve(b);
    const profile = b.bios.fanProfile;
    const caseFanPct = fanCurve(profile, Math.max(this.cpuT, this.gpuT - 10));
    const air = analyzeAirflow(b, caseFanPct);
    const cpuFanOn = isConnected(b, 'cpu-fan');
    const pumpOn = !p.cooler?.specs.radiatorMm || isConnected(b, 'pump');
    const cpuFanPct = cpuFanOn ? fanCurve(profile, this.cpuT) : 0;

    const pw = estimatePower(b, cpuLoad, gpuLoad);
    let cpuPower = p.cpu ? pw.cpu : 0;
    let gpuPower = p.gpu ? pw.gpu : 0;

    // --- CPU ------------------------------------------------------------
    let cpuThrottle = 1;
    let cpuThrottling = false;
    let cpuTarget = this.caseT;
    if (p.cpu) {
      const density = p.cpu.specs.socket === 'sTR5' ? 0.8 : DENSITY[p.cpu.specs.arch] ?? 1.2;
      let r: number;
      if (!p.cooler) r = 2.2;
      else {
        r = 55 / p.cooler.specs.tdpRating;
        r *= 1 + 0.7 * (1 - cpuFanPct);
        if (!cpuFanOn) r *= p.cooler.specs.radiatorMm ? 2.2 : 3.2;
        if (!pumpOn) r = 1.1;
      }
      r *= PASTE_FACTOR[b.paste] * density;
      const intakeAir = p.cooler?.specs.radiatorMm && b.radiatorMount !== 'top' ? this.ambient + 1 : this.caseT;
      const tj = p.cpu.specs.tjMax;
      const minPower = Math.max(20, p.cpu.specs.tdp * 0.25);
      cpuTarget = intakeAir + cpuPower * r;
      if (cpuTarget > tj - 0.5 && this.cpuT >= tj - 2) {
        const allowed = (tj - 0.5 - intakeAir) / r;
        if (allowed < minPower) {
          // even the lowest P-state cannot be held: temperature keeps rising
          cpuThrottle = 0.3;
          cpuPower = minPower;
          cpuThrottling = true;
          cpuTarget = intakeAir + minPower * r + 10;
        } else if (allowed < cpuPower) {
          cpuThrottle = Math.pow(allowed / cpuPower, 0.4);
          cpuPower = allowed;
          cpuThrottling = true;
          cpuTarget = tj - 0.5;
        }
      }
      this.cpuT += (cpuTarget - this.cpuT) * (1 - Math.exp(-dt / 3.5));
      this.cpuT = Math.min(this.cpuT, tj + 18);
      if (this.cpuT > tj + 8) this.overTempTime += dt;
      else this.overTempTime = Math.max(0, this.overTempTime - dt);
      if (this.overTempTime > 2 && !this.shutdown) this.shutdown = 'CPU over-temperature protection (THERMTRIP)';
    }

    // --- GPU ------------------------------------------------------------
    let gpuThrottle = 1;
    let gpuThrottling = false;
    let gpuFanPct = 0;
    if (p.gpu) {
      const g = p.gpu.specs;
      gpuFanPct = Math.max(0, Math.min(1, (this.gpuT - 50) / 30));
      const coolFactor = (g.fans >= 3 ? 1.15 : 1) * Math.pow(g.slots / 2.5, 0.3);
      const r = (36 / (g.tbp * coolFactor)) * (1 + 0.6 * (1 - gpuFanPct));
      const target = this.caseT + gpuPower * r;
      const limit = 86;
      let t = target;
      if (target > limit && this.gpuT >= limit - 2) {
        const allowed = (limit - this.caseT) / r;
        gpuThrottle = Math.pow(Math.max(0.2, allowed / gpuPower), 0.45);
        gpuPower = Math.max(0, allowed);
        gpuThrottling = true;
        t = limit;
      }
      this.gpuT += (t - this.gpuT) * (1 - Math.exp(-dt / 8));
    }

    // --- Case air -------------------------------------------------------
    let heat = gpuPower + pw.board + pw.memory + pw.storage + pw.expansion;
    if (!(p.cooler?.specs.radiatorMm && b.radiatorMount === 'top')) heat += cpuPower;
    const caseTarget = this.ambient + Math.min(45, (1.76 * 0.75 * heat) / Math.max(5, air.effectiveCfm));
    this.caseT += (caseTarget - this.caseT) * (1 - Math.exp(-dt / 20));

    // --- PSU protection -------------------------------------------------
    if (p.psu && !this.shutdown) {
      const draw = cpuPower + gpuPower + pw.board + pw.memory + pw.storage + pw.fans + pw.cooling + pw.expansion;
      if (draw > p.psu.specs.wattage * 1.05) this.shutdown = `PSU over-current protection tripped (${Math.round(draw)} W on a ${p.psu.specs.wattage} W unit)`;
    }

    // --- Noise ----------------------------------------------------------
    const sources: number[] = [];
    for (const f of p.fans) if (isConnected(b, `fan-${f.slot}`)) sources.push(f.item.specs.noiseDb + 50 * Math.log10(Math.max(0.15, caseFanPct)));
    if (p.cooler && cpuFanOn)
      for (let i = 0; i < p.cooler.specs.fans; i++) sources.push(p.cooler.specs.noiseDb + 50 * Math.log10(Math.max(0.15, cpuFanPct)));
    if (p.cooler?.specs.radiatorMm && pumpOn) sources.push(22);
    if (p.gpu) sources.push(gpuFanPct > 0.05 ? 28 + 16 * gpuFanPct : 12);
    if (p.psu) sources.push(18 + 8 * Math.min(1, (cpuPower + gpuPower) / p.psu.specs.wattage));
    const noiseDb = sources.length ? 10 * Math.log10(sources.reduce((s, l) => s + Math.pow(10, l / 10), 0)) : 0;

    const coolingEfficiency = p.cpu
      ? Math.round(Math.max(0, Math.min(100, 100 - ((this.cpuT - this.ambient) / Math.max(1, p.cpu.specs.tjMax - this.ambient)) * 70 - (cpuThrottling ? 20 : 0))))
      : 0;

    return {
      ambient: this.ambient,
      caseTemp: this.caseT,
      cpuTemp: this.cpuT,
      gpuTemp: this.gpuT,
      cpuPower,
      gpuPower,
      caseFanPct,
      cpuFanPct,
      gpuFanPct,
      pumpPct: p.cooler?.specs.radiatorMm ? (pumpOn ? 1 : 0) : 0,
      cpuThrottle,
      gpuThrottle,
      cpuThrottling,
      gpuThrottling,
      shutdown: this.shutdown,
      noiseDb,
      coolingEfficiency,
    };
  }

  /** Run to steady state (used for quick estimates in career / challenges). */
  settle(cpuLoad: number, gpuLoad: number, seconds = 240): ThermalReadings {
    let r!: ThermalReadings;
    for (let t = 0; t < seconds; t += 0.5) r = this.step(0.5, cpuLoad, gpuLoad);
    return r;
  }
}
