// Data contracts for the hardware catalog. Every catalog JSON file must
// satisfy these shapes; `validateItem` in data/catalog.ts enforces them at
// load time and for user JSON imports.

export type Category =
  | 'cpu'
  | 'motherboard'
  | 'memory'
  | 'gpu'
  | 'storage'
  | 'psu'
  | 'cooler'
  | 'case'
  | 'fan'
  | 'monitor'
  | 'peripheral'
  | 'expansion';

export const CATEGORIES: Category[] = [
  'case',
  'motherboard',
  'cpu',
  'cooler',
  'memory',
  'gpu',
  'storage',
  'psu',
  'fan',
  'expansion',
  'monitor',
  'peripheral',
];

export const CATEGORY_LABEL: Record<Category, string> = {
  cpu: 'CPU',
  motherboard: 'Motherboard',
  memory: 'RAM',
  gpu: 'GPU',
  storage: 'Storage',
  psu: 'Power Supply',
  cooler: 'CPU Cooler',
  case: 'PC Case',
  fan: 'Case Fan',
  monitor: 'Monitor',
  peripheral: 'Peripheral',
  expansion: 'Expansion Card',
};

export type Socket = 'AM4' | 'AM5' | 'LGA1700' | 'LGA1851' | 'LGA4677' | 'sTR5';
export type MemoryType = 'DDR4' | 'DDR5' | 'DDR5-RDIMM';
export type FormFactor = 'Mini-ITX' | 'Micro-ATX' | 'ATX' | 'E-ATX' | 'CEB';
export type DataSource = 'manufacturer' | 'approximate';

export interface Visual {
  color: string; // main body colour
  accent?: string; // secondary colour (shroud, heatsink trim)
  rgb?: boolean; // has addressable RGB zones
  style?: string; // model variant hint for the procedural builder
}

export interface BaseItem<C extends Category, S> {
  id: string;
  brand: string;
  name: string;
  model: string;
  category: C;
  releaseYear: number;
  price: number; // simulated in-game price (USD), based on launch MSRP
  description?: string;
  dimensions?: { w: number; h: number; d: number }; // millimetres
  specs: S;
  visual: Visual;
  tier: number; // 1..5 – career unlock tier
  source: DataSource; // how reliable the spec values are
}

export interface CpuSpecs {
  socket: Socket;
  cores: number;
  threads: number;
  pCores: number;
  eCores: number;
  baseClock: number; // GHz
  boostClock: number; // GHz
  eBoostClock?: number;
  l3Cache: number; // MB
  tdp: number; // W (TDP / PBP)
  maxPower: number; // W (PL2 / PPT)
  igpu: string | null;
  arch: string;
  generation: string;
  memory: MemoryType[];
  maxMemSpeed: number; // official MT/s
  tjMax: number; // °C
  boxedCooler?: string | null;
}

export interface MotherboardSpecs {
  socket: Socket;
  chipset: string;
  formFactor: FormFactor;
  memoryType: MemoryType;
  memorySlots: number;
  maxMemory: number; // GB
  maxMemSpeed: number; // MT/s (OC rating)
  m2Slots: number;
  m2Gen: number;
  sataPorts: number;
  pcieX16Slots: number;
  pcieGen: number;
  wifi: string | null;
  bluetooth: string | null;
  vrm: string;
  argbHeaders: number;
  fanHeaders: number;
}

export interface MemorySpecs {
  type: MemoryType;
  capacity: number; // total GB in kit
  modules: number;
  speed: number; // MT/s
  cas: number;
  voltage: number;
  profile: 'XMP' | 'EXPO' | 'XMP/EXPO' | null;
  heightMm: number;
}

export type PowerConnector = '8pin' | '6pin' | '16pin';

export interface GpuSpecs {
  vendor: 'NVIDIA' | 'AMD' | 'Intel';
  chipset: string;
  gpu: string; // e.g. "GeForce RTX 4070 SUPER"
  vram: number; // GB
  memoryType: string;
  memoryBus: number; // bits
  boostClock: number; // MHz
  tbp: number; // W
  lengthMm: number;
  slots: number;
  heightMm: number;
  fans: number;
  coolingSystem: string;
  power: { type: PowerConnector; count: number }[];
  perfIndex: number; // relative raster performance, RTX 4090 = 100
  pcieGen: number;
  recommendedPsu: number;
}

