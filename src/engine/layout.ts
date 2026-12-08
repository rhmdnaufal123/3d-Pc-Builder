import * as THREE from 'three';
import type { CaseItem, MotherboardItem, FormFactor } from '../types/hardware';
import type { Build } from '../core/build';
import { caseFanSlots, resolve } from '../core/build';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const FF_SIZE: Record<FormFactor, { w: number; h: number }> = {
  ATX: { w: 0.244, h: 0.305 },
  'Micro-ATX': { w: 0.244, h: 0.244 },
  'Mini-ITX': { w: 0.17, h: 0.17 },
  'E-ATX': { w: 0.277, h: 0.305 },
  CEB: { w: 0.267, h: 0.305 },
};

/** Motherboard-local layout. Origin: rear-top PCB corner, components on +X, y down negative, z toward front. */
export interface MbLayout {
  w: number;
  h: number;
  socket: THREE.Vector3;
  ram: THREE.Vector3[];
  pcie: THREE.Vector3[]; // slot start (rear end)
  m2: THREE.Vector3[]; // centre of the M.2 drive
  ports: Record<string, THREE.Vector3>;
  leds: THREE.Vector3;
  standoffs: THREE.Vector3[];
  chipset: THREE.Vector3;
}

export function mbLayout(mb: MotherboardItem): MbLayout {
  const { w, h } = FF_SIZE[mb.specs.formFactor];
  const itx = mb.specs.formFactor === 'Mini-ITX';
  const socket = itx ? V(0, -0.062, 0.07) : V(0, -0.078, 0.098);
  const ram: THREE.Vector3[] = [];
  const n = mb.specs.memorySlots;
  const ramZ0 = itx ? 0.128 : 0.152;
  const ramY = itx ? -0.082 : -0.088;
  for (let i = 0; i < n; i++) {
    const gap = n === 4 && i >= 2 ? 0.006 : 0;
    ram.push(V(0, ramY, ramZ0 + i * 0.0095 + gap));
  }
  const pcie: THREE.Vector3[] = [V(0, itx ? -0.146 : -0.152, 0.03)];
  if (!itx) pcie.push(V(0, -0.152 - 3 * 0.02032, 0.03));
  const m2cands = itx
    ? [V(0, -0.118, 0.085), V(0, -0.03, 0.035), V(0, -0.158, 0.12)]
    : [V(0, -0.126, 0.1), V(0, -0.183, 0.11), V(0, -0.245, 0.11), V(0, -0.272, 0.11), V(0, -0.2, 0.19)];
  const m2 = m2cands.slice(0, Math.max(0, mb.specs.m2Slots)).filter((p) => p.y > -h + 0.02);
  const ports: Record<string, THREE.Vector3> = {
    atx24: V(0.012, itx ? -0.04 : -0.13, w - 0.008),
    eps1: V(0.01, -0.008, 0.03),
    eps2: V(0.01, -0.008, 0.052),
    cpufan: V(0.006, -0.008, itx ? 0.115 : 0.14),
    pump: V(0.006, -0.008, itx ? 0.13 : 0.155),
    sysfan: V(0.006, -h + 0.008, w * 0.5),
    argb: V(0.006, -h + 0.008, 0.06),
    fpanel: V(0.006, -h + 0.008, w - 0.03),
    usb: V(0.008, itx ? -0.12 : -0.2, w - 0.008),
    audio: V(0.006, -h + 0.008, 0.018),
    sata: V(0.008, -h + 0.05, w - 0.008),
  };
  const leds = V(0.003, ports.atx24.y - 0.05, w - 0.022);
  const standoffs: THREE.Vector3[] = [];
  if (itx) standoffs.push(V(0, -0.006, 0.01), V(0, -0.006, w - 0.01), V(0, -h + 0.01, 0.01), V(0, -h + 0.01, w - 0.01));
  else {
    const ys = [-0.008, -h * 0.5, -h + 0.008];
    const zs = [0.012, w * 0.52, w - 0.008];
    for (const y of ys) for (const z of zs) standoffs.push(V(0, y, z));
    if (mb.specs.formFactor === 'Micro-ATX') standoffs.splice(4, 1);
  }
  const chipset = itx ? V(0, -0.14, 0.13) : V(0, -h * 0.74, w - 0.06);
  return { w, h, socket, ram, pcie, m2, ports, leds, standoffs, chipset };
}

