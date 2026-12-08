import * as THREE from 'three';
import type { CpuItem, ExpansionItem, MemoryItem, MotherboardItem, StorageItem } from '../../types/hardware';
import { mbLayout } from '../layout';
import { M, labelTexture, ledMaterial, mat, pcbTexture, rgbMaterial } from '../materials';
import { box, cyl, emptyModel, finsX, hexColor, type PartModel } from './common';

/** Motherboard: PCB in the YZ plane, components on +X. Origin = rear-top corner. */
export function buildMotherboard(item: MotherboardItem): PartModel {
  const m = emptyModel();
  const g = m.group;
  const L = mbLayout(item);
  const { w, h } = L;
  const pcb = new THREE.Mesh(
    new THREE.BoxGeometry(0.0016, h, w),
    [
      new THREE.MeshStandardMaterial({ map: pcbTexture(item.visual.color, item.visual.accent ?? '#aaa', item.specs.chipset), roughness: 0.55, metalness: 0.1 }),
      mat(item.visual.color, 0.1, 0.6),
      mat(item.visual.color, 0.1, 0.6),
      mat(item.visual.color, 0.1, 0.6),
      mat(item.visual.color, 0.1, 0.6),
      mat(item.visual.color, 0.1, 0.6),
    ],
  );
  // rotate texture plane: BoxGeometry +X face is index 0
  pcb.position.set(-0.0008, -h / 2, w / 2);
  pcb.castShadow = pcb.receiveShadow = true;
  g.add(pcb);
  const acc = item.visual.accent ?? '#888';
  const heat = mat(hexColor(acc, 0.9), 0.85, 0.35);
  const heatDark = mat(hexColor(item.visual.color, 1.6), 0.7, 0.4);
  const s = L.socket;
  const sock = item.specs.socket;
  const big = sock === 'sTR5' || sock === 'LGA4677';
  const sockW = big ? 0.075 : sock.startsWith('LGA') ? 0.06 : 0.055;
  // socket frame & retention
  box(0.004, sockW, sockW, mat('#1b1b1d', 0.2, 0.6), 0.002, s.y, s.z, g);
  box(0.0045, sockW * 0.72, sockW * 0.72, mat('#2e2f33', 0.4, 0.5), 0.0025, s.y, s.z, g);
  if (sock.startsWith('LGA')) {
    box(0.0012, 0.004, sockW, M.metal('#a8adb3'), 0.0048, s.y + sockW / 2 - 0.002, s.z, g);
    const lever = box(0.0015, 0.0012, sockW * 0.9, M.metal('#c0c4c9'), 0.005, s.y - sockW / 2 - 0.002, s.z, g);
    lever.rotation.x = 0.02;
  } else {
    box(0.006, sockW * 1.05, 0.006, mat('#151515', 0.1, 0.6), 0.003, s.y, s.z - sockW * 0.58, g);
    box(0.006, sockW * 1.05, 0.006, mat('#151515', 0.1, 0.6), 0.003, s.y, s.z + sockW * 0.58, g);
  }
  // VRM heatsinks (top and rear of socket)
  const vrmTop = new THREE.Group();
  const vt = box(0.022, 0.02, sockW + 0.04, heat, 0.011, 0, 0, vrmTop);
  vt.castShadow = true;
  const ft = finsX(0.02, 0.018, sockW + 0.038, 9, heatDark);
  ft.position.set(0.012, 0.001, 0);
  vrmTop.add(ft);
  vrmTop.position.set(0, -0.022, s.z - 0.006);
  g.add(vrmTop);
  const vrmRear = box(0.024, sockW + 0.05, 0.02, heat, 0.012, s.y + 0.005, 0.03, g);
  vrmRear.castShadow = true;
  // chokes & caps near VRM
  for (let i = 0; i < 8; i++) box(0.006, 0.007, 0.007, mat('#3a3b3e', 0.5, 0.5), 0.003, -0.04 - i * 0.009, 0.046, g);
  // rear I/O cover
  const io = box(0.032, 0.17 * Math.min(1, h / 0.244), 0.03, heat, 0.016, -0.095 * Math.min(1, h / 0.244), 0.012, g);
  io.castShadow = true;
  if (item.visual.rgb) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.08, 0.002), rgbMaterial());
    strip.position.set(0.0322, -0.07, 0.012);
    g.add(strip);
    m.rgb.push({ mesh: strip, zone: 'motherboard' });
  }
  const brand = new THREE.Mesh(
    new THREE.PlaneGeometry(0.11, 0.024),
    new THREE.MeshStandardMaterial({ map: labelTexture(item.brand, '#00000000', '#e8e8e8', 512, 96), transparent: true }),
  );
  brand.rotation.set(0, Math.PI / 2, Math.PI / 2);
  brand.position.set(0.0325, -0.095 * Math.min(1, h / 0.244), 0.012);
  g.add(brand);
  // DIMM slots
  const slotMat = mat(hexColor(acc, 0.35), 0.1, 0.5);
  for (const r of L.ram) {
    box(0.006, 0.136, 0.0062, slotMat, 0.003, r.y, r.z, g);
    box(0.007, 0.006, 0.0066, mat('#dedede', 0.1, 0.5), 0.0035, r.y - 0.068, r.z, g);
  }
  // PCIe slots (reinforced)
  L.pcie.forEach((p, i) => {
    box(0.009, 0.0085, 0.089, i === 0 ? M.metal('#c7cbd0') : slotMat, 0.0045, p.y, p.z + 0.0445, g);
    box(0.0095, 0.003, 0.08, mat('#151515', 0.1, 0.6), 0.0048, p.y, p.z + 0.044, g);
  });
  // M.2 heatsink plates
  L.m2.forEach((p) => {
    const hs = box(0.004, 0.024, 0.08, heat, 0.0105, p.y, p.z, g);
    hs.visible = false; // shown only with a drive installed? (plates kept hidden to reveal drives)
    box(0.0022, 0.003, 0.003, M.metal(), 0.0011, p.y, p.z + 0.042, g); // standoff
  });
  // chipset heatsink
  const cs = box(0.012, 0.055, 0.06, heat, 0.006, L.chipset.y, L.chipset.z, g);
  cs.castShadow = true;
  const csLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(0.05, 0.045),
    new THREE.MeshStandardMaterial({ map: labelTexture(item.specs.chipset, hexColor(acc, 0.7), '#ffffff', 256, 128, 'bold 70px sans-serif'), roughness: 0.4 }),
  );
  csLabel.rotation.y = Math.PI / 2;
  csLabel.position.set(0.0121, L.chipset.y, L.chipset.z);
  g.add(csLabel);
  // capacitors scattered
  const capMat = mat('#222', 0.6, 0.35);
  for (let i = 0; i < 14; i++) {
    const c = cyl(0.003, 0.003, 0.008, capMat, 10, g);
    c.rotation.z = Math.PI / 2;
    c.position.set(0.004, -h * 0.45 - (i % 5) * 0.01, 0.04 + Math.floor(i / 5) * 0.012);
  }
  // connectors
  const P = L.ports;
  box(0.011, 0.052, 0.009, mat('#efefef', 0.05, 0.5), 0.0055, P.atx24.y, P.atx24.z, g);
  box(0.011, 0.008, 0.017, mat('#202020', 0.05, 0.5), 0.0055, P.eps1.y, P.eps1.z, g);
  box(0.011, 0.008, 0.017, mat('#202020', 0.05, 0.5), 0.0055, P.eps2.y, P.eps2.z, g);
  for (const k of ['cpufan', 'pump', 'sysfan', 'argb', 'audio'])
    box(0.006, 0.0035, 0.01, mat('#f2f2f2', 0.05, 0.5), 0.003, (P as Record<string, THREE.Vector3>)[k].y, (P as Record<string, THREE.Vector3>)[k].z, g);
  box(0.007, 0.006, 0.014, mat('#1f1f1f', 0.05, 0.5), 0.0035, P.fpanel.y, P.fpanel.z, g);
  box(0.009, 0.022, 0.008, mat('#1a3f8f', 0.05, 0.5), 0.0045, P.usb.y, P.usb.z, g);
  for (let i = 0; i < item.specs.sataPorts; i++) box(0.007, 0.006, 0.009, mat('#1f1f1f', 0.05, 0.5), 0.0035, P.sata.y + i * 0.008, P.sata.z, g);
  // debug LEDs
  ['CPU', 'DRAM', 'VGA', 'BOOT'].forEach((n, i) => {
    const colr = n === 'CPU' ? '#ff2020' : n === 'DRAM' ? '#ffb000' : n === 'VGA' ? '#ffffff' : '#20ff40';
    const lm = ledMaterial(colr);
    const led = box(0.0015, 0.0025, 0.0035, lm, 0.001, L.leds.y - i * 0.0055, L.leds.z, g);
    led.castShadow = false;
    m.leds[n] = lm;
  });
  // standoffs (screw anchors)
  L.standoffs.forEach((p, i) => (m.anchors[`screw${i}`] = new THREE.Vector3(0.0018, p.y, p.z)));
  for (const [k, v] of Object.entries(P)) m.anchors[k] = v.clone();
  m.heat = [heat];
  return m;
}

