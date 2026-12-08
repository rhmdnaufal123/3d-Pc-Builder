import * as THREE from 'three';
import type { CoolerItem, FanItem, GpuItem, PsuItem, StorageItem, HardwareItem } from '../../types/hardware';
import { M, labelTexture, mat, rgbMaterial } from '../materials';
import { box, buildFan, cyl, emptyModel, finStack, finsX, roundedBox, type PartModel } from './common';
import { buildCpu, buildExpansion, buildM2, buildMotherboard, buildRam } from './boardModels';
import { buildCase } from './caseModel';

/**
 * GPU: origin at the bracket bottom; length along +Z, card height along +X,
 * thickness along -Y (fans face down).
 */
export function buildGpu(item: GpuItem): PartModel {
  const m = emptyModel();
  const g = m.group;
  const s = item.specs;
  const L = s.lengthMm / 1000;
  const Hc = s.heightMm / 1000;
  const T = s.slots * 0.0203;
  const style = item.visual.style ?? 'dual';
  const shroud = mat(item.visual.color, style === 'fe' ? 0.85 : 0.35, style === 'fe' ? 0.32 : 0.5);
  const accent = mat(item.visual.accent ?? '#888', 0.8, 0.35);
  // bracket
  const brk = M.metal('#9da2a8');
  box(0.12, Math.max(0.0203, T * 0.85), 0.0012, brk, 0.06, -T / 2 + 0.004, 0.002, g);
  for (let i = 0; i < 3; i++) box(0.012, 0.008, 0.002, mat('#111', 0.3, 0.5), 0.02 + i * 0.03, -0.007, -0.0005, g);
  // PCB + gold fingers
  box(Math.min(Hc - 0.005, 0.11), 0.0016, L * 0.75, mat('#14301f', 0.2, 0.5), Math.min(Hc - 0.005, 0.11) / 2, 0, 0.004 + L * 0.375, g);
  box(0.006, 0.0018, 0.08, M.gold(), 0.002, 0, 0.042, g);
  // backplate (top, +Y)
  const bp = box(Hc, 0.002, L - 0.004, mat(style === 'fe' ? '#3a3b3e' : '#1c1d20', 0.7, 0.4), Hc / 2, 0.003, 0.004 + L / 2, g);
  bp.castShadow = true;
  const logo = new THREE.Mesh(
    new THREE.PlaneGeometry(L * 0.5, Hc * 0.25),
    new THREE.MeshStandardMaterial({ map: labelTexture(s.vendor === 'NVIDIA' ? 'GEFORCE RTX' : s.vendor === 'AMD' ? 'RADEON' : 'INTEL ARC', '#00000000', '#d6d6d6', 512, 96, 'bold 60px sans-serif'), transparent: true }),
  );
  logo.rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
  logo.position.set(Hc * 0.5, 0.0042, 0.004 + L * 0.5);
  g.add(logo);
  // heatsink
  const finMat = M.fin();
  const hsT = T - 0.012;
  const fins = finsX(Hc - 0.01, hsT * 0.75, L - 0.02, Math.round(L * 260), finMat);
  fins.position.set(Hc / 2, -hsT * 0.45, 0.004 + L / 2);
  g.add(fins);
  // shroud (bottom side, -Y) with fan cut-outs
  const shroudPlate = box(Hc, 0.004, L, shroud, Hc / 2, -T + 0.002, 0.004 + L / 2, g);
  shroudPlate.castShadow = true;
  box(Hc, T * 0.7, 0.006, shroud, Hc / 2, -T * 0.55, 0.004 + L - 0.003, g);
  box(0.006, T - 0.004, L, shroud, Hc - 0.003, -T / 2, 0.004 + L / 2, g); // top edge (visible from glass)
  // edge brand plate
  const edge = new THREE.Mesh(
    new THREE.PlaneGeometry(L * 0.55, T * 0.4),
    new THREE.MeshStandardMaterial({ map: labelTexture(item.brand.toUpperCase() + '  ' + s.gpu.replace(/GeForce |Radeon /, ''), '#00000000', '#e6e6e6', 1024, 96, 'bold 58px sans-serif'), transparent: true }),
  );
  edge.rotation.set(0, Math.PI / 2, 0);
  edge.position.set(Hc + 0.0002, -T / 2, 0.004 + L * 0.42);
  g.add(edge);
  if (item.visual.rgb) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.004, L * 0.6), rgbMaterial());
    strip.position.set(Hc + 0.001, -T * 0.78, 0.004 + L * 0.5);
    g.add(strip);
    m.rgb.push({ mesh: strip, zone: 'gpu' });
  }
  if (style === 'fe') {
    // accent band
    box(0.004, T * 0.8, L, accent, Hc - 0.002, -T / 2, 0.004 + L / 2, g).castShadow = false;
  }
  // fans
  const n = s.fans;
  const fanD = Math.min(Hc - 0.012, (L - 0.03) / n - 0.004);
  for (let i = 0; i < n; i++) {
    const f = buildFan(fanD, { color: item.visual.color, accent: '#111', blades: 11, thickness: 0.012 });
    f.group.rotation.x = Math.PI / 2;
    const z = style === 'fe' ? (i === 0 ? 0.004 + L * 0.22 : 0.004 + L * 0.8) : 0.004 + 0.02 + fanD / 2 + i * (fanD + 0.004);
    f.group.position.set(Hc / 2, -T + 0.004, z);
    g.add(f.group);
    m.spinners.push({ obj: f.rotor, speed: i % 2 ? -1 : 1, kind: 'gpu' });
  }
  // power connector(s) on top edge
  const pc = s.power.find((p) => p.type === '16pin') ? 1 : s.power.reduce((a, p) => a + p.count, 0);
  for (let i = 0; i < pc; i++) box(0.007, 0.008, 0.019, mat('#111', 0.2, 0.5), Hc + 0.003, -T * 0.4, 0.004 + L * 0.62 + i * 0.022, g);
  m.anchors.power = new THREE.Vector3(Hc + 0.007, -T * 0.4, 0.004 + L * 0.62 + ((pc - 1) * 0.022) / 2);
  for (let i = 0; i < Math.min(3, Math.ceil(s.slots)); i++) m.anchors[`screw${i}`] = new THREE.Vector3(0.112, -i * 0.0203, 0.003);
  m.heat = [shroud];
  return m;
}

