// The Build is the single source of truth for a PC under assembly. Every
// subsystem (3D assembly, compatibility, cables, BIOS, thermal, benchmark,
// career) reads from it; mutations go through the store actions.

import { catalog } from '../data/catalog';
import type {
  CaseItem,
  Category,
  CoolerItem,
  CpuItem,
  GpuItem,
  HardwareItem,
  MemoryItem,
  MotherboardItem,
  PsuItem,
  StorageItem,
  FanItem,
  ExpansionItem,
} from '../types/hardware';

export type FanDirection = 'intake' | 'exhaust';
export type FanPosition = 'front' | 'top' | 'rear' | 'bottom';
export type PasteState = 'none' | 'pea' | 'x' | 'spread' | 'excess';
export type RadiatorMount = 'front' | 'top' | 'side' | 'bottom';

export interface FanState {
  itemId: string;
  direction: FanDirection;
}

export interface CableState {
  connected: boolean;
  routed: boolean; // routed behind the motherboard tray
  tied: boolean; // secured with cable ties
  slack: number; // 0 (taut) .. 1 (loose)
}

export type FanProfile = 'silent' | 'standard' | 'performance' | 'full';

export interface BiosSettings {
  xmp: boolean;
  fanProfile: FanProfile;
  bootOrder: string[]; // storage slot ids
  powerLimit: 'eco' | 'stock' | 'unlimited';
}

export type RgbMode = 'off' | 'static' | 'rainbow' | 'breathing' | 'wave' | 'gradient' | 'cycle' | 'music';
export type RgbZone = 'case' | 'fans' | 'cooler' | 'memory' | 'gpu' | 'motherboard' | 'strip';
export const RGB_ZONES: RgbZone[] = ['fans', 'cooler', 'memory', 'gpu', 'motherboard', 'case', 'strip'];

export interface RgbSettings {
  mode: RgbMode;
  color: string;
  color2: string;
  brightness: number; // 0..1
  speed: number; // 0.1..3
  direction: 1 | -1;
  zones: Record<RgbZone, { enabled: boolean; color: string | null }>;
}

export interface Build {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  caseId?: string;
  motherboardId?: string;
  cpuId?: string;
  coolerId?: string;
  radiatorMount?: RadiatorMount;
  ram: (string | null)[];
  gpuId?: string;
  expansionId?: string;
  m2: (string | null)[];
  bays: (string | null)[];
  psuId?: string;
  fans: Record<string, FanState>;
  screws: Record<string, number>;
  paste: PasteState;
  cables: Record<string, CableState>;
  panelOn: boolean;
  biosFlashed: boolean;
  osDrive?: string; // slot id of the drive the OS is installed on
  bios: BiosSettings;
  rgb: RgbSettings;
}

export function defaultRgb(): RgbSettings {
  const zones = {} as RgbSettings['zones'];
  for (const z of RGB_ZONES) zones[z] = { enabled: true, color: null };
  return { mode: 'rainbow', color: '#00d0ff', color2: '#ff2bd6', brightness: 0.85, speed: 1, direction: 1, zones };
}

export function newBuild(name = 'New Build'): Build {
  const now = Date.now();
  return {
    id: 'b-' + now.toString(36) + Math.random().toString(36).slice(2, 6),
    name,
    createdAt: now,
    updatedAt: now,
    ram: [],
    m2: [],
    bays: [],
    fans: {},
    screws: {},
    paste: 'none',
    cables: {},
    panelOn: false,
    biosFlashed: false,
    bios: { xmp: false, fanProfile: 'standard', bootOrder: [], powerLimit: 'stock' },
    rgb: defaultRgb(),
  };
}

/** Resolved, typed view of a build's parts. */
export interface Parts {
  pcCase?: CaseItem;
  mb?: MotherboardItem;
  cpu?: CpuItem;
  cooler?: CoolerItem;
  ram: { slot: number; item: MemoryItem }[];
  gpu?: GpuItem;
  expansion?: ExpansionItem;
  m2: { slot: number; item: StorageItem }[];
  bays: { slot: number; item: StorageItem }[];
  psu?: PsuItem;
  fans: { slot: string; item: FanItem; direction: FanDirection; position: FanPosition }[];
}

