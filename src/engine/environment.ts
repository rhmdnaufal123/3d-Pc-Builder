import * as THREE from 'three';
import { M, boxArtTexture, concreteTexture, labelTexture, mat, matTexture, rgbMaterial, tileTexture, woodTexture } from './materials';
import { box, cyl } from './models/common';
import { catalog } from '../data/catalog';

export type ThemeId = 'gaming' | 'repair' | 'luxury' | 'minimal' | 'cyberpunk';
export type StudioId = 'dark' | 'white' | 'rgb' | 'showroom';

export interface ThemeDef {
  id: ThemeId;
  name: string;
  wall: string;
  floor: 'wood' | 'concrete' | 'tile';
  floorColor: string;
  desk: string;
  deskWood: boolean;
  ambient: number;
  accent: string;
  lampColor: string;
  unlockLevel: number;
}

export const THEMES: ThemeDef[] = [
  { id: 'gaming', name: 'Modern Gaming Workshop', wall: '#1c2029', floor: 'wood', floorColor: '#3b2a1e', desk: '#202227', deskWood: false, ambient: 0.35, accent: '#6c5cff', lampColor: '#ffe2b8', unlockLevel: 1 },
  { id: 'repair', name: 'Professional PC Repair Lab', wall: '#cfd6dc', floor: 'tile', floorColor: '#9aa3ab', desk: '#7d8790', deskWood: false, ambient: 0.75, accent: '#2fa8ff', lampColor: '#f4f7ff', unlockLevel: 2 },
  { id: 'minimal', name: 'Minimalist Workspace', wall: '#e9e4dc', floor: 'wood', floorColor: '#b08a62', desk: '#c9a27a', deskWood: true, ambient: 0.8, accent: '#ffb46b', lampColor: '#fff1dc', unlockLevel: 3 },
  { id: 'cyberpunk', name: 'Cyberpunk Workshop', wall: '#120d1f', floor: 'concrete', floorColor: '#22202b', desk: '#15131c', deskWood: false, ambient: 0.18, accent: '#ff2bd6', lampColor: '#7af8ff', unlockLevel: 5 },
  { id: 'luxury', name: 'Luxury PC Building Studio', wall: '#2a2420', floor: 'wood', floorColor: '#2a1a12', desk: '#3a2a20', deskWood: true, ambient: 0.4, accent: '#e6b85c', lampColor: '#ffd9a0', unlockLevel: 8 },
];

export const STUDIOS: { id: StudioId; name: string }[] = [
  { id: 'dark', name: 'Dark Studio' },
  { id: 'white', name: 'White Studio' },
  { id: 'rgb', name: 'RGB Studio' },
  { id: 'showroom', name: 'Luxury Showroom' },
];

export const DESK_TOP = 0.76;

export interface EnvBuild {
  group: THREE.Group;
  lights: THREE.Light[];
  accentLights: THREE.PointLight[];
  rgbStrips: THREE.Mesh[];
  pcAnchor: THREE.Vector3; // where the PC case origin sits
  monitorAnchor: THREE.Vector3 | null;
  deskAnchors: Record<string, THREE.Vector3>;
  background: THREE.Color;
  shadowLight: THREE.DirectionalLight;
}

function floorMat(t: ThemeDef): THREE.Material {
  if (t.floor === 'wood') {
    const tex = woodTexture(t.floorColor).clone();
    tex.repeat.set(4, 8);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.05 });
  }
  if (t.floor === 'tile') return new THREE.MeshStandardMaterial({ map: tileTexture(t.floorColor, '#7a838b'), roughness: 0.35 });
  return new THREE.MeshStandardMaterial({ map: concreteTexture(t.floorColor), roughness: 0.8 });
}

