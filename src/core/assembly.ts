// Pure build mutations used by the interactive assembly, assisted mode and
// auto-assembly. All functions return a new Build.

import type { HardwareItem } from '../types/hardware';
import type { Build, PasteState } from './build';
import {
  caseFanSlots,
  chooseRadiatorMount,
  cloneBuild,
  defaultFanDirection,
  dependents,
  fanPosition,
  itemInSlot,
  radiatorSlots,
  resolve,
  screwsRequired,
  stockFans,
  storageDevices,
} from './build';
import { canInstall } from './compatibility';
import { requiredCables } from './cables';
import { catalog } from '../data/catalog';

function touch(b: Build): Build {
  b.updatedAt = Date.now();
  return b;
}

/** Candidate slots for an item category, in recommended order. */
export function candidateSlots(b: Build, item: HardwareItem): string[] {
  const p = resolve(b);
  switch (item.category) {
    case 'case':
    case 'motherboard':
    case 'cpu':
    case 'cooler':
    case 'gpu':
    case 'psu':
    case 'expansion':
      return [item.category];
    case 'memory': {
      const n = p.mb?.specs.memorySlots ?? 4;
      // A2, B2 first (daisy-chain topology), then A1, B1 ...
      const order = n === 2 ? [0, 1] : n === 4 ? [1, 3, 0, 2] : Array.from({ length: n }, (_, i) => i);
      return order.map((i) => `ram-${i}`);
    }
    case 'storage': {
      if (item.specs.formFactor === 'M.2 2280') return Array.from({ length: p.mb?.specs.m2Slots ?? 0 }, (_, i) => `m2-${i}`);
      const total = p.pcCase ? p.pcCase.specs.bays35 + p.pcCase.specs.bays25 : 0;
      const ids = Array.from({ length: total }, (_, i) => `bay-${i}`);
      // 2.5" drives prefer 2.5" bays
      return item.specs.formFactor === '2.5"' && p.pcCase ? [...ids.slice(p.pcCase.specs.bays35), ...ids.slice(0, p.pcCase.specs.bays35)] : ids;
    }
    case 'fan':
      return p.pcCase ? caseFanSlots(p.pcCase).map((s) => s.id) : [];
    default:
      return [];
  }
}

export function validSlots(b: Build, item: HardwareItem): string[] {
  return candidateSlots(b, item).filter((s) => canInstall(b, s, item).ok);
}

export function firstFreeSlot(b: Build, item: HardwareItem): string | null {
  return validSlots(b, item)[0] ?? null;
}

export function install(b0: Build, slot: string, itemId: string): Build {
  const item = catalog.get(itemId);
  if (!item) return b0;
  const chk = canInstall(b0, slot, item);
  if (!chk.ok) throw new Error(chk.reason);
  const b = cloneBuild(b0);
  const [kind, n] = slot.split('-');
  switch (kind) {
    case 'case':
      b.caseId = itemId;
      b.fans = stockFans(item as never);
      b.panelOn = false;
      break;
    case 'motherboard':
      b.motherboardId = itemId;
      break;
    case 'cpu':
      b.cpuId = itemId;
      break;
    case 'cooler': {
      b.coolerId = itemId;
      const p = resolve(b);
      if (p.cooler?.specs.radiatorMm && p.pcCase) b.radiatorMount = chooseRadiatorMount(p.pcCase, p.cooler) ?? undefined;
      else b.radiatorMount = undefined;
      break;
    }
    case 'gpu':
      b.gpuId = itemId;
      break;
    case 'expansion':
      b.expansionId = itemId;
      break;
    case 'psu':
      b.psuId = itemId;
      break;
    case 'ram':
      b.ram[Number(n)] = itemId;
      for (let i = 0; i < b.ram.length; i++) if (b.ram[i] === undefined) b.ram[i] = null;
      break;
    case 'm2':
      b.m2[Number(n)] = itemId;
      for (let i = 0; i < b.m2.length; i++) if (b.m2[i] === undefined) b.m2[i] = null;
      break;
    case 'bay':
      b.bays[Number(n)] = itemId;
      for (let i = 0; i < b.bays.length; i++) if (b.bays[i] === undefined) b.bays[i] = null;
      if (!b.bios.bootOrder.includes(slot)) b.bios.bootOrder.push(slot);
      break;
    case 'fan':
      b.fans[slot] = { itemId, direction: defaultFanDirection(fanPosition(slot)) };
      break;
  }
  if (kind === 'm2' && !b.bios.bootOrder.includes(slot)) b.bios.bootOrder.push(slot);
  b.screws[slot] = 0;
  return touch(b);
}

export function remove(b0: Build, slot: string): Build {
  const deps = dependents(b0, slot);
  if (deps.length) throw new Error(`Remove ${deps.join(', ')} first`);
  const b = cloneBuild(b0);
  const [kind, n] = slot.split('-');
  switch (kind) {
    case 'case':
      b.caseId = undefined;
      b.fans = {};
      b.panelOn = false;
      break;
    case 'motherboard':
      b.motherboardId = undefined;
      b.biosFlashed = false;
      break;
    case 'cpu':
      b.cpuId = undefined;
      break;
    case 'cooler':
      b.coolerId = undefined;
      b.radiatorMount = undefined;
      b.paste = 'none'; // removing the cooler ruins the paste layer
      break;
    case 'gpu':
      b.gpuId = undefined;
      break;
    case 'expansion':
      b.expansionId = undefined;
      break;
    case 'psu':
      b.psuId = undefined;
      break;
    case 'ram':
      b.ram[Number(n)] = null;
      break;
    case 'm2':
      b.m2[Number(n)] = null;
      if (b.osDrive === slot) b.osDrive = undefined;
      break;
    case 'bay':
      b.bays[Number(n)] = null;
      if (b.osDrive === slot) b.osDrive = undefined;
      break;
    case 'fan':
      delete b.fans[slot];
      break;
  }
  b.bios.bootOrder = b.bios.bootOrder.filter((s) => s !== slot);
  delete b.screws[slot];
  // drop cables whose endpoints vanished
  const valid = new Set(requiredCables(b).map((c) => c.id));
  for (const id of Object.keys(b.cables)) if (!valid.has(id)) delete b.cables[id];
  return touch(b);
}