/** Cooler: origin at the CPU top surface; extends along +X. */
export function buildCooler(item: CoolerItem): PartModel {
  const m = emptyModel();
  const g = m.group;
  const s = item.specs;
  const style = item.visual.style ?? s.type;
  if (s.type === 'stock') {
    const shroud = mat(item.visual.color, 0.2, 0.5);
    const hgt = (s.heightMm ?? 50) / 1000;
    const r = 0.048;
    const fins = cyl(r * 0.95, r * 0.95, hgt * 0.45, M.aluminium(), 32, g);
    fins.rotation.z = Math.PI / 2;
    fins.position.x = hgt * 0.22;
    const cover = cyl(r, r, hgt * 0.5, shroud, 32, g);
    cover.rotation.z = Math.PI / 2;
    cover.position.x = hgt * 0.7;
    const f = buildFan(0.08, { color: '#111', accent: '#151515', blades: 7, thickness: 0.012 });
    f.group.rotation.y = Math.PI / 2;
    f.group.position.x = hgt * 0.72;
    for (const ch of f.group.children) if (ch !== f.rotor) ch.visible = false;
    g.add(f.group);
    m.spinners.push({ obj: f.rotor, speed: 1, kind: 'cooler' });
    if (style === 'stock-intel') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.95, 0.002, 6, 40), mat('#0068b5', 0.2, 0.4, { emissive: '#003a6b', emissiveIntensity: 0.6 }));
      ring.rotation.y = Math.PI / 2;
      ring.position.x = hgt * 0.96;
      g.add(ring);
    }
    m.anchors.fan = new THREE.Vector3(hgt * 0.5, 0.05, 0);
    m.anchors.pump = m.anchors.fan.clone();
    for (let i = 0; i < 4; i++) m.anchors[`screw${i}`] = new THREE.Vector3(0.004, i < 2 ? 0.045 : -0.045, i % 2 ? 0.045 : -0.045);
    return m;
  }
  if (s.type === 'aio' || s.type === 'custom') {
    // pump block on CPU – radiator is built separately (buildRadiator)
    const pump = mat(item.visual.color, 0.4, 0.4);
    const block = roundedBox(0.062, 0.062, 0.03, 0.012, pump, g);
    block.rotation.y = Math.PI / 2;
    block.position.x = 0.017;
    const cap = new THREE.Mesh(new THREE.CircleGeometry(0.026, 40), style === 'aio-lcd' ? new THREE.MeshStandardMaterial({ color: '#000', emissive: '#4cc9f0', emissiveIntensity: 0.6 }) : mat('#111', 0.5, 0.3));
    cap.rotation.y = Math.PI / 2;
    cap.position.x = 0.0325;
    g.add(cap);
    if (item.visual.rgb || style === 'aio-lcd') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.0025, 8, 48), rgbMaterial());
      ring.rotation.y = Math.PI / 2;
      ring.position.x = 0.032;
      g.add(ring);
      m.rgb.push({ mesh: ring, zone: 'cooler' });
    }
    if (s.type === 'custom') {
      // reservoir tube next to the block
      const res = cyl(0.025, 0.025, 0.16, new THREE.MeshPhysicalMaterial({ color: '#7fd3ff', transparent: true, opacity: 0.45, roughness: 0.05, emissive: '#0a3a66', emissiveIntensity: 0.5 }), 24, g);
      res.position.set(0.06, -0.02, 0.09);
      res.userData.reservoir = true;
    }
    m.anchors.tubeA = new THREE.Vector3(0.03, 0.022, 0.02);
    m.anchors.tubeB = new THREE.Vector3(0.03, 0.022, -0.02);
    m.anchors.fan = new THREE.Vector3(0.025, 0.03, -0.03);
    m.anchors.pump = new THREE.Vector3(0.02, 0.03, 0.03);
    for (let i = 0; i < 4; i++) m.anchors[`screw${i}`] = new THREE.Vector3(0.006, i < 2 ? 0.04 : -0.04, i % 2 ? 0.04 : -0.04);
    return m;
  }
  // tower / dual tower
  const H = (s.heightMm ?? 155) / 1000;
  const dual = s.type === 'dual-tower';
  const fanS = s.fanSize / 1000;
  const stackW = dual ? 0.05 : 0.055;
  const finMat = item.visual.color === '#141414' || item.visual.color === '#1b1b1d' || item.visual.color === '#151517' ? mat('#1b1c1e', 0.8, 0.45) : M.fin();
  const towers = dual ? [-0.03, 0.03] : [0];
  // base + heatpipes
  box(0.012, 0.04, 0.04, M.copper(), 0.006, 0, 0, g);
  const pipeMat = finMat === M.fin() ? M.copper() : mat('#1b1c1e', 0.9, 0.3);
  for (let i = 0; i < (dual ? 6 : 4); i++) {
    const p = cyl(0.003, 0.003, H - 0.02, pipeMat, 10, g);
    p.rotation.z = Math.PI / 2;
    p.position.set(H / 2, -0.03 + (i % 4) * 0.02, towers[i % towers.length]);
  }
  for (const z of towers) {
    const st = finStack(H - 0.035, fanS + 0.005, stackW - 0.006, Math.round(stackW * 900), finMat);
    st.position.set(0.035 + (H - 0.035) / 2, 0, z);
    g.add(st);
    // top plate
    const top = box(0.003, fanS + 0.005, stackW, item.visual.accent === '#6b3f2a' ? mat('#c9b8a6', 0.2, 0.5) : mat(item.visual.accent ?? '#222', 0.6, 0.4), H - 0.0015, 0, z, g);
    top.castShadow = true;
  }
  // fans in front of stacks (blowing to rear, -Z)
  const fanZ = dual ? [0, 0.03 + stackW / 2 + 0.014] : [stackW / 2 + 0.014];
  const fansN = Math.min(s.fans, fanZ.length);
  for (let i = 0; i < fansN; i++) {
    const f = buildFan(fanS, { color: item.visual.color === '#c9b8a6' ? '#c9b8a6' : '#141414', accent: item.visual.accent, rgb: item.visual.rgb });
    f.group.position.set(0.035 + fanS / 2 + (H - 0.035 - fanS) / 2, 0, fanZ[i]);
    g.add(f.group);
    m.spinners.push({ obj: f.rotor, speed: 1, kind: 'cooler' });
    for (const r of f.rgbMeshes) m.rgb.push({ mesh: r, zone: 'cooler' });
  }
  if (s.fans > fansN && !dual) {
    const f = buildFan(fanS, { color: '#141414' });
    f.group.position.set(0.035 + fanS / 2 + (H - 0.035 - fanS) / 2, 0, -stackW / 2 - 0.014);
    g.add(f.group);
    m.spinners.push({ obj: f.rotor, speed: 1, kind: 'cooler' });
  }
  m.anchors.fan = new THREE.Vector3(0.04, fanS / 2, fanZ[0]);
  m.anchors.pump = m.anchors.fan.clone();
  for (let i = 0; i < 4; i++) m.anchors[`screw${i}`] = new THREE.Vector3(0.004, i < 2 ? 0.038 : -0.038, i % 2 ? 0.038 : -0.038);
  return m;
}