function keyLight(intensity: number, color = '#ffffff', shadowRes = 2048): THREE.DirectionalLight {
  const d = new THREE.DirectionalLight(color, intensity);
  d.position.set(1.6, 3.2, 2.2);
  d.castShadow = true;
  d.shadow.mapSize.set(shadowRes, shadowRes);
  d.shadow.camera.left = -1.6;
  d.shadow.camera.right = 1.6;
  d.shadow.camera.top = 1.6;
  d.shadow.camera.bottom = -1.6;
  d.shadow.camera.near = 0.5;
  d.shadow.camera.far = 8;
  d.shadow.bias = -0.0004;
  d.shadow.normalBias = 0.01;
  d.target.position.set(0, DESK_TOP, 0);
  return d;
}

export function buildWorkshop(t: ThemeDef, accent: string, lampIntensity: number): EnvBuild {
  const g = new THREE.Group();
  const lights: THREE.Light[] = [];
  const accentLights: THREE.PointLight[] = [];
  const rgbStrips: THREE.Mesh[] = [];
  // room
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), floorMat(t));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  const wallMat = new THREE.MeshStandardMaterial({ color: t.wall, roughness: 0.92 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.2), wallMat);
  back.position.set(0, 1.6, -1.3);
  back.receiveShadow = true;
  g.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.2), wallMat);
  left.rotation.y = Math.PI / 2;
  left.position.set(-2.6, 1.6, 0);
  g.add(left);
  const right = left.clone();
  right.rotation.y = -Math.PI / 2;
  right.position.x = 2.6;
  g.add(right);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ color: t.wall, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 3.2;
  g.add(ceil);

  // workbench
  const deskMat = t.deskWood ? new THREE.MeshStandardMaterial({ map: woodTexture(t.desk), roughness: 0.5 }) : mat(t.desk, 0.5, 0.45);
  const top = box(2.0, 0.04, 0.9, deskMat, 0, DESK_TOP - 0.02, -0.15, g);
  top.receiveShadow = true;
  const legMat = M.darkMetal('#1d1f23');
  for (const [x, z] of [
    [-0.95, -0.55],
    [0.95, -0.55],
    [-0.95, 0.25],
    [0.95, 0.25],
  ])
    box(0.05, DESK_TOP - 0.04, 0.05, legMat, x, (DESK_TOP - 0.04) / 2, z, g);
  box(1.9, 0.04, 0.04, legMat, 0, 0.2, -0.55, g);
  // anti-static mat
  const am = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), new THREE.MeshStandardMaterial({ map: matTexture(), roughness: 0.9 }));
  am.rotation.x = -Math.PI / 2;
  am.position.set(0.05, DESK_TOP + 0.001, -0.08);
  am.receiveShadow = true;
  g.add(am);
  // pegboard / tool organizer on the wall
  const peg = box(1.2, 0.6, 0.02, mat(t.id === 'repair' ? '#e8ecef' : '#2a2d33', 0.2, 0.7), 0.2, 1.45, -1.28, g);
  peg.receiveShadow = true;
  const toolMat = M.metal('#b8bdc4');
  for (let i = 0; i < 6; i++) {
    // screwdrivers
    const handle = cyl(0.012, 0.012, 0.09, mat(['#d9480f', '#1971c2', '#2b8a3e', '#f08c00', '#c2255c', '#5f3dc4'][i], 0.1, 0.5), 10, g);
    handle.position.set(-0.25 + i * 0.06, 1.55, -1.25);
    const shaft = cyl(0.003, 0.003, 0.1, toolMat, 8, g);
    shaft.position.set(-0.25 + i * 0.06, 1.46, -1.25);
  }
  // pliers
  for (let i = 0; i < 2; i++) {
    const p = box(0.012, 0.16, 0.008, mat('#c92a2a', 0.1, 0.6), 0.25 + i * 0.03, 1.38, -1.25, g);
    p.rotation.z = (i ? -1 : 1) * 0.08;
  }
  box(0.1, 0.04, 0.03, toolMat, 0.27, 1.48, -1.25, g);
  // wire spools
  for (let i = 0; i < 3; i++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 10, 24), mat(['#e03131', '#1c7ed6', '#f8f9fa'][i], 0.2, 0.6));
    coil.position.set(0.45 + i * 0.12, 1.55, -1.24);
    g.add(coil);
  }
  // shelves with boxed hardware
  const shelfMat = mat(t.deskWood ? '#7a5a3a' : '#3a3d44', 0.3, 0.6);
  const boxed = catalog.all().filter((i) => ['gpu', 'cpu', 'motherboard', 'psu', 'cooler', 'case'].includes(i.category));
  for (let s = 0; s < 3; s++) {
    const y = 1.0 + s * 0.42;
    box(1.0, 0.025, 0.32, shelfMat, -1.9, y, -1.12, g);
    for (let k = 0; k < 4; k++) {
      const it = boxed[(s * 4 + k * 7) % boxed.length];
      const bw = 0.16 + (k % 2) * 0.06;
      const bh = 0.14 + ((k + s) % 3) * 0.05;
      const art = boxArtTexture(it.brand, it.name, it.visual.accent ?? it.visual.color);
      const sideM = mat(it.visual.color, 0.1, 0.6);
      const bx = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.22), [sideM, sideM, sideM, sideM, new THREE.MeshStandardMaterial({ map: art, roughness: 0.6 }), sideM]);
      bx.position.set(-2.3 + k * 0.25, y + bh / 2 + 0.013, -1.1);
      bx.castShadow = true;
      g.add(bx);
    }
    // LED strip under shelf
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.006, 0.01), rgbMaterial());
    strip.position.set(-1.9, y - 0.016, -0.98);
    g.add(strip);
    rgbStrips.push(strip);
  }
  // desk lamp
  const lampBase = cyl(0.07, 0.08, 0.02, M.darkMetal('#202226'), 24, g);
  lampBase.position.set(0.85, DESK_TOP + 0.01, -0.45);
  const arm1 = box(0.015, 0.4, 0.015, M.darkMetal('#202226'), 0.85, DESK_TOP + 0.2, -0.45, g);
  arm1.rotation.x = 0.25;
  const arm2 = box(0.015, 0.35, 0.015, M.darkMetal('#202226'), 0.85, DESK_TOP + 0.42, -0.28, g);
  arm2.rotation.x = 1.25;
  const head = cyl(0.03, 0.06, 0.08, M.darkMetal('#202226'), 24, g);
  head.position.set(0.85, DESK_TOP + 0.52, -0.1);
  head.rotation.x = 0.6;
  const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.055, 24), new THREE.MeshStandardMaterial({ color: '#fff', emissive: t.lampColor, emissiveIntensity: 2 * lampIntensity }));
  bulb.position.set(0.85, DESK_TOP + 0.49, -0.07);
  bulb.rotation.x = Math.PI / 2 + 0.6;
  g.add(bulb);
  const spot = new THREE.SpotLight(t.lampColor, 9 * lampIntensity, 3, 0.75, 0.6, 1.5);
  spot.position.set(0.85, DESK_TOP + 0.5, -0.08);
  spot.target.position.set(0.1, DESK_TOP, 0.05);
  spot.castShadow = false;
  g.add(spot, spot.target);
  lights.push(spot);
  // thermal paste syringe & screw tray on the desk
  const syr = cyl(0.007, 0.007, 0.09, mat('#e9ecef', 0.1, 0.4), 12, g);
  syr.rotation.z = Math.PI / 2;
  syr.position.set(0.42, DESK_TOP + 0.008, 0.18);
  const tray = box(0.12, 0.015, 0.08, M.metal('#9aa0a6'), 0.58, DESK_TOP + 0.0075, 0.2, g);
  tray.receiveShadow = true;
  for (let i = 0; i < 10; i++) {
    const sc = cyl(0.003, 0.003, 0.002, M.metal(), 8, g);
    sc.position.set(0.53 + (i % 5) * 0.022, DESK_TOP + 0.016, 0.18 + Math.floor(i / 5) * 0.03);
  }
  // ambient / RGB accent lights
  const hemi = new THREE.HemisphereLight('#ffffff', t.wall, t.ambient);
  g.add(hemi);
  lights.push(hemi);
  const key = keyLight(1.4 + t.ambient, '#ffffff');
  g.add(key, key.target);
  lights.push(key);
  const rim = new THREE.PointLight(accent || t.accent, 2.2, 4, 1.6);
  rim.position.set(-1.2, 1.4, -0.9);
  g.add(rim);
  accentLights.push(rim);
  const under = new THREE.PointLight(accent || t.accent, 1.2, 2.5, 2);
  under.position.set(0, 0.4, 0.4);
  g.add(under);
  accentLights.push(under);
  // wall neon (cyberpunk / gaming)
  if (t.id === 'cyberpunk' || t.id === 'gaming') {
    const neon = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.015, 0.015), rgbMaterial());
    neon.position.set(0.2, 2.4, -1.28);
    g.add(neon);
    rgbStrips.push(neon);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.22),
      new THREE.MeshStandardMaterial({ map: labelTexture('PC BUILDER', '#00000000', '#ffffff', 1024, 256, 'bold 150px sans-serif'), transparent: true, emissive: accent || t.accent, emissiveIntensity: 1.6, emissiveMap: labelTexture('PC BUILDER', '#000000', '#ffffff', 1024, 256, 'bold 150px sans-serif') }),
    );
    sign.position.set(-1.6, 2.15, -1.28);
    g.add(sign);
  }
  if (t.id === 'luxury') {
    // marble-ish plinth and warm wall sconces
    for (const x of [-1.2, 1.4]) {
      const sconce = new THREE.PointLight('#ffcf8a', 1.5, 2.5, 2);
      sconce.position.set(x, 2.0, -1.2);
      g.add(sconce);
      lights.push(sconce);
      const sh = cyl(0.05, 0.08, 0.15, mat('#c9a45c', 1, 0.3), 16, g);
      sh.position.set(x, 2.0, -1.25);
    }
  }
  return {
    group: g,
    lights,
    accentLights,
    rgbStrips,
    pcAnchor: new THREE.Vector3(0.05, DESK_TOP, -0.12),
    monitorAnchor: new THREE.Vector3(-0.62, DESK_TOP, -0.38),
    deskAnchors: { keyboard: new THREE.Vector3(-0.55, DESK_TOP, 0.12), mouse: new THREE.Vector3(-0.22, DESK_TOP, 0.14), mousepad: new THREE.Vector3(-0.45, DESK_TOP, 0.12), headset: new THREE.Vector3(-0.98, DESK_TOP, -0.3), speakers: new THREE.Vector3(-0.62, DESK_TOP, -0.42), microphone: new THREE.Vector3(-0.15, DESK_TOP, -0.4), webcam: new THREE.Vector3(-0.62, DESK_TOP + 0.48, -0.38), controller: new THREE.Vector3(0.6, DESK_TOP, 0.05) },
    background: new THREE.Color(t.wall),
    shadowLight: key,
  };
}