export type FanAxis = 'z' | 'y';

export interface CaseLayout {
  W: number;
  H: number;
  D: number;
  trayX: number;
  mainX: number; // centre of main chamber
  shroudH: number;
  dual: boolean;
  open: boolean;
  sff: boolean;
  mbOrigin: THREE.Vector3;
  psu: { pos: THREE.Vector3; rotZ: number; connector: THREE.Vector3 };
  fans: Record<string, { pos: THREE.Vector3; axis: FanAxis; size: number }>;
  bays: { pos: THREE.Vector3; kind: '3.5' | '2.5' }[];
  radiator: Record<string, { pos: THREE.Vector3; axis: FanAxis }>;
  io: THREE.Vector3;
  powerButton: THREE.Vector3;
}

export function caseLayout(c: CaseItem): CaseLayout {
  const dims = c.dimensions ?? { w: 230, h: 466, d: 453 };
  const W = dims.w / 1000;
  const H = dims.h / 1000;
  const D = dims.d / 1000;
  const type = c.specs.type;
  const dual = type === 'Dual Chamber';
  const open = type === 'Open Frame';
  const sff = type === 'Mini-ITX';
  const trayGap = dual ? 0.1 : sff ? 0.014 : 0.026;
  const trayX = -W / 2 + trayGap;
  const mainX = (trayX + W / 2) / 2;
  const shroudH = sff || open ? 0 : dual ? 0.0 : 0.095;
  const mbOrigin = V(trayX + 0.009, H - (sff ? 0.018 : 0.034), -D / 2 + (sff ? 0.012 : 0.022));
  // PSU
  let psu: CaseLayout['psu'];
  const psuLen = 0.16;
  if (sff) psu = { pos: V(mainX - 0.01, H - 0.045, D / 2 - 0.07), rotZ: 0, connector: V(mainX, H - 0.045, D / 2 - 0.13) };
  else if (dual) psu = { pos: V(-W / 2 + 0.05, 0.09, -D / 2 + psuLen / 2 + 0.02), rotZ: Math.PI / 2, connector: V(-W / 2 + 0.05, 0.09, -D / 2 + psuLen + 0.03) };
  else if (open) psu = { pos: V(trayX - 0.06, 0.11, -D / 2 + psuLen / 2 + 0.06), rotZ: 0, connector: V(trayX - 0.06, 0.11, -D / 2 + psuLen + 0.07) };
  else psu = { pos: V(mainX, 0.05, -D / 2 + psuLen / 2 + 0.015), rotZ: 0, connector: V(mainX, 0.05, -D / 2 + psuLen + 0.02) };
  // Fans
  const fans: CaseLayout['fans'] = {};
  const size = c.specs.fanSlots.size / 1000;
  for (const s of caseFanSlots(c)) {
    let pos: THREE.Vector3;
    let axis: FanAxis = 'z';
    const i = s.index;
    switch (s.position) {
      case 'front':
        pos = V(mainX, H - 0.05 - (i + 0.5) * (size + 0.006), D / 2 - 0.022);
        if (sff) pos = V(mainX, 0.06 + (i + 0.5) * (size + 0.006), D / 2 - 0.02);
        break;
      case 'top':
        pos = V(mainX + (dual ? 0 : 0.015), H - 0.02, D / 2 - 0.075 - (i + 0.5) * (size + 0.006));
        if (sff) pos = V(mainX, H - 0.015, -D / 2 + 0.2 + (i + 0.5) * (size + 0.006));
        axis = 'y';
        break;
      case 'rear':
        pos = V(mainX, mbOrigin.y - 0.085, -D / 2 + 0.018);
        break;
      default:
        pos = V(mainX, 0.022, D / 2 - 0.07 - (i + 0.5) * (size + 0.006));
        axis = 'y';
    }
    fans[s.id] = { pos, axis, size };
  }
  const radiator: CaseLayout['radiator'] = {
    top: { pos: V(mainX + (dual ? 0 : 0.015), H - 0.05, 0), axis: 'y' },
    front: { pos: V(mainX, 0, D / 2 - 0.058), axis: 'z' },
    side: { pos: V(mainX, 0, D / 2 - 0.058), axis: 'z' },
    bottom: { pos: V(mainX, 0.052, 0), axis: 'y' },
  };
  // Drive bays
  const bays: CaseLayout['bays'] = [];
  for (let i = 0; i < c.specs.bays35; i++) bays.push({ pos: V(dual ? -W / 2 + 0.05 : mainX, 0.012 + i * 0.03, dual ? D / 2 - 0.12 : D / 2 - 0.13), kind: '3.5' });
  for (let i = 0; i < c.specs.bays25; i++)
    bays.push({ pos: sff ? V(mainX, 0.03, D / 2 - 0.08) : V(dual ? mainX : mainX - 0.01, shroudH + 0.005, -0.02 + i * 0.08 - (dual ? 0.12 : 0)), kind: '2.5' });
  const io = V(W / 2 - 0.03, H - 0.006, D / 2 - 0.05);
  const powerButton = V(W / 2 - 0.035, H + 0.002, D / 2 - 0.035);
  return { W, H, D, trayX, mainX, shroudH, dual, open, sff, mbOrigin, psu, fans, bays, radiator, io, powerButton };
}