export interface StorageSpecs {
  kind: 'NVMe' | 'SATA SSD' | 'HDD';
  formFactor: 'M.2 2280' | '2.5"' | '3.5"';
  interface: string;
  pcieGen?: number;
  capacity: number; // GB
  read: number; // MB/s
  write: number; // MB/s
  rpm?: number;
  power: number; // W under load
}

export interface PsuSpecs {
  wattage: number;
  efficiency: '80 Plus White' | '80 Plus Bronze' | '80 Plus Silver' | '80 Plus Gold' | '80 Plus Platinum' | '80 Plus Titanium';
  modular: 'Full' | 'Semi' | 'Non';
  formFactor: 'ATX' | 'SFX';
  atx3: boolean;
  lengthMm: number;
  connectors: { eps: number; pcie8: number; hpwr: number; sata: number };
}

export interface CoolerSpecs {
  type: 'stock' | 'tower' | 'dual-tower' | 'aio' | 'custom';
  heightMm?: number; // air coolers
  radiatorMm?: number; // AIO / custom loop
  fans: number;
  fanSize: number;
  tdpRating: number; // W the cooler can hold at ~ +55 °C over air temp
  sockets: Socket[];
  noiseDb: number;
  maxRpm: number;
}

export type CaseType = 'Mini-ITX' | 'Micro-ATX' | 'Mid Tower' | 'Full Tower' | 'Open Frame' | 'Dual Chamber';

export interface CaseSpecs {
  type: CaseType;
  formFactors: FormFactor[];
  maxGpuLength: number;
  maxCoolerHeight: number;
  maxPsuLength: number;
  psuType: 'ATX' | 'SFX';
  radiator: { front?: number; top?: number; side?: number; bottom?: number };
  fanSlots: { front: number; top: number; rear: number; bottom: number; size: number };
  includedFans: number; // stock fans (front intakes first, then rear exhaust)
  bays35: number;
  bays25: number;
  glass: boolean;
  airflow: number; // 0.5 (closed) .. 1.1 (full mesh)
}

export interface FanSpecs {
  size: 120 | 140;
  airflowCfm: number;
  pressure: number; // mmH2O
  maxRpm: number;
  noiseDb: number;
}

export interface MonitorSpecs {
  sizeInch: number;
  resolution: '1080p' | '1440p' | '4K' | 'Ultrawide 1440p' | 'Super Ultrawide';
  width: number;
  height: number;
  refreshHz: number;
  panel: 'IPS' | 'VA' | 'TN' | 'OLED' | 'QD-OLED';
  responseMs: number;
}

export interface PeripheralSpecs {
  kind: 'keyboard' | 'mouse' | 'headset' | 'microphone' | 'webcam' | 'speakers' | 'controller' | 'mousepad';
  connection: string;
  detail: string;
}

export interface ExpansionSpecs {
  kind: 'capture' | 'sound' | 'wifi' | 'usb';
  interface: string;
  power: number;
  feature: string;
}

export type CpuItem = BaseItem<'cpu', CpuSpecs>;
export type MotherboardItem = BaseItem<'motherboard', MotherboardSpecs>;
export type MemoryItem = BaseItem<'memory', MemorySpecs>;
export type GpuItem = BaseItem<'gpu', GpuSpecs>;
export type StorageItem = BaseItem<'storage', StorageSpecs>;
export type PsuItem = BaseItem<'psu', PsuSpecs>;
export type CoolerItem = BaseItem<'cooler', CoolerSpecs>;
export type CaseItem = BaseItem<'case', CaseSpecs>;
export type FanItem = BaseItem<'fan', FanSpecs>;
export type MonitorItem = BaseItem<'monitor', MonitorSpecs>;
export type PeripheralItem = BaseItem<'peripheral', PeripheralSpecs>;
export type ExpansionItem = BaseItem<'expansion', ExpansionSpecs>;

export type HardwareItem =
  | CpuItem
  | MotherboardItem
  | MemoryItem
  | GpuItem
  | StorageItem
  | PsuItem
  | CoolerItem
  | CaseItem
  | FanItem
  | MonitorItem
  | PeripheralItem
  | ExpansionItem;

export type ItemOf<C extends Category> = Extract<HardwareItem, { category: C }>;