export function buildStudio(id: StudioId, accent: string): EnvBuild {
  const g = new THREE.Group();
  const lights: THREE.Light[] = [];
  const accentLights: THREE.PointLight[] = [];
  const rgbStrips: THREE.Mesh[] = [];
  const dark = id !== 'white';
  const bg = new THREE.Color(id === 'white' ? '#e9ebee' : id === 'showroom' ? '#1a1410' : id === 'rgb' ? '#05040a' : '#08090b');
  // cyclorama: floor curving into wall
  const floorMat = new THREE.MeshPhysicalMaterial({ color: id === 'white' ? '#f2f3f5' : id === 'showroom' ? '#2a1d15' : '#0d0e11', roughness: id === 'showroom' ? 0.25 : 0.4, metalness: 0, clearcoat: id === 'white' ? 0 : 0.6, clearcoatRoughness: 0.2 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  const curve = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 12, 32, 1, true, Math.PI, Math.PI / 2), floorMat);
  curve.rotation.z = Math.PI / 2;
  curve.position.set(0, 2, -3);
  g.add(curve);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), floorMat);
  wall.position.set(0, 5, -5);
  g.add(wall);
  // pedestal
  const pedMat = id === 'showroom' ? mat('#1b1b1b', 0.3, 0.25) : mat(dark ? '#16171a' : '#ffffff', 0.1, 0.4);
  const ped = cyl(0.42, 0.45, 0.5, pedMat, 48, g);
  ped.position.y = 0.25;
  ped.receiveShadow = true;
  if (id === 'showroom') {
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.006, 8, 64), mat('#e6b85c', 1, 0.25));
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.5;
    g.add(trim);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.455, 0.006, 8, 64), rgbMaterial());
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.02;
  g.add(ring);
  rgbStrips.push(ring);
  // softboxes
  const key = keyLight(id === 'white' ? 2.2 : 1.6, '#ffffff', 2048);
  key.target.position.set(0, 0.7, 0);
  g.add(key, key.target);
  lights.push(key);
  const hemi = new THREE.HemisphereLight('#ffffff', bg, id === 'white' ? 1.1 : 0.25);
  g.add(hemi);
  lights.push(hemi);
  for (const [x, c] of [
    [-1.6, id === 'rgb' ? '#ff2bd6' : '#ffffff'],
    [1.6, id === 'rgb' ? '#00d0ff' : id === 'showroom' ? '#ffcf8a' : '#ffffff'],
  ] as [number, string][]) {
    const sb = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.2), new THREE.MeshStandardMaterial({ color: '#fff', emissive: c, emissiveIntensity: id === 'white' ? 1 : 1.6, side: THREE.DoubleSide }));
    sb.position.set(x, 1.4, 0.6);
    sb.lookAt(0, 0.8, 0);
    g.add(sb);
    const l = new THREE.PointLight(c, id === 'white' ? 2 : 3.5, 5, 1.5);
    l.position.set(x * 0.9, 1.4, 0.5);
    g.add(l);
    if (id === 'rgb') accentLights.push(l);
    else lights.push(l);
  }
  const rim = new THREE.PointLight(accent, dark ? 3 : 1, 4, 1.5);
  rim.position.set(0, 1.6, -1.2);
  g.add(rim);
  accentLights.push(rim);
  return { group: g, lights, accentLights, rgbStrips, pcAnchor: new THREE.Vector3(0, 0.5, 0), monitorAnchor: null, deskAnchors: {}, background: bg, shadowLight: key };
}