export function resolve(b: Build): Parts {
  const ram: Parts['ram'] = [];
  b.ram.forEach((id, slot) => {
    const it = catalog.getAs(id, 'memory');
    if (it) ram.push({ slot, item: it });
  });
  const m2: Parts['m2'] = [];
  b.m2.forEach((id, slot) => {
    const it = catalog.getAs(id, 'storage');
    if (it) m2.push({ slot, item: it });
  });
  const bays: Parts['bays'] = [];
  b.bays.forEach((id, slot) => {
    const it = catalog.getAs(id, 'storage');
    if (it) bays.push({ slot, item: it });
  });
  const fans: Parts['fans'] = [];
  for (const [slot, st] of Object.entries(b.fans)) {
    const it = catalog.getAs(st.itemId, 'fan');
    if (it) fans.push({ slot, item: it, direction: st.direction, position: fanPosition(slot) });
  }
  return {
    pcCase: catalog.getAs(b.caseId, 'case'),
    mb: catalog.getAs(b.motherboardId, 'motherboard'),
    cpu: catalog.getAs(b.cpuId, 'cpu'),
    cooler: catalog.getAs(b.coolerId, 'cooler'),
    ram,
    gpu: catalog.getAs(b.gpuId, 'gpu'),
    expansion: catalog.getAs(b.expansionId, 'expansion'),
    m2,
    bays,
    psu: catalog.getAs(b.psuId, 'psu'),
    fans,
  };
}

export function fanPosition(slotId: string): FanPosition {
  return slotId.split('-')[1] as FanPosition;
}

// ---------------------------------------------------------------------------
// Slot ids. A slot id identifies one physical mounting location.
//  case | motherboard | cpu | cooler | gpu | expansion | psu
//  ram-N | m2-N | bay-N | fan-<pos>-N
// ---------------------------------------------------------------------------

export function slotCategory(slot: string): Category {
  if (slot.startsWith('ram-')) return 'memory';
  if (slot.startsWith('m2-') || slot.startsWith('bay-')) return 'storage';
  if (slot.startsWith('fan-')) return 'fan';
  return slot as Category;
}

export function slotLabel(slot: string): string {
  const [a, b, c] = slot.split('-');
  switch (a) {
    case 'ram':
      return `DIMM slot ${dimmName(Number(b))}`;
    case 'm2':
      return `M.2 slot ${Number(b) + 1}`;
    case 'bay':
      return `Drive bay ${Number(b) + 1}`;
    case 'fan':
      return `${b[0].toUpperCase() + b.slice(1)} fan ${Number(c) + 1}`;
    case 'motherboard':
      return 'Motherboard tray';
    case 'cpu':
      return 'CPU socket';
    case 'gpu':
      return 'PCIe x16 slot 1';
    case 'expansion':
      return 'PCIe slot 2';
    case 'psu':
      return 'PSU mount';
    case 'cooler':
      return 'Cooler mount';
    case 'case':
      return 'Workbench';
  }
  return slot;
}

export function dimmName(i: number): string {
  const names = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2'];
  return names[i] ?? String(i + 1);
}

/** Bay kinds: the first `bays35` bays take 3.5"/2.5" drives, the rest 2.5" only. */
export function bayKind(pcCase: CaseItem, bay: number): '3.5' | '2.5' {
  return bay < pcCase.specs.bays35 ? '3.5' : '2.5';
}

/** Fan slots available on a case (excluding those occupied by a radiator). */
export function caseFanSlots(pcCase: CaseItem): { id: string; position: FanPosition; index: number }[] {
  const out: { id: string; position: FanPosition; index: number }[] = [];
  const fs = pcCase.specs.fanSlots;
  (['front', 'top', 'rear', 'bottom'] as FanPosition[]).forEach((p) => {
    for (let i = 0; i < fs[p]; i++) out.push({ id: `fan-${p}-${i}`, position: p, index: i });
  });
  return out;
}

