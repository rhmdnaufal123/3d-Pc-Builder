// Power-on / POST simulation. Faults are derived from the real state of the
// build (missing parts, unplugged cables, incompatibilities).

import type { Build } from './build';
import { resolve, storageDevices } from './build';
import { isConnected, requiredCables } from './cables';
import { checkBuild } from './compatibility';
import { memoryConfig } from './performance';

export type DebugLed = 'CPU' | 'DRAM' | 'VGA' | 'BOOT';
export const DEBUG_LEDS: DebugLed[] = ['CPU', 'DRAM', 'VGA', 'BOOT'];

/** Beep codes (AMI style): s = short, l = long. */
export const BEEPS: Record<string, string> = {
  ok: 's',
  dram: 'l l l',
  vga: 'l s s s',
  cpu: 's s s s s',
  boot: '',
};

export interface PostResult {
  powers: boolean;
  noPowerReason?: string;
  haltAt: DebugLed | null;
  beep: string | null;
  error: string | null;
  hint: string | null;
  warnings: string[];
  memTrainingFailed: boolean;
  detectedDrives: string[];
  bootDrive: string | null;
  fansSpin: boolean;
}

export function detectedDrives(b: Build): string[] {
  return storageDevices(b)
    .filter(({ slot }) => {
      if (slot.startsWith('m2-')) return true;
      const n = slot.split('-')[1];
      return isConnected(b, `sata-data-${n}`) && isConnected(b, `sata-pwr-${n}`);
    })
    .map((d) => d.slot);
}