/** Radiator with its fans (local axis: fans along +Z face; length along Y). */
export function buildRadiator(item: CoolerItem): PartModel {
  const m = emptyModel();
  const g = m.group;
  const s = item.specs;
  const len = (s.radiatorMm ?? 240) / 1000 + 0.035;
  const wid = s.fanSize / 1000 + 0.004;
  const core = finStack(wid - 0.01, len - 0.03, 0.022, 60, mat('#1a1b1d', 0.7, 0.5));
  core.rotation.x = Math.PI / 2;
  core.rotation.z = Math.PI / 2;
  const coreG = new THREE.Group();
  const coreBox = box(wid, len, 0.027, mat('#202124', 0.6, 0.5), 0, 0, 0, coreG);
  coreBox.material = mat('#16171a', 0.6, 0.55);
  box(wid + 0.002, 0.018, 0.03, mat(item.visual.color, 0.4, 0.5), 0, len / 2, 0, coreG);
  box(wid + 0.002, 0.018, 0.03, mat(item.visual.color, 0.4, 0.5), 0, -len / 2, 0, coreG);
  g.add(coreG);
  const n = Math.round((s.radiatorMm ?? 240) / s.fanSize);
  const fs = s.fanSize / 1000;
  for (let i = 0; i < n; i++) {
    const f = buildFan(fs, { color: '#121212', accent: item.visual.accent, rgb: item.visual.rgb });
    f.group.position.set(0, -len / 2 + 0.0175 + fs / 2 + i * fs, 0.027);
    g.add(f.group);
    m.spinners.push({ obj: f.rotor, speed: 1, kind: 'cooler' });
    for (const r of f.rgbMeshes) m.rgb.push({ mesh: r, zone: 'cooler' });
  }
  m.anchors.tubeA = new THREE.Vector3(wid / 2 - 0.012, len / 2 + 0.005, -0.006);
  m.anchors.tubeB = new THREE.Vector3(wid / 2 - 0.03, len / 2 + 0.005, -0.006);
  return m;
}

