import type { Build, CableState } from './build';
import { resolve } from './build';
import { gpuPcieLeads } from './compatibility';

export type CableKind =
  | 'atx24'
  | 'eps'
  | 'pcie8'
  | 'hpwr'
  | 'sata-power'
  | 'sata-data'
  | 'fan'
  | 'cpu-fan'
  | 'pump'
  | 'argb'
  | 'front-panel'
  | 'usb'
  | 'audio';

export interface CableSpec {
  id: string;
  kind: CableKind;
  label: string;
  from: string; // anchor id (resolved by the 3D layout)
  to: string;
  power: boolean; // a PSU cable (routes from the PSU)
  essential: boolean; // needed to POST / for the target device to work
  color: string;
}

export const CABLE_INFO: Record<CableKind, { name: string; color: string; pins: string }> = {
  atx24: { name: '24-pin ATX', color: '#1c1c1c', pins: '24-pin' },
  eps: { name: 'CPU EPS 8-pin', color: '#1c1c1c', pins: '4+4-pin' },
  pcie8: { name: 'PCIe 8-pin', color: '#1c1c1c', pins: '6+2-pin' },
  hpwr: { name: '12V-2x6 (16-pin)', color: '#1c1c1c', pins: '12+4-pin' },
  'sata-power': { name: 'SATA power', color: '#262626', pins: '15-pin' },
  'sata-data': { name: 'SATA data', color: '#c21f2e', pins: '7-pin' },
  fan: { name: 'Fan 4-pin PWM', color: '#111111', pins: '4-pin' },
  'cpu-fan': { name: 'CPU_FAN 4-pin', color: '#111111', pins: '4-pin' },
  pump: { name: 'AIO pump', color: '#111111', pins: '3-pin' },
  argb: { name: 'ARGB 5V 3-pin', color: '#e6e6e6', pins: '3-pin' },
  'front-panel': { name: 'Front panel (PWR/RST/LED)', color: '#2b2b2b', pins: '9-pin' },
  usb: { name: 'USB 3.2 header', color: '#1a3f8f', pins: '19-pin' },
  audio: { name: 'HD Audio', color: '#2b2b2b', pins: '9-pin' },
};

export function requiredCables(b: Build): CableSpec[] {
  const p = resolve(b);
  const out: CableSpec[] = [];
  const add = (id: string, kind: CableKind, label: string, from: string, to: string, essential: boolean) =>
    out.push({ id, kind, label, from, to, essential, power: ['atx24', 'eps', 'pcie8', 'hpwr', 'sata-power'].includes(kind), color: CABLE_INFO[kind].color });

  if (p.psu && p.mb) {
    add('atx24', 'atx24', '24-pin motherboard power', 'psu:main', 'mb:atx24', true);
    add('eps-1', 'eps', 'CPU EPS 8-pin #1', 'psu:main', 'mb:eps1', true);
    if (p.cpu && p.cpu.specs.maxPower > 200 && p.psu.specs.connectors.eps >= 2)
      add('eps-2', 'eps', 'CPU EPS 8-pin #2', 'psu:main', 'mb:eps2', false);
  }
  if (p.psu && p.gpu) {
    const need = gpuPcieLeads(b);
    if (need.hpwr > 0) {
      if (p.psu.specs.connectors.hpwr >= need.hpwr) add('gpu-hpwr', 'hpwr', 'GPU 12V-2x6 power', 'psu:main', 'gpu:power', true);
      else add('gpu-hpwr', 'hpwr', 'GPU 16-pin via 8-pin adapter', 'psu:main', 'gpu:power', true);
    }
    for (let i = 0; i < need.eight; i++) add(`gpu-pcie-${i}`, 'pcie8', `GPU PCIe 8-pin #${i + 1}`, 'psu:main', 'gpu:power', true);
  }
  if (p.mb) {
    for (const d of p.bays) {
      if (p.psu) add(`sata-pwr-${d.slot}`, 'sata-power', `SATA power → ${d.item.name}`, 'psu:main', `bay-${d.slot}:conn`, true);
      add(`sata-data-${d.slot}`, 'sata-data', `SATA data → ${d.item.name}`, 'mb:sata', `bay-${d.slot}:conn`, true);
    }
    for (const f of p.fans) add(`fan-${f.slot}`, 'fan', `${f.slot.replace('fan-', '').replace('-', ' fan ')} → SYS_FAN`, `${f.slot}:conn`, 'mb:sysfan', true);
    if (p.cooler) {
      add('cpu-fan', 'cpu-fan', 'Cooler fans → CPU_FAN', 'cooler:fan', 'mb:cpufan', true);
      if (p.cooler.specs.radiatorMm) add('pump', 'pump', 'Pump → AIO_PUMP', 'cooler:pump', 'mb:pump', true);
    }
    const rgbParts: string[] = [];
    if (p.fans.some((f) => f.item.visual.rgb)) rgbParts.push('fans');
    if (p.cooler?.visual.rgb) rgbParts.push('cooler');
    if (p.pcCase?.visual.rgb) rgbParts.push('case');
    for (const z of rgbParts) add(`argb-${z}`, 'argb', `${z[0].toUpperCase() + z.slice(1)} ARGB → 5V header`, `${z}:argb`, 'mb:argb', false);
    if (p.pcCase) {
      add('front-panel', 'front-panel', 'Front panel switches & LEDs', 'case:io', 'mb:fpanel', true);
      add('usb3', 'usb', 'Front USB 3.2 ports', 'case:io', 'mb:usb', false);
      add('hd-audio', 'audio', 'Front audio jacks', 'case:io', 'mb:audio', false);
    }
  }
  return out;
}