export function buildCpu(item: CpuItem): PartModel {
  const m = emptyModel();
  const g = m.group;
  const s = item.specs.socket;
  const big = s === 'sTR5' || s === 'LGA4677';
  const [a, b] = big ? [0.072, 0.058] : s.startsWith('LGA') ? (s === 'LGA1851' || s === 'LGA1700' ? [0.045, 0.0375] : [0.0375, 0.0375]) : [0.04, 0.04];
  const sub = box(0.0012, a, b, mat('#1a4d2a', 0.2, 0.5), 0.0006, 0, 0, g);
  sub.castShadow = true;
  const ihsMat = M.metal(item.visual.color);
  if (s === 'AM5') {
    // AM5 octopus IHS
    box(0.0035, a * 0.86, b * 0.6, ihsMat, 0.002, 0, 0, g);
    box(0.0035, a * 0.6, b * 0.86, ihsMat, 0.002, 0, 0, g);
  } else box(0.0035, a * 0.82, b * 0.82, ihsMat, 0.002, 0, 0, g);
  const lbl = new THREE.Mesh(
    new THREE.PlaneGeometry(b * 0.55, a * 0.3),
    new THREE.MeshStandardMaterial({ map: labelTexture(item.name, '#00000000', '#30343a', 512, 128, 'bold 52px sans-serif'), transparent: true }),
  );
  lbl.rotation.set(0, Math.PI / 2, 0);
  lbl.position.set(0.0038, 0, 0);
  g.add(lbl);
  m.heat = [ihsMat];
  return m;
}