export interface SlotPose {
  pos: THREE.Vector3;
  rot: THREE.Euler;
}

/** Pose (case-local) for every slot of a build, plus anchor points for cables. */
export function slotPoses(b: Build): { poses: Record<string, SlotPose>; cl: CaseLayout | null; ml: MbLayout | null } {
  const p = resolve(b);
  const poses: Record<string, SlotPose> = {};
  if (!p.pcCase) return { poses, cl: null, ml: null };
  const cl = caseLayout(p.pcCase);
  const e = () => new THREE.Euler();
  poses.case = { pos: V(0, 0, 0), rot: e() };
  poses.motherboard = { pos: cl.mbOrigin.clone(), rot: e() };
  poses.psu = { pos: cl.psu.pos.clone(), rot: new THREE.Euler(0, 0, cl.psu.rotZ) };
  for (const [id, f] of Object.entries(cl.fans)) poses[id] = { pos: f.pos.clone(), rot: f.axis === 'y' ? new THREE.Euler(-Math.PI / 2, 0, 0) : e() };
  cl.bays.forEach((bay, i) => (poses[`bay-${i}`] = { pos: bay.pos.clone(), rot: e() }));
  let ml: MbLayout | null = null;
  const mb = p.mb;
  if (mb) {
    ml = mbLayout(mb);
    const o = cl.mbOrigin;
    const at = (v: THREE.Vector3, dx = 0) => V(o.x + v.x + dx, o.y + v.y, o.z + v.z);
    poses.cpu = { pos: at(ml.socket, 0.006), rot: e() };
    poses.cooler = { pos: at(ml.socket, 0.0115), rot: e() };
    ml.ram.forEach((r, i) => (poses[`ram-${i}`] = { pos: at(r, 0.0065), rot: e() }));
    ml.m2.forEach((r, i) => (poses[`m2-${i}`] = { pos: at(r, 0.003), rot: e() }));
    poses.gpu = { pos: at(ml.pcie[0], 0.011).add(V(0, 0, -0.03 - 0.012)), rot: e() };
    if (ml.pcie[1]) poses.expansion = { pos: at(ml.pcie[1], 0.011).add(V(0, 0, -0.042)), rot: e() };
  }
  return { poses, cl, ml };
}
