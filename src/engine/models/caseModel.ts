import * as THREE from 'three';
import type { CaseItem } from '../../types/hardware';
import { caseLayout } from '../layout';
import { M, glassMaterial, labelTexture, mat, meshAlpha, rgbMaterial, woodTexture } from '../materials';
import { box, cyl, emptyModel, type PartModel } from './common';

export interface CaseModel extends PartModel {
  panel: THREE.Group; // removable glass / side panel
  powerButton: THREE.Mesh;
  powerLed: THREE.MeshStandardMaterial;
}

function meshPanel(w: number, h: number, color: string): THREE.Mesh {
  const alpha = meshAlpha([w * 40, h * 40]).clone();
  alpha.repeat.set(w * 40, h * 40);
  alpha.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.45, alphaMap: alpha, alphaTest: 0.5, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.castShadow = true;
  return mesh;
}

export function buildCase(item: CaseItem): CaseModel {
  const base = emptyModel();
  const g = base.group;
  const L = caseLayout(item);
  const { W, H, D } = L;
  const t = 0.004;
  const col = item.visual.color;
  const shell = mat(col, 0.55, 0.45);
  const inner = mat(item.visual.accent ?? '#202124', 0.5, 0.55);
  const style = item.visual.style ?? 'mesh';

  if (!L.open) {
    // bottom, top, rear
    box(W, t, D, shell, 0, t / 2, 0, g);
    const topMesh = meshPanel(W - 0.02, D - 0.04, col);
    topMesh.rotation.x = -Math.PI / 2;
    topMesh.position.set(0, H - 0.001, 0);
    g.add(topMesh);
    box(W, t, 0.02, shell, 0, H - t / 2, D / 2 - 0.01, g);
    box(W, t, 0.02, shell, 0, H - t / 2, -D / 2 + 0.01, g);
    box(0.01, t, D, shell, W / 2 - 0.005, H - t / 2, 0, g);
    box(0.01, t, D, shell, -W / 2 + 0.005, H - t / 2, 0, g);
    // rear panel with I/O opening and PCIe slot covers
    const rear = new THREE.Group();
    rear.position.set(0, 0, -D / 2 + t / 2);
    g.add(rear);
    box(W, H * 0.25, t, shell, 0, H * 0.125, 0, rear);
    box(W, 0.03, t, shell, 0, H - 0.015, 0, rear);
    box(L.trayX + W / 2, H, t, shell, (-W / 2 + L.trayX) / 2, H / 2, 0, rear);
    const rearMesh = meshPanel(W / 2 - L.trayX - 0.06, H * 0.45, col);
    rearMesh.position.set((L.trayX + W / 2) / 2 + 0.03, H * 0.6, 0);
    rear.add(rearMesh);
    for (let i = 0; i < 7; i++) box(0.0012, 0.012, 0.0005, M.metal('#8c9096'), L.trayX + 0.02 + 0.002, L.mbOrigin.y - 0.15 - i * 0.0203, -0.003, rear);
    // front
    if (style === 'wood') {
      const wood = new THREE.MeshStandardMaterial({ map: woodTexture(item.visual.accent ?? '#6b4a2e'), roughness: 0.7 });
      for (let i = 0; i < 9; i++) box(0.016, H - 0.02, 0.012, wood, -W / 2 + 0.02 + i * ((W - 0.04) / 8), H / 2, D / 2 - 0.006, g);
      const fm = meshPanel(W - 0.01, H - 0.02, '#1a1a1a');
      fm.position.set(0, H / 2, D / 2 - 0.014);
      g.add(fm);
    } else if (L.dual || style === 'panoramic') {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(W, H), glassMaterial());
      glass.position.set(0, H / 2, D / 2);
      g.add(glass);
      box(W, 0.02, 0.01, shell, 0, 0.01, D / 2, g);
      box(0.012, H, 0.012, shell, W / 2 - 0.006, H / 2, D / 2 - 0.006, g);
    } else if (style === 'closed') {
      box(W, H, 0.012, shell, 0, H / 2, D / 2 - 0.006, g);
    } else {
      const fm = meshPanel(W - 0.008, H - 0.008, col);
      fm.position.set(0, H / 2, D / 2 - 0.002);
      g.add(fm);
      box(W, 0.012, 0.014, shell, 0, H - 0.006, D / 2 - 0.007, g);
      box(W, 0.02, 0.014, shell, 0, 0.01, D / 2 - 0.007, g);
    }
    // back side panel (solid)
    box(t, H, D, shell, -W / 2 + t / 2, H / 2, 0, g);
    // shroud
    if (L.shroudH > 0) {
      const sh = box(W / 2 - L.trayX - 0.004, L.shroudH, D - 0.07, inner, (L.trayX + W / 2) / 2 - 0.002, L.shroudH / 2 + t, -0.035, g);
      sh.userData.noPick = true;
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.022), new THREE.MeshStandardMaterial({ map: labelTexture(item.brand.toUpperCase(), '#00000000', '#d0d0d0', 512, 96, 'bold 60px sans-serif'), transparent: true }));
      logo.rotation.y = Math.PI / 2;
      logo.position.set(W / 2 - 0.0035, L.shroudH / 2 + 0.004, 0.02);
      g.add(logo);
    }
  } else {
    // open frame: posts and base
    const frame = mat('#151617', 0.7, 0.4);
    box(W, 0.02, D, frame, 0, 0.01, 0, g);
    for (const [x, z] of [
      [-W / 2 + 0.01, -D / 2 + 0.01],
      [-W / 2 + 0.01, D / 2 - 0.01],
    ])
      box(0.02, H, 0.02, frame, x, H / 2, z, g);
    box(0.02, 0.02, D, frame, -W / 2 + 0.01, H, 0, g);
    for (let i = 0; i < 4; i++) {
      const pad = cyl(0.015, 0.015, 0.012, M.rubber(), 16, g);
      pad.position.set(i < 2 ? -W / 2 + 0.03 : W / 2 - 0.03, -0.006, i % 2 ? D / 2 - 0.03 : -D / 2 + 0.03);
    }
  }
  // motherboard tray (with cable grommets)
  const tray = box(0.003, H - (L.open ? 0.04 : 0.01), D - (L.open ? 0.06 : 0.01), inner, L.trayX, H / 2, 0, g);
  tray.userData.noPick = true;
  const grom = M.rubber('#111');
  for (const [y, z] of [
    [L.mbOrigin.y + 0.012, -D / 2 + 0.06],
    [L.mbOrigin.y - 0.11, D / 2 - (L.sff ? 0.06 : 0.12)],
    [L.mbOrigin.y - 0.22, D / 2 - 0.12],
    [L.shroudH + 0.02, 0],
  ]) {
    if (y < 0.02 || z > D / 2 - 0.02) continue;
    box(0.004, 0.07, 0.018, grom, L.trayX + 0.001, y, z, g);
  }
  // feet
  if (!L.open)
    for (let i = 0; i < 4; i++) {
      const f = cyl(0.012, 0.014, 0.012, M.rubber(), 16, g);
      f.position.set(i < 2 ? -W / 2 + 0.03 : W / 2 - 0.03, -0.006, i % 2 ? D / 2 - 0.04 : -D / 2 + 0.04);
    }

  // removable panel (+X)
  const panel = new THREE.Group();
  panel.name = 'sidePanel';
  if (!L.open) {
    if (item.specs.glass) {
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(D - 0.01, H - 0.01), glassMaterial());
      gl.rotation.y = Math.PI / 2;
      gl.renderOrder = 2;
      panel.add(gl);
      // frame edges (tinted glass edge)
      box(0.002, 0.006, D - 0.01, mat('#0d0e10', 0.2, 0.3), 0, H / 2 - 0.008, 0, panel);
      box(0.002, 0.006, D - 0.01, mat('#0d0e10', 0.2, 0.3), 0, -H / 2 + 0.008, 0, panel);
    } else {
      const sp = box(t, H, D, shell, 0, 0, 0, panel);
      sp.castShadow = true;
      const vent = meshPanel(D * 0.6, H * 0.5, col);
      vent.rotation.y = Math.PI / 2;
      vent.position.set(0.0025, 0, 0);
      panel.add(vent);
    }
    panel.position.set(W / 2 + 0.002, H / 2, 0);
    g.add(panel);
  }
  // power button + front I/O
  const pbMat = mat('#2a2b2e', 0.6, 0.35);
  const powerButton = cyl(0.007, 0.007, 0.004, pbMat, 24, g);
  powerButton.position.copy(L.powerButton);
  powerButton.name = 'powerButton';
  const powerLed = new THREE.MeshStandardMaterial({ color: '#111', emissive: '#ffffff', emissiveIntensity: 0 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0075, 0.0008, 6, 24), powerLed);
  ring.rotation.x = Math.PI / 2;
  ring.position.copy(L.powerButton).add(new THREE.Vector3(0, 0.0021, 0));
  g.add(ring);
  for (let i = 0; i < 3; i++) box(0.012, 0.004, 0.005, mat(i === 2 ? '#1f50b5' : '#111', 0.2, 0.4), L.powerButton.x - 0.025 - i * 0.017, L.powerButton.y - 0.001, L.powerButton.z, g);
  // case ARGB strip
  if (item.visual.rgb && !L.open) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.004, H * 0.8, 0.004), rgbMaterial());
    strip.position.set(W / 2 - 0.01, H / 2, D / 2 - 0.012);
    g.add(strip);
    base.rgb.push({ mesh: strip, zone: 'case' });
  }
  base.anchors.io = L.io.clone();
  base.anchors.argb = new THREE.Vector3(L.trayX + 0.01, H * 0.5, D / 2 - 0.04);
  return { ...base, panel, powerButton, powerLed };
}