/** PSU: box centred on origin; 150 × 86 × L; fan facing -Y, modular panel at +Z. */
export function buildPsu(item: PsuItem): PartModel {
  const m = emptyModel();
  const g = m.group;
  const s = item.specs;
  const sfx = s.formFactor === 'SFX';
  const W = sfx ? 0.125 : 0.15;
  const Hh = sfx ? 0.0635 : 0.086;
  const L = s.lengthMm / 1000;
  const body = mat(item.visual.color, 0.55, 0.45);
  box(W, Hh, L, body, 0, 0, 0, g);
  const f = buildFan(sfx ? 0.092 : 0.135, { color: '#0f0f0f', accent: '#151515', thickness: 0.006, blades: 7 });
  f.group.rotation.x = Math.PI / 2;
  f.group.position.set(0, -Hh / 2 - 0.001, 0);
  g.add(f.group);
  m.spinners.push({ obj: f.rotor, speed: 0.6, kind: 'fan' });
  const grill = new THREE.Mesh(new THREE.RingGeometry(0.01, 0.066, 32, 3), mat('#2a2a2a', 0.8, 0.4, { wireframe: true }));
  grill.rotation.x = Math.PI / 2;
  grill.position.y = -Hh / 2 - 0.0035;
  g.add(grill);
  const lbl = new THREE.Mesh(
    new THREE.PlaneGeometry(L * 0.8, Hh * 0.45),
    new THREE.MeshStandardMaterial({ map: labelTexture(`${item.brand}  ${s.wattage}W`, '#00000000', '#e4e4e4', 512, 96, 'bold 54px sans-serif'), transparent: true }),
  );
  lbl.rotation.y = Math.PI / 2;
  lbl.position.set(W / 2 + 0.0005, 0, 0);
  g.add(lbl);
  const eff = new THREE.Mesh(
    new THREE.PlaneGeometry(0.03, 0.03),
    new THREE.MeshStandardMaterial({ map: labelTexture(s.efficiency.replace('80 Plus ', ''), effColor(s.efficiency), '#111', 128, 128, 'bold 34px sans-serif') }),
  );
  eff.rotation.y = Math.PI / 2;
  eff.position.set(W / 2 + 0.0006, -Hh * 0.28, L * 0.38);
  g.add(eff);
  // modular sockets on +Z face
  if (s.modular !== 'Non') for (let i = 0; i < 8; i++) box(0.012, 0.008, 0.002, mat('#050505', 0.2, 0.6), -W / 2 + 0.02 + (i % 4) * 0.035, -0.015 + Math.floor(i / 4) * 0.025, L / 2 + 0.001, g);
  else {
    // non-modular cable bundle stub
    const bundle = cyl(0.014, 0.014, 0.03, mat('#151515', 0.1, 0.8), 12, g);
    bundle.rotation.x = Math.PI / 2;
    bundle.position.set(0, 0, L / 2 + 0.015);
  }
  // rear switch & socket at -Z
  box(0.03, 0.022, 0.003, mat('#111', 0.2, 0.6), -0.04, 0.02, -L / 2 - 0.001, g);
  box(0.012, 0.016, 0.004, mat('#b00', 0.2, 0.6), 0.03, 0.02, -L / 2 - 0.001, g);
  m.anchors.main = new THREE.Vector3(0, 0, L / 2 + 0.01);
  m.anchors.screw0 = new THREE.Vector3(-W / 2 + 0.008, Hh / 2 - 0.008, -L / 2 - 0.002);
  m.anchors.screw1 = new THREE.Vector3(W / 2 - 0.008, Hh / 2 - 0.008, -L / 2 - 0.002);
  m.anchors.screw2 = new THREE.Vector3(-W / 2 + 0.008, -Hh / 2 + 0.008, -L / 2 - 0.002);
  m.anchors.screw3 = new THREE.Vector3(W / 2 - 0.008, -Hh / 2 + 0.008, -L / 2 - 0.002);
  return m;
}