export function defaultFanDirection(p: FanPosition): FanDirection {
  return p === 'front' || p === 'bottom' ? 'intake' : 'exhaust';
}

/** Fan slots covered by the radiator (its fans live there). */
export function radiatorSlots(b: Build, pcCase?: CaseItem, cooler?: CoolerItem): string[] {
  if (!pcCase || !cooler?.specs.radiatorMm || !b.radiatorMount) return [];
  const n = Math.round(cooler.specs.radiatorMm / cooler.specs.fanSize);
  const pos = b.radiatorMount === 'side' ? 'front' : b.radiatorMount;
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(`fan-${pos}-${i}`);
  return out;
}

/** Pick the best radiator mount for a cooler in a case, or null if none fits. */
export function chooseRadiatorMount(pcCase: CaseItem, cooler: CoolerItem): RadiatorMount | null {
  const size = cooler.specs.radiatorMm ?? 0;
  const r = pcCase.specs.radiator;
  const order: RadiatorMount[] = ['top', 'side', 'front', 'bottom'];
  for (const m of order) {
    const max = r[m];
    if (max && max >= size) return m;
  }
  return null;
}

/** Stock fans that ship with the case. Front intakes first, then rear, then top. */
export function stockFans(pcCase: CaseItem): Record<string, FanState> {
  const out: Record<string, FanState> = {};
  const id = pcCase.specs.fanSlots.size === 140 ? 'stock-case-fan-140' : 'stock-case-fan-120';
  let n = pcCase.specs.includedFans;
  const fs = pcCase.specs.fanSlots;
  const order: [FanPosition, number][] = [];
  const front = fs.front > 0 ? 'front' : 'bottom';
  const frontCount = fs.front > 0 ? fs.front : fs.bottom;
  const intakeCount = Math.min(frontCount, Math.max(0, n - (fs.rear > 0 ? 1 : 0)));
  for (let i = 0; i < intakeCount; i++) order.push([front, i]);
  if (fs.rear > 0) order.push(['rear', 0]);
  for (let i = 0; i < fs.top; i++) order.push(['top', i]);
  for (const [p, i] of order) {
    if (n <= 0) break;
    out[`fan-${p}-${i}`] = { itemId: id, direction: defaultFanDirection(p), };
    n--;
  }
  return out;
}

/** All storage devices, with their slot ids. */
export function storageDevices(b: Build): { slot: string; item: StorageItem }[] {
  const p = resolve(b);
  return [
    ...p.m2.map((d) => ({ slot: `m2-${d.slot}`, item: d.item })),
    ...p.bays.map((d) => ({ slot: `bay-${d.slot}`, item: d.item })),
  ];
}

/** Every item currently in the build, one entry per physical unit. */
export function buildItems(b: Build): HardwareItem[] {
  const p = resolve(b);
  const out: HardwareItem[] = [];
  const push = (x?: HardwareItem) => x && out.push(x);
  push(p.pcCase);
  push(p.mb);
  push(p.cpu);
  push(p.cooler);
  push(p.gpu);
  push(p.expansion);
  push(p.psu);
  for (const r of p.ram) out.push(r.item);
  for (const d of p.m2) out.push(d.item);
  for (const d of p.bays) out.push(d.item);
  for (const f of p.fans) if (f.item.price > 0) out.push(f.item);
  return out;
}

/** Count how many units of each catalog item a build consumes (RAM kits count per kit). */
export function buildUsage(b: Build): Map<string, number> {
  const m = new Map<string, number>();
  const p = resolve(b);
  const add = (id: string | undefined, n = 1) => id && m.set(id, (m.get(id) ?? 0) + n);
  add(b.caseId);
  add(b.motherboardId);
  add(b.cpuId);
  add(b.coolerId);
  add(b.gpuId);
  add(b.expansionId);
  add(b.psuId);
  const ramMods = new Map<string, number>();
  for (const r of p.ram) ramMods.set(r.item.id, (ramMods.get(r.item.id) ?? 0) + 1);
  for (const [id, mods] of ramMods) {
    const kit = catalog.getAs(id, 'memory')!;
    add(id, Math.ceil(mods / kit.specs.modules));
  }
  for (const d of p.m2) add(d.item.id);
  for (const d of p.bays) add(d.item.id);
  for (const f of p.fans) if (f.item.price > 0) add(f.item.id);
  return m;
}

