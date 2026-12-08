import type { HardwareItem } from '../types/hardware';
import type { Build } from './build';
import {
  bayKind,
  caseFanSlots,
  chooseRadiatorMount,
  itemInSlot,
  radiatorSlots,
  resolve,
  slotCategory,
  storageDevices,
} from './build';
import { estimatePower } from './power';

export type IssueLevel = 'error' | 'warning' | 'info';

export interface Issue {
  level: IssueLevel;
  code: string;
  message: string;
  slots: string[];
}

export interface InstallCheck {
  ok: boolean;
  reason?: string;
}

const no = (reason: string): InstallCheck => ({ ok: false, reason });
const yes: InstallCheck = { ok: true };

/** Physical check: can `item` go into `slot` of this build right now? */
export function canInstall(b: Build, slot: string, item: HardwareItem): InstallCheck {
  if (slotCategory(slot) !== item.category) return no(`${item.category} does not fit in ${slot}`);
  if (itemInSlot(b, slot)) return no('Slot is already occupied');
  const p = resolve(b);
  if (slot !== 'case' && !p.pcCase) return no('Place a case on the workbench first');
  switch (item.category) {
    case 'case':
      return yes;
    case 'motherboard': {
      if (!p.pcCase!.specs.formFactors.includes(item.specs.formFactor))
        return no(`${p.pcCase!.name} does not support ${item.specs.formFactor} boards`);
      return yes;
    }
    case 'cpu': {
      if (!p.mb) return no('Install a motherboard first');
      if (p.mb.specs.socket !== item.specs.socket)
        return no(`Socket mismatch: CPU is ${item.specs.socket}, board is ${p.mb.specs.socket}`);
      return yes;
    }
    case 'cooler': {
      if (!p.cpu) return no('Install the CPU first');
      if (!item.specs.sockets.includes(p.cpu.specs.socket))
        return no(`${item.name} has no mounting kit for ${p.cpu.specs.socket}`);
      if (item.specs.heightMm && item.specs.heightMm > p.pcCase!.specs.maxCoolerHeight)
        return no(`Cooler is ${item.specs.heightMm} mm tall; case clearance is ${p.pcCase!.specs.maxCoolerHeight} mm`);
      if (item.specs.radiatorMm && !chooseRadiatorMount(p.pcCase!, item))
        return no(`No ${item.specs.radiatorMm} mm radiator mount in ${p.pcCase!.name}`);
      if (item.specs.radiatorMm) {
        const mount = chooseRadiatorMount(p.pcCase!, item)!;
        const pos = mount === 'side' ? 'front' : mount;
        const n = Math.round(item.specs.radiatorMm / item.specs.fanSize);
        for (let i = 0; i < n; i++)
          if (b.fans[`fan-${pos}-${i}`]) return no(`Remove the fans from the ${mount} mount first – the radiator goes there`);
      }
      return yes;
    }
    case 'memory': {
      if (!p.mb) return no('Install a motherboard first');
      const idx = Number(slot.split('-')[1]);
      if (idx >= p.mb.specs.memorySlots) return no('This board has no such DIMM slot');
      if (p.mb.specs.memoryType !== item.specs.type)
        return no(`Key notch mismatch: ${item.specs.type} module in a ${p.mb.specs.memoryType} slot`);
      return yes;
    }
    case 'gpu': {
      if (!p.mb) return no('Install a motherboard first');
      if (item.specs.lengthMm > p.pcCase!.specs.maxGpuLength)
        return no(`GPU is ${item.specs.lengthMm} mm long; case allows ${p.pcCase!.specs.maxGpuLength} mm`);
      return yes;
    }
    case 'expansion': {
      if (!p.mb) return no('Install a motherboard first');
      if (p.mb.specs.pcieX16Slots < 2 && p.mb.specs.formFactor === 'Mini-ITX') return no('Mini-ITX boards have a single PCIe slot');
      if (p.gpu && p.gpu.specs.slots > 3) return no(`The ${p.gpu.specs.slots}-slot GPU physically blocks PCIe slot 2`);
      return yes;
    }
    case 'storage': {
      if (slot.startsWith('m2-')) {
        if (!p.mb) return no('Install a motherboard first');
        const idx = Number(slot.split('-')[1]);
        if (idx >= p.mb.specs.m2Slots) return no('This board has no such M.2 slot');
        if (item.specs.formFactor !== 'M.2 2280') return no('Only M.2 drives fit an M.2 slot');
        return yes;
      }
      const idx = Number(slot.split('-')[1]);
      const c = p.pcCase!;
      if (idx >= c.specs.bays35 + c.specs.bays25) return no('No such drive bay');
      if (item.specs.formFactor === 'M.2 2280') return no('M.2 drives go on the motherboard');
      if (item.specs.formFactor === '3.5"' && bayKind(c, idx) !== '3.5') return no('3.5" drives need a 3.5" bay');
      return yes;
    }
    case 'psu': {
      const c = p.pcCase!;
      if (c.specs.psuType === 'SFX' && item.specs.formFactor !== 'SFX') return no(`${c.name} only accepts SFX power supplies`);
      if (item.specs.formFactor === 'ATX' && item.specs.lengthMm > c.specs.maxPsuLength)
        return no(`PSU is ${item.specs.lengthMm} mm long; case allows ${c.specs.maxPsuLength} mm`);
      return yes;
    }
    case 'fan': {
      const c = p.pcCase!;
      if (!caseFanSlots(c).some((s) => s.id === slot)) return no('No such fan mount');
      if (radiatorSlots(b, p.pcCase, p.cooler).includes(slot)) return no('Radiator occupies this mount');
      if (item.specs.size > c.specs.fanSlots.size) return no(`${item.specs.size} mm fan in a ${c.specs.fanSlots.size} mm mount`);
      return yes;
    }
    default:
      return no('This item is not installed inside the PC');
  }
}

