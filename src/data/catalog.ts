import type { Category, HardwareItem, ItemOf } from '../types/hardware';
import { CATEGORIES } from '../types/hardware';
import cpus from './catalog/cpus.json';
import motherboards from './catalog/motherboards.json';
import memory from './catalog/memory.json';
import gpus from './catalog/gpus.json';
import storage from './catalog/storage.json';
import psus from './catalog/psus.json';
import coolers from './catalog/coolers.json';
import cases from './catalog/cases.json';
import fans from './catalog/fans.json';
import monitors from './catalog/monitors.json';
import peripherals from './catalog/peripherals.json';
import expansion from './catalog/expansion.json';

/** Required spec keys per category – used to validate catalog + JSON imports. */
const REQUIRED_SPECS: Record<Category, string[]> = {
  cpu: ['socket', 'cores', 'threads', 'pCores', 'eCores', 'baseClock', 'boostClock', 'l3Cache', 'tdp', 'maxPower', 'arch', 'memory', 'maxMemSpeed', 'tjMax'],
  motherboard: ['socket', 'chipset', 'formFactor', 'memoryType', 'memorySlots', 'maxMemory', 'maxMemSpeed', 'm2Slots', 'sataPorts', 'pcieX16Slots', 'pcieGen', 'fanHeaders'],
  memory: ['type', 'capacity', 'modules', 'speed', 'cas', 'voltage', 'heightMm'],
  gpu: ['vendor', 'chipset', 'gpu', 'vram', 'memoryBus', 'boostClock', 'tbp', 'lengthMm', 'slots', 'heightMm', 'fans', 'power', 'perfIndex', 'pcieGen'],
  storage: ['kind', 'formFactor', 'interface', 'capacity', 'read', 'write', 'power'],
  psu: ['wattage', 'efficiency', 'modular', 'formFactor', 'atx3', 'lengthMm', 'connectors'],
  cooler: ['type', 'fans', 'fanSize', 'tdpRating', 'sockets', 'noiseDb', 'maxRpm'],
  case: ['type', 'formFactors', 'maxGpuLength', 'maxCoolerHeight', 'maxPsuLength', 'psuType', 'radiator', 'fanSlots', 'includedFans', 'bays35', 'bays25', 'airflow'],
  fan: ['size', 'airflowCfm', 'pressure', 'maxRpm', 'noiseDb'],
  monitor: ['sizeInch', 'resolution', 'width', 'height', 'refreshHz', 'panel'],
  peripheral: ['kind', 'connection', 'detail'],
  expansion: ['kind', 'interface', 'power', 'feature'],
};

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

export function validateItem(raw: unknown): ValidationResult {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Item is not an object'] };
  const it = raw as Record<string, unknown>;
  for (const k of ['id', 'brand', 'name', 'model', 'category']) {
    if (typeof it[k] !== 'string' || !(it[k] as string).length) errors.push(`missing string field "${k}"`);
  }
  for (const k of ['releaseYear', 'price', 'tier']) {
    if (typeof it[k] !== 'number' || !isFinite(it[k] as number)) errors.push(`missing numeric field "${k}"`);
  }
  if (typeof it.id === 'string' && !/^[a-z0-9][a-z0-9-]*$/.test(it.id)) errors.push('id must be kebab-case [a-z0-9-]');
  const cat = it.category as Category;
  if (!CATEGORIES.includes(cat)) errors.push(`unknown category "${String(it.category)}"`);
  if (!it.visual || typeof it.visual !== 'object' || typeof (it.visual as { color?: unknown }).color !== 'string') {
    errors.push('visual.color is required');
  }
  if (it.source !== 'manufacturer' && it.source !== 'approximate') errors.push('source must be "manufacturer" or "approximate"');
  const specs = it.specs as Record<string, unknown> | undefined;
  if (!specs || typeof specs !== 'object') errors.push('specs object is required');
  else if (CATEGORIES.includes(cat)) {
    for (const k of REQUIRED_SPECS[cat]) if (!(k in specs)) errors.push(`specs.${k} is required for ${cat}`);
  }
  return { ok: errors.length === 0, errors };
}

/** Synthetic items that come with other parts and are not sold on their own. */
const BUILTIN: HardwareItem[] = [
  {
    id: 'stock-case-fan-120',
    brand: 'Stock',
    name: 'Bundled 120mm case fan',
    model: 'bundled',
    category: 'fan',
    releaseYear: 2020,
    price: 0,
    tier: 1,
    source: 'approximate',
    visual: { color: '#1a1a1a', accent: '#2a2a2a' },
    specs: { size: 120, airflowCfm: 48, pressure: 1.5, maxRpm: 1400, noiseDb: 26 },
  },
  {
    id: 'stock-case-fan-140',
    brand: 'Stock',
    name: 'Bundled 140mm case fan',
    model: 'bundled',
    category: 'fan',
    releaseYear: 2020,
    price: 0,
    tier: 1,
    source: 'approximate',
    visual: { color: '#1a1a1a', accent: '#2a2a2a' },
    specs: { size: 140, airflowCfm: 62, pressure: 1.6, maxRpm: 1200, noiseDb: 26 },
  },
];

const RAW: unknown[] = [
  ...cpus,
  ...motherboards,
  ...memory,
  ...gpus,
  ...storage,
  ...psus,
  ...coolers,
  ...cases,
  ...fans,
  ...monitors,
  ...peripherals,
  ...expansion,
];

class Catalog {
  private items = new Map<string, HardwareItem>();
  private imported = new Set<string>();
  readonly loadErrors: string[] = [];
  private version = 0;

  constructor() {
    for (const raw of RAW) this.add(raw, false);
    for (const b of BUILTIN) this.items.set(b.id, b);
  }