/** Modules still unused from kits that are partially installed. */
export function openKitModules(b: Build): Map<string, number> {
  const p = resolve(b);
  const mods = new Map<string, number>();
  for (const r of p.ram) mods.set(r.item.id, (mods.get(r.item.id) ?? 0) + 1);
  const out = new Map<string, number>();
  for (const [id, n] of mods) {
    const kit = catalog.getAs(id, 'memory')!;
    const left = Math.ceil(n / kit.specs.modules) * kit.specs.modules - n;
    if (left > 0) out.set(id, left);
  }
  return out;
}

export function buildCost(b: Build): number {
  let sum = 0;
  for (const [id, n] of buildUsage(b)) sum += (catalog.get(id)?.price ?? 0) * n;
  return sum;
}

/** Screws required per mounted slot. */
export function screwsRequired(b: Build, slot: string): number {
  const p = resolve(b);
  if (slot === 'motherboard') {
    const ff = p.mb?.specs.formFactor;
    return ff === 'Mini-ITX' ? 4 : ff === 'Micro-ATX' ? 8 : 9;
  }
  if (slot === 'gpu') return p.gpu ? Math.min(3, Math.ceil(p.gpu.specs.slots)) : 0;
  if (slot === 'expansion') return 1;
  if (slot === 'psu') return 4;
  if (slot.startsWith('m2-')) return 1;
  if (slot.startsWith('bay-')) return 4;
  if (slot.startsWith('fan-')) return 4;
  if (slot === 'cooler') return 4;
  return 0;
}

export function installedSlots(b: Build): string[] {
  const out: string[] = [];
  if (b.caseId) out.push('case');
  if (b.motherboardId) out.push('motherboard');
  if (b.cpuId) out.push('cpu');
  if (b.coolerId) out.push('cooler');
  b.ram.forEach((r, i) => r && out.push(`ram-${i}`));
  if (b.gpuId) out.push('gpu');
  if (b.expansionId) out.push('expansion');
  b.m2.forEach((r, i) => r && out.push(`m2-${i}`));
  b.bays.forEach((r, i) => r && out.push(`bay-${i}`));
  if (b.psuId) out.push('psu');
  for (const k of Object.keys(b.fans)) out.push(k);
  return out;
}

export function itemInSlot(b: Build, slot: string): string | undefined {
  const [a, n] = slot.split('-');
  switch (a) {
    case 'case':
      return b.caseId;
    case 'motherboard':
      return b.motherboardId;
    case 'cpu':
      return b.cpuId;
    case 'cooler':
      return b.coolerId;
    case 'gpu':
      return b.gpuId;
    case 'expansion':
      return b.expansionId;
    case 'psu':
      return b.psuId;
    case 'ram':
      return b.ram[Number(n)] ?? undefined;
    case 'm2':
      return b.m2[Number(n)] ?? undefined;
    case 'bay':
      return b.bays[Number(n)] ?? undefined;
    case 'fan':
      return b.fans[slot]?.itemId;
  }
  return undefined;
}

/** Slots that must be emptied before `slot` can be removed. */
export function dependents(b: Build, slot: string): string[] {
  const inst = installedSlots(b);
  if (slot === 'case') return inst.filter((s) => s !== 'case');
  if (slot === 'motherboard')
    return inst.filter((s) => s === 'cpu' || s === 'cooler' || s === 'gpu' || s === 'expansion' || s.startsWith('ram-') || s.startsWith('m2-'));
  if (slot === 'cpu') return inst.filter((s) => s === 'cooler');
  return [];
}

export function isSecured(b: Build, slot: string): boolean {
  return (b.screws[slot] ?? 0) >= screwsRequired(b, slot);
}

export function cloneBuild(b: Build): Build {
  return JSON.parse(JSON.stringify(b));
}