/** Number of 8-pin PCIe connectors required by a GPU (6-pin uses a 6+2 lead). */
export function gpuPcieLeads(b: Build): { eight: number; hpwr: number } {
  const g = resolve(b).gpu;
  if (!g) return { eight: 0, hpwr: 0 };
  let eight = 0;
  let hpwr = 0;
  for (const c of g.specs.power) {
    if (c.type === '16pin') hpwr += c.count;
    else eight += c.count;
  }
  return { eight, hpwr };
}

/** Whole-build validation. */
export function checkBuild(b: Build): Issue[] {
  const p = resolve(b);
  const out: Issue[] = [];
  const add = (level: IssueLevel, code: string, message: string, ...slots: string[]) => out.push({ level, code, message, slots });

  // Required parts
  if (!p.pcCase) add('error', 'missing-case', 'No case selected.', 'case');
  if (!p.mb) add('error', 'missing-mb', 'No motherboard installed.', 'motherboard');
  if (!p.cpu) add('error', 'missing-cpu', 'No CPU installed.', 'cpu');
  if (!p.ram.length) add('error', 'missing-ram', 'No memory installed – the system cannot POST.', 'ram-0');
  if (!p.psu) add('error', 'missing-psu', 'No power supply installed.', 'psu');
  if (p.cpu && !p.cooler) add('error', 'missing-cooler', 'CPU has no cooler – it will overheat within seconds.', 'cpu');
  if (!storageDevices(b).length) add('warning', 'missing-storage', 'No storage drive – nothing to boot from.');

  // CPU <-> board
  if (p.cpu && p.mb) {
    if (p.cpu.specs.socket !== p.mb.specs.socket) add('error', 'socket', `CPU socket ${p.cpu.specs.socket} ≠ board socket ${p.mb.specs.socket}.`, 'cpu', 'motherboard');
    if (!p.cpu.specs.memory.includes(p.mb.specs.memoryType))
      add('error', 'cpu-mem', `${p.cpu.name} does not support ${p.mb.specs.memoryType}.`, 'cpu', 'motherboard');
    if (p.cpu.releaseYear > p.mb.releaseYear && !b.biosFlashed)
      add('warning', 'bios-update', `${p.cpu.name} is newer than ${p.mb.name}. The board needs a BIOS update (use BIOS Flashback from the board's context menu) or it will not POST.`, 'motherboard');
    if (!p.gpu && !p.cpu.specs.igpu) add('error', 'no-display', `${p.cpu.name} has no integrated graphics and no GPU is installed – no display output.`, 'cpu');
  }

  // Memory
  if (p.mb && p.ram.length) {
    const kits = new Set(p.ram.map((r) => r.item.id));
    if (kits.size > 1) add('warning', 'mixed-ram', 'Mixed memory kits – the system runs at the slowest common speed and may be unstable.', ...p.ram.map((r) => `ram-${r.slot}`));
    const total = p.ram.reduce((s, r) => s + r.item.specs.capacity / r.item.specs.modules, 0);
    if (total > p.mb.specs.maxMemory) add('error', 'ram-capacity', `${total} GB installed exceeds the board maximum of ${p.mb.specs.maxMemory} GB.`);
    for (const r of p.ram)
      if (r.item.specs.type !== p.mb.specs.memoryType) add('error', 'ram-type', `${r.item.specs.type} module in a ${p.mb.specs.memoryType} board.`, `ram-${r.slot}`);
    const maxRated = Math.max(...p.ram.map((r) => r.item.specs.speed));
    if (maxRated > p.mb.specs.maxMemSpeed) add('warning', 'ram-speed-board', `Memory is rated ${maxRated} MT/s but the board supports up to ${p.mb.specs.maxMemSpeed} MT/s.`);
    if (p.cpu && maxRated > p.cpu.specs.maxMemSpeed && b.bios.xmp)
      add('info', 'ram-speed-oc', `XMP/EXPO runs memory at ${maxRated} MT/s, above the CPU's official ${p.cpu.specs.maxMemSpeed} MT/s (memory overclock).`);
    if (p.ram.length === 1 && p.mb.specs.memorySlots > 1) add('warning', 'single-channel', 'Single memory module – running in single-channel mode (lower bandwidth).', `ram-${p.ram[0].slot}`);
    if (p.ram.length === 2 && p.mb.specs.memorySlots === 4) {
      const slots = p.ram.map((r) => r.slot).sort().join(',');
      if (slots !== '1,3') add('warning', 'ram-slots', `Two modules should go in A2 and B2 for dual-channel. They are in ${p.ram.map((r) => ['A1', 'A2', 'B1', 'B2'][r.slot]).join(' + ')}.`, ...p.ram.map((r) => `ram-${r.slot}`));
    }
    if (p.ram.length === 3) add('warning', 'ram-odd', 'Three modules – unbalanced channel configuration.');
  }

  // Cooler
  if (p.cooler && p.cpu) {
    if (!p.cooler.specs.sockets.includes(p.cpu.specs.socket)) add('error', 'cooler-socket', `${p.cooler.name} cannot mount on ${p.cpu.specs.socket}.`, 'cooler');
    const need = p.cpu.specs.maxPower * (b.bios.powerLimit === 'unlimited' ? 1.15 : b.bios.powerLimit === 'eco' ? 0.65 : 1);
    if (p.cooler.specs.tdpRating < need * 0.8)
      add('warning', 'cooler-weak', `${p.cooler.name} (~${p.cooler.specs.tdpRating} W) is undersized for ${p.cpu.name} (${Math.round(need)} W peak) – expect thermal throttling.`, 'cooler');
    if (p.cooler.specs.heightMm && p.pcCase && p.cooler.specs.heightMm > p.pcCase.specs.maxCoolerHeight)
      add('error', 'cooler-height', `Cooler height ${p.cooler.specs.heightMm} mm exceeds case limit ${p.pcCase.specs.maxCoolerHeight} mm.`, 'cooler');
    if (p.cooler.specs.heightMm && p.ram.length && p.cooler.specs.type === 'dual-tower') {
      const tall = p.ram.some((r) => r.item.specs.heightMm > 44);
      if (tall) add('warning', 'ram-clearance', 'Tall memory modules may collide with the dual-tower cooler fan – the fan must be raised.', 'cooler');
    }
    if (b.paste === 'none') add('warning', 'no-paste', 'No thermal paste between CPU and cooler – temperatures will be very high.', 'cooler');
    if (b.paste === 'excess') add('info', 'excess-paste', 'Too much thermal paste – slightly worse contact and a messy socket.', 'cooler');
  }

  // GPU
  if (p.gpu) {
    if (p.pcCase && p.gpu.specs.lengthMm > p.pcCase.specs.maxGpuLength)
      add('error', 'gpu-length', `GPU length ${p.gpu.specs.lengthMm} mm exceeds case clearance ${p.pcCase.specs.maxGpuLength} mm.`, 'gpu');
    if (p.mb && p.gpu.specs.pcieGen > p.mb.specs.pcieGen)
      add('info', 'gpu-pcie', `GPU is PCIe ${p.gpu.specs.pcieGen}.0 – the board slot runs it at PCIe ${p.mb.specs.pcieGen}.0 (negligible impact).`, 'gpu');
    if (p.pcCase && p.pcCase.specs.type === 'Mini-ITX' && p.gpu.specs.slots > 3)
      add('error', 'gpu-thickness', `${p.gpu.specs.slots}-slot GPU is too thick for this small form factor case.`, 'gpu');
  }
  if (p.expansion && p.gpu && p.gpu.specs.slots > 3) add('error', 'pcie-blocked', 'GPU blocks the second PCIe slot used by the expansion card.', 'expansion');

  // PSU
  if (p.psu) {
    const pw = estimatePower(b, 1, 1);
    const load = pw.total / p.psu.specs.wattage;
    if (load > 1) add('error', 'psu-capacity', `Estimated peak load ${Math.round(pw.total)} W exceeds the ${p.psu.specs.wattage} W PSU – it will shut down under load.`, 'psu');
    else if (load > 0.85) add('warning', 'psu-headroom', `Peak load ${Math.round(pw.total)} W is ${Math.round(load * 100)}% of PSU capacity – little headroom.`, 'psu');
    if (p.gpu && p.gpu.specs.recommendedPsu > p.psu.specs.wattage)
      add('warning', 'psu-recommend', `${p.gpu.specs.gpu} board partner recommends a ${p.gpu.specs.recommendedPsu} W PSU.`, 'psu');
    if (!p.psu.specs.atx3 && pw.transientPeak > p.psu.specs.wattage * 1.3)
      add('warning', 'psu-transient', 'GPU power spikes may trip over-current protection on this non-ATX 3.x PSU.', 'psu');
    const need = gpuPcieLeads(b);
    const c = p.psu.specs.connectors;
    if (need.hpwr > 0 && c.hpwr < need.hpwr) {
      const adapterLeads = need.hpwr * (p.gpu!.specs.tbp > 450 ? 4 : 3);
      if (c.pcie8 >= adapterLeads) add('warning', 'adapter-16pin', `PSU has no native 12V-2x6 cable – the bundled ${adapterLeads}× 8-pin adapter will be used.`, 'psu', 'gpu');
      else add('error', 'psu-16pin', `GPU needs a 16-pin 12V-2x6 connector; PSU has none and only ${c.pcie8} PCIe 8-pin leads.`, 'psu', 'gpu');
    }
    if (need.eight > c.pcie8) add('error', 'psu-pcie', `GPU needs ${need.eight} PCIe 8-pin leads; PSU has ${c.pcie8}.`, 'psu', 'gpu');
    if (p.cpu && p.cpu.specs.maxPower > 200 && c.eps < 2) add('warning', 'psu-eps', 'High-power CPU – a second EPS 8-pin cable is recommended.', 'psu');
    const sata = p.bays.length;
    if (sata > c.sata) add('error', 'psu-sata', `${sata} SATA drives but only ${c.sata} SATA power connectors.`, 'psu');
    if (p.pcCase) {
      if (p.pcCase.specs.psuType === 'SFX' && p.psu.specs.formFactor !== 'SFX') add('error', 'psu-form', 'Case requires an SFX power supply.', 'psu');
      if (p.pcCase.specs.psuType === 'ATX' && p.psu.specs.formFactor === 'SFX') add('info', 'psu-sfx-bracket', 'SFX PSU in an ATX case – an SFX-to-ATX bracket is used.', 'psu');
    }
  }

  // Board <-> case
  if (p.mb && p.pcCase && !p.pcCase.specs.formFactors.includes(p.mb.specs.formFactor))
    add('error', 'form-factor', `${p.mb.specs.formFactor} board does not fit ${p.pcCase.name}.`, 'motherboard');

  // Storage
  if (p.mb) {
    if (p.bays.length > p.mb.specs.sataPorts) add('error', 'sata-ports', `${p.bays.length} SATA drives but the board has ${p.mb.specs.sataPorts} SATA ports.`);
    for (const d of p.m2) {
      if ((d.item.specs.pcieGen ?? 0) > p.mb.specs.m2Gen)
        add('info', 'm2-gen', `${d.item.name} is PCIe ${d.item.specs.pcieGen}.0 – slot runs at PCIe ${p.mb.specs.m2Gen}.0 speed.`, `m2-${d.slot}`);
    }
  }

  // Fans
  if (p.mb) {
    const headersNeeded = p.fans.length + (p.cooler ? (p.cooler.specs.radiatorMm ? 1 : 0) : 0);
    if (headersNeeded > p.mb.specs.fanHeaders) add('warning', 'fan-headers', `${headersNeeded} fans/pumps but only ${p.mb.specs.fanHeaders} fan headers – a fan hub/splitter is needed.`);
  }
  if (p.pcCase) {
    const intake = p.fans.filter((f) => f.direction === 'intake').length + (p.cooler?.specs.radiatorMm && b.radiatorMount === 'front' ? 1 : 0);
    const exhaust = p.fans.filter((f) => f.direction === 'exhaust').length;
    if (p.fans.length === 0 && !p.cooler?.specs.radiatorMm) add('warning', 'no-case-fans', 'No case fans – hot air will build up inside the case.');
    else if (intake === 0) add('warning', 'no-intake', 'No intake fans – negative pressure pulls dust through every gap.');
    else if (exhaust === 0 && !(p.cooler?.specs.radiatorMm && b.radiatorMount === 'top')) add('warning', 'no-exhaust', 'No exhaust fans – hot air is trapped inside the case.');
  }

  return out;
}

