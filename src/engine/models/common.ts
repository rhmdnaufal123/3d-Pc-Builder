import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RgbZone } from '../../core/build';
import { M, mat, rgbMaterial } from '../materials';

export interface PartModel {
  group: THREE.Group;
  rgb: { mesh: THREE.Mesh; zone: RgbZone }[];
  spinners: { obj: THREE.Object3D; speed: number; kind: 'fan' | 'gpu' | 'cooler' | 'pump' }[];
  /** Local-space anchor points (cable ports, screw holes, etc). */
  anchors: Record<string, THREE.Vector3>;
  leds: Record<string, THREE.MeshStandardMaterial>;
  heat?: THREE.MeshStandardMaterial[]; // materials tinted by the thermal camera
}

export function emptyModel(): PartModel {
  return { group: new THREE.Group(), rgb: [], spinners: [], anchors: {}, leds: {} };
}

export function box(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent?.add(m);
  return m;
}

export function cyl(rTop: number, rBot: number, h: number, material: THREE.Material, seg = 24, parent?: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), material);
  m.castShadow = true;
  m.receiveShadow = true;
  parent?.add(m);
  return m;
}

/** Rounded rectangle extruded along Z. */
export function roundedBox(w: number, h: number, d: number, r: number, material: THREE.Material, parent?: THREE.Object3D): THREE.Mesh {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(g, material);
  m.castShadow = true;
  m.receiveShadow = true;
  parent?.add(m);
  return m;
}

const bladeGeoCache = new Map<string, THREE.BufferGeometry>();

/** Fan blades as one merged geometry (blades in XY plane, axis Z). */
export function bladeGeometry(radius: number, count: number, hubR: number): THREE.BufferGeometry {
  const key = `${radius.toFixed(4)}-${count}-${hubR.toFixed(4)}`;
  const hit = bladeGeoCache.get(key);
  if (hit) return hit;
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const s = new THREE.Shape();
    const len = radius - hubR;
    s.moveTo(0, -len * 0.12);
    s.quadraticCurveTo(len * 0.55, -len * 0.32, len, -len * 0.2);
    s.quadraticCurveTo(len * 1.02, len * 0.1, len * 0.92, len * 0.24);
    s.quadraticCurveTo(len * 0.45, len * 0.2, 0, len * 0.12);
    const g = new THREE.ExtrudeGeometry(s, { depth: radius * 0.02, bevelEnabled: false, curveSegments: 5 });
    g.translate(hubR * 0.9, 0, 0);
    g.rotateX(0.35);
    g.rotateZ((i / count) * Math.PI * 2);
    parts.push(g);
  }
  const merged = mergeGeometries(parts)!;
  merged.userData.shared = true;
  bladeGeoCache.set(key, merged);
  return merged;
}

/**
 * Square case fan (size in metres), axis along +Z, centred on origin.
 * Returns the frame group and rotor for spinning.
 */
export function buildFan(size: number, opts: { color?: string; accent?: string; rgb?: boolean; thickness?: number; blades?: number } = {}): { group: THREE.Group; rotor: THREE.Object3D; rgbMeshes: THREE.Mesh[] } {
  const g = new THREE.Group();
  const t = opts.thickness ?? 0.025;
  const frameMat = M.plastic(opts.color ?? '#151515');
  // frame: four sides + corner pads
  const wall = size * 0.06;
  box(size, wall, t, frameMat, 0, size / 2 - wall / 2, 0, g);
  box(size, wall, t, frameMat, 0, -size / 2 + wall / 2, 0, g);
  box(wall, size, t, frameMat, size / 2 - wall / 2, 0, 0, g);
  box(wall, size, t, frameMat, -size / 2 + wall / 2, 0, 0, g);
  // shroud ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(size * 0.46, size * 0.025, 6, 40), frameMat);
  g.add(ring);
  const ring2 = ring.clone();
  ring2.position.z = -t / 2 + 0.002;
  ring.position.z = t / 2 - 0.002;
  g.add(ring2);
  // struts + motor hub
  const strut = M.plastic(opts.color ?? '#151515');
  for (let i = 0; i < 4; i++) {
    const s = box(size * 0.5, size * 0.025, 0.004, strut, 0, 0, -t / 2 + 0.003, g);
    s.rotation.z = Math.PI / 4 + (i * Math.PI) / 2;
    s.position.set(Math.cos(s.rotation.z) * size * 0.25, Math.sin(s.rotation.z) * size * 0.25, -t / 2 + 0.003);
  }
  const rotor = new THREE.Group();
  const hubR = size * 0.17;
  const hub = cyl(hubR, hubR, t * 0.8, M.plastic(opts.accent ?? '#202020'), 24, rotor);
  hub.rotation.x = Math.PI / 2;
  const bladeMat = opts.rgb
    ? new THREE.MeshStandardMaterial({ color: '#dddddd', transparent: true, opacity: 0.85, roughness: 0.3 })
    : M.plastic(opts.color === '#c9b8a6' ? '#6b3f2a' : opts.accent ?? '#1d1d1d');
  const blades = new THREE.Mesh(bladeGeometry(size * 0.44, opts.blades ?? 9, hubR), bladeMat);
  blades.castShadow = true;
  rotor.add(blades);
  g.add(rotor);
  const rgbMeshes: THREE.Mesh[] = [];
  if (opts.rgb) {
    const lightRing = new THREE.Mesh(new THREE.TorusGeometry(size * 0.44, size * 0.012, 6, 48), rgbMaterial());
    lightRing.position.z = t / 2;
    g.add(lightRing);
    const hubLight = new THREE.Mesh(new THREE.CircleGeometry(hubR * 0.9, 24), rgbMaterial());
    hubLight.position.z = t * 0.41;
    rotor.add(hubLight);
    rgbMeshes.push(lightRing, hubLight);
  }
  return { group: g, rotor, rgbMeshes };
}

/** Stack of thin fins merged into one mesh (fins in XY plane, stacked along Z). */
export function finStack(w: number, h: number, depth: number, count: number, material: THREE.Material, finT = 0.0004): THREE.Mesh {
  const geos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const g = new THREE.BoxGeometry(w, h, finT);
    g.translate(0, 0, -depth / 2 + (i / (count - 1)) * depth);
    geos.push(g);
  }
  const m = new THREE.Mesh(mergeGeometries(geos)!, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Horizontal heatsink fins (fins in YZ plane, stacked along X) – VRM and GPU. */
export function finsX(w: number, h: number, d: number, count: number, material: THREE.Material): THREE.Mesh {
  const geos: THREE.BufferGeometry[] = [];
  const t = Math.min(0.0012, (w / count) * 0.4);
  for (let i = 0; i < count; i++) {
    const g = new THREE.BoxGeometry(t, h, d);
    g.translate(-w / 2 + (i / Math.max(1, count - 1)) * w, 0, 0);
    geos.push(g);
  }
  const m = new THREE.Mesh(mergeGeometries(geos)!, material);
  m.castShadow = true;
  return m;
}

export function label(text: string, w: number, h: number, tex: THREE.Texture): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, transparent: true }));
  m.userData.label = text;
  return m;
}

export function screwHead(): THREE.Mesh {
  const g = new THREE.CylinderGeometry(0.0028, 0.0028, 0.0016, 12);
  return new THREE.Mesh(g, mat('#9aa0a6', 0.9, 0.3));
}

export function hexColor(c: string, mul: number): string {
  const col = new THREE.Color(c);
  col.multiplyScalar(mul);
  return '#' + col.getHexString();
}