  private add(raw: unknown, isImport: boolean): ValidationResult {
    const res = validateItem(raw);
    const item = raw as HardwareItem;
    if (!res.ok) {
      this.loadErrors.push(`${(raw as { id?: string })?.id ?? '?'}: ${res.errors.join('; ')}`);
      return res;
    }
    if (!item.description) item.description = describe(item);
    this.items.set(item.id, item);
    if (isImport) this.imported.add(item.id);
    this.version++;
    return res;
  }

  /** Import user-supplied JSON (single item or array). Returns per-item results. */
  importJson(text: string): { added: string[]; errors: string[] } {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch (e) {
      return { added: [], errors: ['Invalid JSON: ' + (e as Error).message] };
    }
    const arr = Array.isArray(data) ? data : [data];
    const added: string[] = [];
    const errors: string[] = [];
    for (const raw of arr) {
      const r = this.add(raw, true);
      if (r.ok) added.push((raw as HardwareItem).id);
      else errors.push(`${(raw as { id?: string })?.id ?? '?'}: ${r.errors.join('; ')}`);
    }
    return { added, errors };
  }

  importedItems(): HardwareItem[] {
    return [...this.imported].map((id) => this.items.get(id)!).filter(Boolean);
  }

  get rev() {
    return this.version;
  }

  get(id: string | undefined | null): HardwareItem | undefined {
    return id ? this.items.get(id) : undefined;
  }

  getAs<C extends Category>(id: string | undefined | null, cat: C): ItemOf<C> | undefined {
    const it = this.get(id);
    return it && it.category === cat ? (it as ItemOf<C>) : undefined;
  }

  all(): HardwareItem[] {
    return [...this.items.values()].filter((i) => i.price > 0);
  }

  byCategory<C extends Category>(cat: C): ItemOf<C>[] {
    return this.all().filter((i) => i.category === cat) as ItemOf<C>[];
  }

  brands(cat?: Category): string[] {
    const s = new Set(this.all().filter((i) => !cat || i.category === cat).map((i) => i.brand));
    return [...s].sort();
  }
}

export function describe(item: HardwareItem): string {
  switch (item.category) {
    case 'cpu': {
      const s = item.specs;
      return `${s.cores}-core / ${s.threads}-thread ${s.arch} processor for socket ${s.socket}, up to ${s.boostClock} GHz with ${s.l3Cache} MB L3 cache. ${s.igpu ? 'Integrated ' + s.igpu + '.' : 'No integrated graphics – needs a discrete GPU.'}`;
    }
    case 'motherboard': {
      const s = item.specs;
      return `${s.formFactor} ${s.chipset} board for ${s.socket} with ${s.memorySlots}× ${s.memoryType} slots, ${s.m2Slots}× M.2 and ${s.sataPorts}× SATA. ${s.wifi ? s.wifi + ' onboard.' : 'No onboard Wi-Fi.'}`;
    }
    case 'memory': {
      const s = item.specs;
      return `${s.capacity} GB ${s.type} kit (${s.modules}× ${s.capacity / s.modules} GB) rated ${s.speed} MT/s CL${s.cas} at ${s.voltage} V${s.profile ? ' with ' + s.profile + ' profile' : ''}.`;
    }
    case 'gpu': {
      const s = item.specs;
      return `${s.gpu} with ${s.vram} GB ${s.memoryType} on a ${s.memoryBus}-bit bus. ${s.lengthMm} mm long, ${s.slots}-slot, ${s.tbp} W board power.`;
    }
    case 'storage': {
      const s = item.specs;
      return `${s.capacity >= 1000 ? s.capacity / 1000 + ' TB' : s.capacity + ' GB'} ${s.kind} (${s.formFactor}, ${s.interface}) – up to ${s.read} MB/s read, ${s.write} MB/s write.`;
    }
    case 'psu': {
      const s = item.specs;
      return `${s.wattage} W ${s.efficiency} ${s.formFactor} power supply, ${s.modular === 'Non' ? 'non-modular' : s.modular.toLowerCase() + ' modular'}${s.atx3 ? ', ATX 3.x with native 12V-2x6' : ''}.`;
    }
    case 'cooler': {
      const s = item.specs;
      return s.radiatorMm
        ? `${s.radiatorMm} mm ${s.type === 'custom' ? 'custom water loop' : 'all-in-one liquid cooler'} with ${s.fans}× ${s.fanSize} mm fans.`
        : `${s.type === 'stock' ? 'Boxed stock' : s.type === 'dual-tower' ? 'Dual-tower' : 'Single-tower'} air cooler, ${s.heightMm} mm tall, ${s.fans}× ${s.fanSize} mm fan.`;
    }
    case 'case': {
      const s = item.specs;
      return `${s.type} case supporting ${s.formFactors.join(', ')}. GPUs up to ${s.maxGpuLength} mm, coolers up to ${s.maxCoolerHeight} mm, ${s.psuType} PSU.`;
    }
    case 'fan':
      return `${item.specs.size} mm fan, ${item.specs.airflowCfm} CFM, ${item.specs.maxRpm} RPM max, ${item.specs.noiseDb} dB(A).`;
    case 'monitor':
      return `${item.specs.sizeInch}" ${item.specs.panel} ${item.specs.width}×${item.specs.height} at ${item.specs.refreshHz} Hz.`;
    case 'peripheral':
      return `${item.specs.detail}. ${item.specs.connection}.`;
    case 'expansion':
      return `${item.specs.feature} (${item.specs.interface}).`;
  }
}

export const catalog = new Catalog();

export function formatPrice(n: number): string {
  return '$' + Math.round(n).toLocaleString('en-US');
}