/** RAM stick: length along Y, height along +X, thickness along Z. */
export function buildRam(item: MemoryItem): PartModel {
  const m = emptyModel();
  const g = m.group;
  const H = item.specs.heightMm / 1000;
  const pcb = mat(item.visual.style === 'bare' ? item.visual.color : '#1d4a2a', 0.1, 0.6);
  box(0.031, 0.133, 0.0012, pcb, 0.0155, 0, 0, g);
  box(0.001, 0.13, 0.0013, M.gold(), 0.0006, 0, 0, g);
  if (item.visual.style === 'bare') {
    for (let i = 0; i < 8; i++) box(0.008, 0.011, 0.0012, mat('#111', 0.2, 0.5), 0.016, -0.055 + i * 0.0155, 0.0012, g);
    return m;
  }
  const spreader = mat(item.visual.color, 0.7, 0.35);
  const accent = mat(item.visual.accent ?? '#555', 0.8, 0.3);
  const hs = Math.max(0.031, H - (item.visual.rgb ? 0.008 : 0));
  box(hs, 0.133, 0.0016, spreader, hs / 2, 0, 0.0016, g);
  box(hs, 0.133, 0.0016, spreader, hs / 2, 0, -0.0016, g);
  box(0.004, 0.131, 0.0054, accent, hs - 0.002, 0, 0, g);
  if (item.visual.style === 'trident') {
    const fin = box(0.004, 0.06, 0.0056, accent, hs - 0.005, 0.03, 0, g);
    fin.rotation.z = 0.1;
  }
  if (item.visual.rgb) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.128, 0.005), rgbMaterial('#eeeeee'));
    bar.position.set(hs + 0.004, 0, 0);
    g.add(bar);
    m.rgb.push({ mesh: bar, zone: 'memory' });
  }
  const lbl = new THREE.Mesh(
    new THREE.PlaneGeometry(0.1, 0.012),
    new THREE.MeshStandardMaterial({ map: labelTexture(item.brand.toUpperCase(), '#00000000', '#dcdcdc', 512, 64, 'bold 44px sans-serif'), transparent: true }),
  );
  lbl.rotation.set(0, 0, Math.PI / 2);
  lbl.position.set(hs * 0.55, 0, 0.0025);
  g.add(lbl);
  return m;
}