function effColor(e: string): string {
  return e.includes('Titanium') ? '#8e9aa6' : e.includes('Platinum') ? '#d9dde2' : e.includes('Gold') ? '#d4af37' : e.includes('Silver') ? '#c0c0c0' : e.includes('Bronze') ? '#b87333' : '#f2f2f2';
}

/** 2.5" / 3.5" drive lying flat: width X, height Y, length Z. */
export function buildDrive(item: StorageItem): PartModel {
  const m = emptyModel();
  const g = m.group;
  const big = item.specs.formFactor === '3.5"';
  const [w, h, l] = big ? [0.1016, 0.026, 0.147] : [0.0699, 0.007, 0.1];
  const body = item.specs.kind === 'HDD' ? M.aluminium() : mat(item.visual.color, 0.4, 0.5);
  box(w, h, l, body, 0, h / 2, 0, g);
  const lbl = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.85, l * 0.6),
    new THREE.MeshStandardMaterial({ map: labelTexture(`${item.brand} ${item.name.split(' ').slice(0, 2).join(' ')}`, item.specs.kind === 'HDD' ? '#e9e9e9' : item.visual.color, item.visual.accent ?? '#fff', 512, 256, 'bold 46px sans-serif') }),
  );
  lbl.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  lbl.position.set(0, h + 0.0004, 0);
  g.add(lbl);
  if (item.specs.kind === 'HDD') box(w, 0.006, l * 0.95, mat('#14301f', 0.2, 0.5), 0, 0.003, 0, g);
  box(0.03, 0.006, 0.004, mat('#111', 0.2, 0.5), -w / 2 + 0.025, h / 2, -l / 2 - 0.002, g);
  m.anchors.conn = new THREE.Vector3(-w / 2 + 0.025, h / 2, -l / 2 - 0.006);
  for (let i = 0; i < 4; i++) m.anchors[`screw${i}`] = new THREE.Vector3(i < 2 ? -w / 2 - 0.001 : w / 2 + 0.001, h / 2, i % 2 ? l * 0.3 : -l * 0.3);
  return m;
}

export function buildCaseFan(item: FanItem): PartModel {
  const m = emptyModel();
  const sz = item.specs.size / 1000;
  const f = buildFan(sz, { color: item.visual.color, accent: item.visual.accent, rgb: item.visual.rgb, thickness: item.id.includes('t30') ? 0.03 : 0.025 });
  m.group.add(f.group);
  m.spinners.push({ obj: f.rotor, speed: 1, kind: 'fan' });
  for (const r of f.rgbMeshes) m.rgb.push({ mesh: r, zone: 'fans' });
  m.anchors.conn = new THREE.Vector3(-sz / 2 + 0.006, -sz / 2 + 0.006, 0);
  for (let i = 0; i < 4; i++) m.anchors[`screw${i}`] = new THREE.Vector3(i < 2 ? -sz / 2 + 0.0075 : sz / 2 - 0.0075, i % 2 ? sz / 2 - 0.0075 : -sz / 2 + 0.0075, 0.0135);
  return m;
}