/** Benchmark lab: clean test room with an open test bench and instruments. */
export function buildLab(accent: string): EnvBuild {
  const t: ThemeDef = { ...THEMES[1], wall: '#dfe5ea', floorColor: '#b9c1c8', ambient: 0.9 };
  const env = buildWorkshop(t, accent, 0.6);
  // instrument rack with blinking panels
  const rack = box(0.5, 1.6, 0.5, mat('#2b2f36', 0.6, 0.4), 1.9, 0.8, -1.0, env.group);
  rack.castShadow = true;
  for (let i = 0; i < 6; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.12), new THREE.MeshStandardMaterial({ color: '#000', emissive: i % 2 ? '#20c997' : '#339af0', emissiveIntensity: 0.6 }));
    p.position.set(1.9, 0.3 + i * 0.22, -0.749);
    env.group.add(p);
  }
  // power meter on the desk
  const meter = box(0.12, 0.06, 0.08, mat('#f1f3f5', 0.1, 0.5), 0.7, DESK_TOP + 0.03, 0.15, env.group);
  meter.castShadow = true;
  const lcd = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.03), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#94d82d', emissiveIntensity: 0.9 }));
  lcd.position.set(0.7, DESK_TOP + 0.035, 0.191);
  env.group.add(lcd);
  return env;
}