export function runPost(b: Build): PostResult {
  const p = resolve(b);
  const r: PostResult = {
    powers: false,
    haltAt: null,
    beep: null,
    error: null,
    hint: null,
    warnings: [],
    memTrainingFailed: false,
    detectedDrives: [],
    bootDrive: null,
    fansSpin: false,
  };
  if (!p.psu) return { ...r, noPowerReason: 'No power supply installed.' };
  if (!p.mb) return { ...r, noPowerReason: 'No motherboard installed.' };
  if (!isConnected(b, 'atx24'))
    return { ...r, noPowerReason: 'Nothing happens. The motherboard has no standby power – the 24-pin ATX cable is not connected.' };
  if (!isConnected(b, 'front-panel'))
    return { ...r, noPowerReason: 'Nothing happens when you press the power button. The front-panel connector (PWR_SW) is not plugged into the motherboard header.' };

  r.powers = true;
  r.fansSpin = true;
  const issues = checkBuild(b);

  // CPU stage
  const cpuFail = (msg: string, hint: string) => ({ ...r, haltAt: 'CPU' as DebugLed, beep: BEEPS.cpu, error: msg, hint });
  if (!p.cpu) return cpuFail('CPU LED stays lit – no processor detected.', 'Install a CPU in the socket.');
  if (p.cpu.specs.socket !== p.mb.specs.socket) return cpuFail('CPU LED stays lit – unsupported processor.', 'CPU and motherboard sockets differ.');
  if (!isConnected(b, 'eps-1')) return cpuFail('CPU LED stays lit – the processor has no power.', 'Connect the CPU EPS 8-pin cable at the top-left of the board.');
  if (issues.some((i) => i.code === 'bios-update'))
    return cpuFail('CPU LED stays lit – the board BIOS does not recognise this processor.', 'Use BIOS Flashback (motherboard context menu) to update the BIOS without a CPU.');
  if (!p.cpu.specs.memory.includes(p.mb.specs.memoryType)) return cpuFail('CPU LED stays lit – memory controller incompatible.', 'This CPU cannot use the board\'s memory type.');

  // DRAM stage
  const dramFail = (msg: string, hint: string) => ({ ...r, haltAt: 'DRAM' as DebugLed, beep: BEEPS.dram, error: msg, hint });
  if (!p.ram.length) return dramFail('DRAM LED – no memory detected (3 long beeps).', 'Install at least one memory module (A2 first).');
  if (p.ram.some((x) => x.item.specs.type !== p.mb!.specs.memoryType)) return dramFail('DRAM LED – incompatible memory type.', 'Use memory that matches the board.');
  if (issues.some((i) => i.code === 'ram-capacity')) return dramFail('DRAM LED – memory capacity not supported.', 'Reduce installed capacity.');
  const maxRated = Math.max(...p.ram.map((x) => x.item.specs.speed));
  if (b.bios.xmp && (maxRated > p.mb.specs.maxMemSpeed || new Set(p.ram.map((x) => x.item.id)).size > 1)) {
    r.memTrainingFailed = true;
    r.warnings.push('Overclocking failed! Memory training could not complete at the XMP/EXPO speed. Settings were restored to defaults.');
  }

  // VGA stage
  const vgaFail = (msg: string, hint: string) => ({ ...r, haltAt: 'VGA' as DebugLed, beep: BEEPS.vga, error: msg, hint });
  if (p.gpu) {
    const gpuCables = requiredCables(b).filter((c) => c.to === 'gpu:power');
    if (gpuCables.some((c) => !isConnected(b, c.id)))
      return vgaFail('VGA LED – the graphics card is not receiving power (1 long 3 short beeps).', 'Connect every PCIe power connector on the GPU.');
  } else if (!p.cpu.specs.igpu) return vgaFail('VGA LED – no display device (1 long 3 short beeps).', 'This CPU has no iGPU: install a graphics card.');

  // Warnings that pause POST
  if (p.cooler && !isConnected(b, 'cpu-fan')) r.warnings.push('CPU Fan Error! Press F1 to Run SETUP. (cooler fans not on CPU_FAN header)');
  if (!p.cooler) r.warnings.push('No CPU cooler detected – the CPU will hit thermal shutdown within seconds.');
  if (p.cooler?.specs.radiatorMm && !isConnected(b, 'pump')) r.warnings.push('AIO pump is not powered – CPU temperature will climb rapidly.');

  // BOOT stage
  r.detectedDrives = detectedDrives(b);
  const order = b.bios.bootOrder.filter((s) => r.detectedDrives.includes(s));
  const bootable = order.find((s) => s === b.osDrive) ?? (b.osDrive && r.detectedDrives.includes(b.osDrive) ? b.osDrive : null);
  r.bootDrive = bootable ?? null;
  if (!r.detectedDrives.length) {
    return {
      ...r,
      haltAt: 'BOOT',
      beep: BEEPS.ok,
      error: 'Reboot and Select proper Boot device or Insert Boot Media in selected Boot device.',
      hint: storageDevices(b).length ? 'Drives are installed but not detected – check SATA data and power cables.' : 'Install a storage drive.',
    };
  }
  if (!bootable) {
    return {
      ...r,
      haltAt: 'BOOT',
      beep: BEEPS.ok,
      error: 'No operating system found on the detected drives.',
      hint: 'Open BIOS → Boot and install the OS from the USB installer.',
    };
  }
  r.beep = BEEPS.ok;
  return r;
}

export function biosSummary(b: Build) {
  const p = resolve(b);
  const mem = memoryConfig(b);
  return {
    board: p.mb?.name ?? '-',
    biosVersion: p.mb ? (b.biosFlashed ? `${p.mb.releaseYear + 2}.12 (flashed)` : `${p.mb.releaseYear}.08`) : '-',
    cpu: p.cpu ? `${p.cpu.brand} ${p.cpu.name} @ ${p.cpu.specs.baseClock.toFixed(2)} GHz` : '-',
    memory: mem ? `${mem.capacity} GB ${mem.type} @ ${mem.speed} MT/s CL${mem.cas} (${mem.channels === 1 ? 'single' : mem.channels === 2 ? 'dual' : mem.channels + '-'}-channel)` : '-',
    gpu: p.gpu ? p.gpu.name : p.cpu?.specs.igpu ? p.cpu.specs.igpu + ' (iGPU)' : '-',
  };
}