/** M.2 drive lying on the board: length along Z, width along Y, thickness X. */
export function buildM2(item: StorageItem): PartModel {
  const m = emptyModel();
  const g = m.group;
  box(0.0009, 0.022, 0.08, mat('#123c22', 0.2, 0.5), 0.00045, 0, 0, g);
  if (item.visual.style === 'm2-heatsink') {
    const hs = mat(item.visual.color, 0.8, 0.35);
    box(0.008, 0.023, 0.07, hs, 0.005, 0, -0.004, g);
    const f = finsX(0.006, 0.021, 0.066, 6, hs);
    f.position.set(0.012, 0, -0.004);
    g.add(f);
  } else {
    const sticker = new THREE.Mesh(
      new THREE.PlaneGeometry(0.07, 0.02),
      new THREE.MeshStandardMaterial({ map: labelTexture(item.brand + ' ' + item.name.split(' ')[0], item.visual.color, item.visual.accent ?? '#fff', 512, 128, 'bold 50px sans-serif'), roughness: 0.6 }),
    );
    sticker.rotation.set(0, Math.PI / 2, 0);
    sticker.position.set(0.0016, 0, -0.004);
    g.add(sticker);
    for (let i = 0; i < 2; i++) box(0.0012, 0.012, 0.012, mat('#111', 0.3, 0.4), 0.0012, 0, -0.02 + i * 0.022, g);
  }
  box(0.001, 0.02, 0.003, M.gold(), 0.0005, 0, -0.0405, g);
  return m;
}

/** Expansion card in PCIe slot 2 (same orientation as the GPU). */
export function buildExpansion(item: ExpansionItem): PartModel {
  const m = emptyModel();
  const g = m.group;
  const len = item.specs.kind === 'capture' ? 0.17 : 0.13;
  box(0.07, 0.0016, len, mat('#123c22', 0.2, 0.5), 0.035, 0, 0.012 + len / 2, g);
  box(0.12, 0.012, 0.0012, M.metal('#9aa0a6'), 0.04, 0.004, 0.003, g); // bracket
  if (item.specs.kind === 'capture' || item.specs.kind === 'sound') {
    const shroud = box(0.06, 0.01, len - 0.01, mat(item.visual.color, 0.5, 0.4), 0.034, 0.006, 0.012 + len / 2, g);
    shroud.castShadow = true;
    if (item.visual.rgb) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.004, len - 0.03), rgbMaterial());
      s.position.set(0.065, 0.006, 0.012 + len / 2);
      g.add(s);
      m.rgb.push({ mesh: s, zone: 'motherboard' });
    }
  }
  if (item.specs.kind === 'wifi')
    for (let i = 0; i < 2; i++) {
      const a = cyl(0.003, 0.003, 0.03, mat('#111', 0.1, 0.6), 8, g);
      a.position.set(0.02 + i * 0.03, 0, -0.02);
      a.rotation.x = Math.PI / 2;
    }
  box(0.004, 0.0018, 0.05, M.gold(), 0.002, 0, 0.042, g);
  m.anchors.screw0 = new THREE.Vector3(0.1, 0.006, 0.003);
  return m;
}