export function driveScrew(b0: Build, slot: string, all = false): Build {
  const b = cloneBuild(b0);
  const need = screwsRequired(b, slot);
  b.screws[slot] = all ? need : Math.min(need, (b.screws[slot] ?? 0) + 1);
  return touch(b);
}

export function setPaste(b0: Build, paste: PasteState): Build {
  const b = cloneBuild(b0);
  b.paste = paste;
  return touch(b);
}

export function connectCable(b0: Build, id: string, opts: { routed?: boolean; tied?: boolean } = {}): Build {
  const b = cloneBuild(b0);
  const prev = b.cables[id] ?? { connected: false, routed: false, tied: false, slack: 0.5 };
  b.cables[id] = { ...prev, connected: true, routed: opts.routed ?? prev.routed, tied: opts.tied ?? prev.tied };
  return touch(b);
}

export function updateCable(b0: Build, id: string, patch: Partial<Build['cables'][string]>): Build {
  const b = cloneBuild(b0);
  const prev = b.cables[id] ?? { connected: false, routed: false, tied: false, slack: 0.5 };
  b.cables[id] = { ...prev, ...patch };
  if (!b.cables[id].connected) {
    b.cables[id].tied = false;
  }
  return touch(b);
}

/**
 * Ordered list of steps that assemble `parts` into `b` (auto-assembly).
 * Each step is applied with `applyStep` so the UI can animate them one by one.
 */
export type Step =
  | { kind: 'install'; slot: string; itemId: string }
  | { kind: 'paste'; paste: PasteState }
  | { kind: 'screws'; slot: string }
  | { kind: 'cable'; id: string }
  | { kind: 'panel'; on: boolean }
  | { kind: 'xmp' }
  | { kind: 'flash' };

export function planAutoAssembly(b0: Build, parts: string[]): Step[] {
  let b = cloneBuild(b0);
  const steps: Step[] = [];
  const order = ['case', 'psu', 'motherboard', 'cpu', 'cooler', 'memory', 'storage', 'gpu', 'expansion', 'fan'];
  const items = parts.map((id) => catalog.get(id)).filter(Boolean) as HardwareItem[];
  items.sort((a, c) => order.indexOf(a.category) - order.indexOf(c.category));
  if (b.panelOn) {
    steps.push({ kind: 'panel', on: false });
    b.panelOn = false;
  }
  for (const it of items) {
    const count = it.category === 'memory' ? it.specs.modules : 1;
    for (let k = 0; k < count; k++) {
      if (it.category === 'cooler' && b.paste === 'none') {
        steps.push({ kind: 'paste', paste: 'pea' });
        b = setPaste(b, 'pea');
      }
      const slot = firstFreeSlot(b, it);
      if (!slot) continue;
      steps.push({ kind: 'install', slot, itemId: it.id });
      b = install(b, slot, it.id);
      if (screwsRequired(b, slot) > 0) {
        steps.push({ kind: 'screws', slot });
        b = driveScrew(b, slot, true);
      }
    }
  }
  // fans that came with the case
  for (const s of Object.keys(b.fans)) {
    if (screwsRequired(b, s) > (b.screws[s] ?? 0)) {
      steps.push({ kind: 'screws', slot: s });
      b = driveScrew(b, s, true);
    }
  }
  for (const c of requiredCables(b)) if (!b.cables[c.id]?.connected) steps.push({ kind: 'cable', id: c.id });
  const p = resolve(b);
  if (p.cpu && p.mb && p.cpu.releaseYear > p.mb.releaseYear && !b.biosFlashed) steps.push({ kind: 'flash' });
  if (p.ram.length && p.ram.every((r) => r.item.specs.profile)) steps.push({ kind: 'xmp' });
  steps.push({ kind: 'panel', on: true });
  return steps;
}

export function applyStep(b: Build, s: Step): Build {
  switch (s.kind) {
    case 'install':
      return install(b, s.slot, s.itemId);
    case 'paste':
      return setPaste(b, s.paste);
    case 'screws':
      return driveScrew(b, s.slot, true);
    case 'cable':
      return connectCable(b, s.id, { routed: true, tied: true });
    case 'panel': {
      const c = cloneBuild(b);
      c.panelOn = s.on;
      return touch(c);
    }
    case 'xmp': {
      const c = cloneBuild(b);
      c.bios.xmp = true;
      return touch(c);
    }
    case 'flash': {
      const c = cloneBuild(b);
      c.biosFlashed = true;
      return touch(c);
    }
  }
}

/** Fully assemble a parts list in one go (no animation) – used by tests. */
export function autoAssemble(b: Build, parts: string[], installOs = true): Build {
  let out = b;
  for (const s of planAutoAssembly(b, parts)) out = applyStep(out, s);
  if (installOs) {
    const drives = storageDevices(out);
    if (drives.length) {
      out = cloneBuild(out);
      out.osDrive = drives[0].slot;
    }
  }
  return out;
}

export { itemInSlot, radiatorSlots };