export function cableState(b: Build, id: string): CableState {
  return b.cables[id] ?? { connected: false, routed: false, tied: false, slack: 0.5 };
}

export function isConnected(b: Build, id: string): boolean {
  return !!b.cables[id]?.connected;
}

export interface CableScore {
  score: number; // 0..100
  connected: number;
  total: number;
  notes: string[];
}

/** Cable-management score based on routing, ties, slack and unused cables. */
export function cableManagementScore(b: Build): CableScore {
  const specs = requiredCables(b);
  const p = resolve(b);
  const notes: string[] = [];
  if (!specs.length) return { score: 0, connected: 0, total: 0, notes: ['No cables yet'] };
  let pts = 0;
  let max = 0;
  let connected = 0;
  for (const c of specs) {
    const st = cableState(b, c.id);
    const w = c.power ? 3 : 1;
    max += w * 4;
    if (!st.connected) continue;
    connected++;
    pts += w; // connected
    if (st.routed) pts += w * 1.5;
    if (st.tied) pts += w;
    const slackOk = st.slack >= 0.15 && st.slack <= 0.55;
    if (slackOk) pts += w * 0.5;
  }
  let score = (pts / max) * 100;
  const unrouted = specs.filter((c) => c.power && cableState(b, c.id).connected && !cableState(b, c.id).routed).length;
  if (unrouted) notes.push(`${unrouted} power cable(s) run through the main chamber – route them behind the tray.`);
  const untied = specs.filter((c) => cableState(b, c.id).connected && !cableState(b, c.id).tied).length;
  if (untied) notes.push(`${untied} cable(s) without cable ties.`);
  const taut = specs.filter((c) => cableState(b, c.id).connected && cableState(b, c.id).slack < 0.15).length;
  if (taut) notes.push(`${taut} cable(s) pulled too tight – strain on connectors.`);
  const loose = specs.filter((c) => cableState(b, c.id).connected && cableState(b, c.id).slack > 0.55).length;
  if (loose) notes.push(`${loose} cable(s) with too much slack.`);
  if (p.psu && p.psu.specs.modular !== 'Full') {
    const used = specs.filter((c) => c.power && cableState(b, c.id).connected).length;
    const supplied = 1 + p.psu.specs.connectors.eps + p.psu.specs.connectors.pcie8 + Math.ceil(p.psu.specs.connectors.sata / 3);
    const unused = Math.max(0, supplied - used);
    const penalty = unused * (p.psu.specs.modular === 'Non' ? 4 : 2);
    if (unused) notes.push(`${unused} unused ${p.psu.specs.modular === 'Non' ? 'non-modular' : 'semi-modular'} PSU lead(s) must be stuffed away (−${penalty}).`);
    score -= penalty;
  }
  if (connected < specs.length) notes.push(`${specs.length - connected} cable(s) not connected.`);
  return { score: Math.max(0, Math.min(100, Math.round(score))), connected, total: specs.length, notes };
}