/** Dispatcher: the in-PC model for an item. */
export function buildPartModel(item: HardwareItem, slot?: string): PartModel {
  switch (item.category) {
    case 'case':
      return buildCase(item);
    case 'motherboard':
      return buildMotherboard(item);
    case 'cpu':
      return buildCpu(item);
    case 'memory':
      return buildRam(item);
    case 'gpu':
      return buildGpu(item);
    case 'cooler':
      return buildCooler(item);
    case 'psu':
      return buildPsu(item);
    case 'storage':
      return item.specs.formFactor === 'M.2 2280' && slot !== 'preview-drive' ? buildM2(item) : buildDrive(item);
    case 'fan':
      return buildCaseFan(item);
    case 'expansion':
      return buildExpansion(item);
    default:
      return buildDeskItem(item);
  }
}

/** Monitors and peripherals (desk props). Origin at the bottom centre. */
export function buildDeskItem(item: HardwareItem): PartModel {
  const m = emptyModel();
  const g = m.group;
  const body = mat(item.visual.color, 0.3, 0.5);
  if (item.category === 'monitor') {
    const s = item.specs;
    const diag = s.sizeInch * 0.0254;
    const aspect = s.width / s.height;
    const h = diag / Math.sqrt(1 + aspect * aspect);
    const w = h * aspect;
    box(0.2, 0.012, 0.16, body, 0, 0.006, 0, g);
    box(0.04, 0.2, 0.02, body, 0, 0.1, -0.03, g);
    const frame = box(w + 0.012, h + 0.012, 0.02, body, 0, 0.12 + h / 2, 0, g);
    frame.castShadow = true;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: '#000', roughness: 0.2, metalness: 0.1 }));
    screen.position.set(0, 0.12 + h / 2, 0.0102);
    screen.name = 'screen';
    g.add(screen);
    if (item.visual.style === 'curved') frame.scale.z = 1.6;
    return m;
  }
  if (item.category === 'peripheral') {
    const k = item.specs.kind;
    if (k === 'keyboard') {
      const w = item.visual.style === 'full' ? 0.44 : item.visual.style === 'tkl' ? 0.36 : 0.3;
      box(w, 0.025, 0.13, body, 0, 0.0125, 0, g);
      const keys = finsX(w - 0.02, 0.008, 0.11, Math.round(w / 0.019), mat(item.visual.accent ?? '#2a2a2a', 0.1, 0.6));
      keys.position.set(0, 0.029, 0);
      g.add(keys);
      if (item.visual.rgb) {
        const glow = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.02, 0.11), rgbMaterial());
        glow.rotation.x = -Math.PI / 2;
        glow.position.y = 0.0252;
        g.add(glow);
        m.rgb.push({ mesh: glow, zone: 'strip' });
      }
    } else if (k === 'mouse') {
      const mm = new THREE.Mesh(new THREE.SphereGeometry(0.032, 20, 12), body);
      mm.scale.set(0.95, 0.55, 1.9);
      mm.position.y = 0.012;
      mm.castShadow = true;
      g.add(mm);
    } else if (k === 'mousepad') box(0.9, 0.004, 0.4, mat(item.visual.color, 0, 0.95), 0, 0.002, 0, g);
    else if (k === 'headset') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.008, 8, 24, Math.PI), body);
      band.position.y = 0.1;
      g.add(band);
      for (const x of [-0.08, 0.08]) {
        const cup = cyl(0.045, 0.045, 0.03, body, 20, g);
        cup.rotation.z = Math.PI / 2;
        cup.position.set(x, 0.05, 0);
      }
    } else if (k === 'speakers') {
      for (const x of [-0.12, 0.12]) {
        const sp = cyl(0.05, 0.055, 0.12, body, 24, g);
        sp.position.set(x, 0.06, 0);
      }
    } else if (k === 'controller') {
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10), body);
      c.scale.set(1.4, 0.4, 0.8);
      c.position.y = 0.02;
      g.add(c);
    } else {
      const c = cyl(0.025, 0.03, 0.16, body, 16, g);
      c.position.y = 0.08;
    }
  }
  return m;
}