export function compatStatus(issues: Issue[]): 'compatible' | 'warning' | 'incompatible' {
  if (issues.some((i) => i.level === 'error')) return 'incompatible';
  if (issues.some((i) => i.level === 'warning')) return 'warning';
  return 'compatible';
}

/** Quick pre-purchase compatibility of an item against an existing build (for store/inventory badges). */
export function itemFitsBuild(b: Build, item: HardwareItem): InstallCheck {
  const p = resolve(b);
  switch (item.category) {
    case 'cpu':
      if (p.mb && p.mb.specs.socket !== item.specs.socket) return no(`Needs ${item.specs.socket} board`);
      if (p.mb && !item.specs.memory.includes(p.mb.specs.memoryType)) return no(`No ${p.mb.specs.memoryType} support`);
      return yes;
    case 'motherboard':
      if (p.cpu && p.cpu.specs.socket !== item.specs.socket) return no(`CPU is ${p.cpu.specs.socket}`);
      if (p.pcCase && !p.pcCase.specs.formFactors.includes(item.specs.formFactor)) return no(`Case lacks ${item.specs.formFactor}`);
      if (p.ram.length && p.ram[0].item.specs.type !== item.specs.memoryType) return no(`RAM is ${p.ram[0].item.specs.type}`);
      return yes;
    case 'memory':
      if (p.mb && p.mb.specs.memoryType !== item.specs.type) return no(`Board takes ${p.mb.specs.memoryType}`);
      return yes;
    case 'cooler':
      if (p.cpu && !item.specs.sockets.includes(p.cpu.specs.socket)) return no(`No ${p.cpu.specs.socket} mount`);
      if (p.pcCase && item.specs.heightMm && item.specs.heightMm > p.pcCase.specs.maxCoolerHeight) return no('Too tall for case');
      if (p.pcCase && item.specs.radiatorMm && !chooseRadiatorMount(p.pcCase, item)) return no('No radiator mount');
      return yes;
    case 'gpu':
      if (p.pcCase && item.specs.lengthMm > p.pcCase.specs.maxGpuLength) return no('Too long for case');
      return yes;
    case 'psu':
      if (p.pcCase && p.pcCase.specs.psuType === 'SFX' && item.specs.formFactor !== 'SFX') return no('Case needs SFX');
      return yes;
    case 'case':
      if (p.mb && !item.specs.formFactors.includes(p.mb.specs.formFactor)) return no(`No ${p.mb.specs.formFactor}`);
      if (p.gpu && p.gpu.specs.lengthMm > item.specs.maxGpuLength) return no('GPU too long');
      return yes;
    case 'fan':
      if (p.pcCase && item.specs.size > p.pcCase.specs.fanSlots.size) return no(`Case mounts are ${p.pcCase.specs.fanSlots.size} mm`);
      return yes;
    default:
      return yes;
  }
}
