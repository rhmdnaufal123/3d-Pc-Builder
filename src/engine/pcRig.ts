import * as THREE from 'three';
import type { Build, RgbZone } from '../core/build';
import { installedSlots, itemInSlot, resolve, screwsRequired } from '../core/build';
import { requiredCables, type CableSpec } from '../core/cables';
import { catalog } from '../data/catalog';
import { slotPoses, type CaseLayout, type SlotPose } from './layout';
import { buildPartModel, buildRadiator } from './models/partModels';
import type { CaseModel } from './models/caseModel';
import type { PartModel } from './models/common';
import { screwHead } from './models/common';
import { mat } from './materials';

interface Placed {
  itemId: string;
  model: PartModel;
  pose: SlotPose;
}

const CABLE_RADIUS: Record<string, number> = {
  atx24: 0.0075,
  eps: 0.0045,
  pcie8: 0.0045,
  hpwr: 0.004,
  'sata-power': 0.003,
  'sata-data': 0.0022,
  fan: 0.0016,
  'cpu-fan': 0.0016,
  pump: 0.0016,
  argb: 0.0016,
  'front-panel': 0.0022,
  usb: 0.003,
  audio: 0.0022,
};

/**
 * Builds and keeps the 3D PC in sync with the Build data. All parts live in
 * `root` (case-local coordinates).
 */
export class PcRig {
  readonly root = new THREE.Group();
  private parts = new Map<string, Placed>();
  private radiator: { itemId: string; model: PartModel; mount: string } | null = null;
  private tubes = new THREE.Group();
  private cables = new THREE.Group();
  private screws = new THREE.Group();
  private paste = new THREE.Group();
  layout: CaseLayout | null = null;
  poses: Record<string, SlotPose> = {};
  panelOpenAmount = 1; // 0 closed .. 1 open (animated)
  panelTarget = 1;
  hidePanelWhenOpen = false;
  private lastCableKey = '';
  private build: Build | null = null;

  constructor() {
    this.root.name = 'pc';
    this.root.add(this.tubes, this.cables, this.screws, this.paste);
  }

  get caseModel(): CaseModel | null {
    return (this.parts.get('case')?.model as CaseModel) ?? null;
  }

  /** All rgb meshes with zone. */
  rgbMeshes(): { mesh: THREE.Mesh; zone: RgbZone; slot: string }[] {
    const out: { mesh: THREE.Mesh; zone: RgbZone; slot: string }[] = [];
    for (const [slot, p] of this.parts) for (const r of p.model.rgb) out.push({ ...r, slot });
    if (this.radiator) for (const r of this.radiator.model.rgb) out.push({ ...r, slot: 'cooler' });
    return out;
  }

  spinners() {
    const out: { obj: THREE.Object3D; speed: number; kind: string; slot: string }[] = [];
    for (const [slot, p] of this.parts) for (const s of p.model.spinners) out.push({ ...s, slot });
    if (this.radiator) for (const s of this.radiator.model.spinners) out.push({ ...s, slot: 'cooler' });
    return out;
  }

  leds(): Record<string, THREE.MeshStandardMaterial> {
    return this.parts.get('motherboard')?.model.leds ?? {};
  }

  heatMaterials(slot: string): THREE.MeshStandardMaterial[] {
    return this.parts.get(slot)?.model.heat ?? [];
  }

  partObject(slot: string): THREE.Object3D | null {
    if (slot === 'radiator') return this.radiator?.model.group ?? null;
    return this.parts.get(slot)?.model.group ?? null;
  }

  sync(b: Build) {
    this.build = b;
    const { poses, cl } = slotPoses(b);
    this.poses = poses;
    this.layout = cl;
    const want = new Set(installedSlots(b));
    // remove stale
    for (const [slot, p] of this.parts) {
      if (!want.has(slot) || itemInSlot(b, slot) !== p.itemId || (slot === 'case' && !cl)) {
        this.root.remove(p.model.group);
        dispose(p.model.group);
        this.parts.delete(slot);
      }
    }
    // case first (others depend on its layout)
    for (const slot of want) {
      const itemId = itemInSlot(b, slot)!;
      const pose = poses[slot];
      if (!pose) continue;
      let placed = this.parts.get(slot);
      if (!placed) {
        const item = catalog.get(itemId);
        if (!item) continue;
        const model = buildPartModel(item, slot);
        model.group.userData.pick = { kind: 'part', slot };
        model.group.traverse((o) => {
          if ((o as THREE.Mesh).isMesh && !o.userData.noPick) o.userData.pick = { kind: 'part', slot };
        });
        placed = { itemId, model, pose };
        this.parts.set(slot, placed);
        this.root.add(model.group);
      }
      placed.pose = pose;
      placed.model.group.position.copy(pose.pos);
      placed.model.group.rotation.copy(pose.rot);
    }
    // fan direction: exhaust fans flip so airflow arrow points outward
    for (const [slot, p] of this.parts)
      if (slot.startsWith('fan-')) {
        const st = b.fans[slot];
        const axis = this.layout?.fans[slot]?.axis;
        const pos = slot.split('-')[1];
        const outward = (pos === 'front' || pos === 'top') === (st?.direction === 'exhaust');
        // fan model blows along -Z of its local frame; flip by 180° to reverse
        p.model.group.rotation.y = outward ? Math.PI : 0;
        if (axis === 'y') p.model.group.rotation.x = -Math.PI / 2;
      }
    // case panel reference
    const cm = this.caseModel;
    if (cm) this.panelTarget = b.panelOn ? 0 : 1;
    this.syncRadiator(b);
    this.syncPaste(b);
    this.syncScrews(b);
    this.syncCables(b, true);
  }

  private syncRadiator(b: Build) {
    const p = resolve(b);
    const want = p.cooler?.specs.radiatorMm && b.radiatorMount && this.layout ? { itemId: p.cooler.id, mount: b.radiatorMount } : null;
    if (this.radiator && (!want || want.itemId !== this.radiator.itemId || want.mount !== this.radiator.mount)) {
      this.root.remove(this.radiator.model.group);
      dispose(this.radiator.model.group);
      this.radiator = null;
    }
    if (want && !this.radiator) {
      const model = buildRadiator(p.cooler!);
      const L = this.layout!;
      const mp = L.radiator[want.mount];
      const g = model.group;
      g.position.copy(mp.pos);
      if (mp.axis === 'y') {
        g.rotation.x = -Math.PI / 2;
        g.position.z = (L.D / 2 - 0.07) - ((p.cooler!.specs.radiatorMm ?? 240) / 1000 + 0.035) / 2;
        if (want.mount === 'bottom') g.rotation.x = Math.PI / 2;
      } else {
        const len = (p.cooler!.specs.radiatorMm ?? 240) / 1000 + 0.035;
        g.position.y = L.H - 0.045 - len / 2;
      }
      g.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.userData.pick = { kind: 'part', slot: 'cooler' }) : null));
      this.root.add(g);
      this.radiator = { itemId: want.itemId, model, mount: want.mount };
    }
    // tubes
    clear(this.tubes);
    if (this.radiator && this.parts.get('cooler')) {
      const pump = this.parts.get('cooler')!.model;
      const rad = this.radiator.model;
      this.root.updateMatrixWorld(true);
      const custom = p.cooler?.specs.type === 'custom';
      const tubeMat = custom
        ? new THREE.MeshPhysicalMaterial({ color: '#8fd8ff', transparent: true, opacity: 0.55, roughness: 0.05, emissive: '#0a4a7a', emissiveIntensity: 0.4 })
        : mat('#121212', 0.1, 0.7);
      for (const k of ['tubeA', 'tubeB']) {
        const a = this.toRoot(pump.group, pump.anchors[k]);
        const c = this.toRoot(rad.group, rad.anchors[k]);
        const mid = a.clone().lerp(c, 0.5).add(new THREE.Vector3(0.05, -0.04, 0));
        const curve = new THREE.CatmullRomCurve3([a, a.clone().add(new THREE.Vector3(0.04, 0, 0)), mid, c.clone().add(new THREE.Vector3(0.02, -0.03, 0)), c]);
        const t = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, custom ? 0.006 : 0.0055, 10, false), tubeMat);
        t.castShadow = true;
        this.tubes.add(t);
      }
    }
  }

  private syncPaste(b: Build) {
    clear(this.paste);
    const cpu = this.parts.get('cpu');
    if (!cpu || b.paste === 'none' || this.parts.get('cooler')) return;
    const m = mat('#a8adb3', 0.2, 0.35);
    const g = new THREE.Group();
    g.position.copy(cpu.pose.pos).add(new THREE.Vector3(0.004, 0, 0));
    const add = (geo: THREE.BufferGeometry, rx = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.rotation.z = Math.PI / 2;
      mesh.rotation.x = rx;
      g.add(mesh);
      return mesh;
    };
    if (b.paste === 'pea') add(new THREE.SphereGeometry(0.004, 12, 8)).scale.set(1, 0.5, 1);
    else if (b.paste === 'x') {
      for (const r of [Math.PI / 4, -Math.PI / 4]) {
        const mm = new THREE.Mesh(new THREE.CapsuleGeometry(0.0015, 0.03, 4, 8), m);
        mm.rotation.x = r;
        g.add(mm);
      }
    } else if (b.paste === 'spread') add(new THREE.CylinderGeometry(0.016, 0.016, 0.0008, 24));
    else add(new THREE.SphereGeometry(0.011, 16, 10)).scale.set(1, 0.45, 1);
    this.paste.add(g);
  }

  private syncScrews(b: Build) {
    clear(this.screws);
    for (const [slot, p] of this.parts) {
      const need = screwsRequired(b, slot);
      if (!need) continue;
      const done = b.screws[slot] ?? 0;
      const anchors = Object.entries(p.model.anchors).filter(([k]) => k.startsWith('screw')).slice(0, need);
      anchors.forEach(([, v], i) => {
        const s = screwHead();
        const driven = i < done;
        const pos = this.toRoot(p.model.group, v);
        s.position.copy(pos);
        // orient screw along the mounting normal (approx: case X for board, others local)
        const n = slot === 'motherboard' || slot === 'cooler' || slot === 'cpu' ? new THREE.Vector3(1, 0, 0) : slot === 'psu' ? new THREE.Vector3(0, 0, -1) : slot.startsWith('fan-') ? new THREE.Vector3(0, 0, 1).applyEuler(p.model.group.rotation) : slot === 'gpu' || slot === 'expansion' ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(1, 0, 0);
        s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.clone().normalize());
        if (!driven) {
          s.position.add(n.clone().multiplyScalar(0.006));
          s.material = new THREE.MeshStandardMaterial({ color: '#ffd43b', emissive: '#ffb000', emissiveIntensity: 0.8, metalness: 0.6, roughness: 0.3 });
          s.scale.setScalar(1.4);
          s.userData.pick = { kind: 'screw', slot, index: i };
          s.userData.pulse = true;
        }
        this.screws.add(s);
      });
    }
  }

  private toRoot(obj: THREE.Object3D, local: THREE.Vector3): THREE.Vector3 {
    obj.updateMatrix();
    return local.clone().applyMatrix4(obj.matrix);
  }

  /** Case-local position of a cable anchor. */
  anchor(id: string): THREE.Vector3 | null {
    const [a, k] = id.split(':');
    const get = (slot: string, key: string) => {
      const p = this.parts.get(slot);
      if (!p || !p.model.anchors[key]) return null;
      return this.toRoot(p.model.group, p.model.anchors[key]);
    };
    switch (a) {
      case 'mb':
        return get('motherboard', k);
      case 'psu':
        return get('psu', 'main');
      case 'gpu':
        return get('gpu', 'power');
      case 'cooler':
        return get('cooler', k);
      case 'case':
        return get('case', k === 'io' ? 'io' : 'argb');
      case 'fans': {
        const first = [...this.parts.keys()].find((s) => s.startsWith('fan-'));
        return first ? get(first, 'conn') : null;
      }
      default:
        if (a.startsWith('bay-') || a.startsWith('fan-')) return get(a, 'conn');
    }
    return null;
  }

  syncCables(b: Build, force = false) {
    const key = JSON.stringify(b.cables) + installedSlots(b).join(',');
    if (!force && key === this.lastCableKey) return;
    this.lastCableKey = key;
    clear(this.cables);
    if (!this.layout) return;
    for (const c of requiredCables(b)) {
      const st = b.cables[c.id];
      if (!st?.connected) continue;
      const mesh = this.cableMesh(c, st.routed, st.tied, st.slack);
      if (mesh) this.cables.add(mesh);
    }
  }

  private cableMesh(c: CableSpec, routed: boolean, tied: boolean, slack: number): THREE.Object3D | null {
    const a = this.anchor(c.from);
    const z = this.anchor(c.to);
    if (!a || !z || !this.layout) return null;
    const L = this.layout;
    const behind = L.trayX - 0.014;
    const pts: THREE.Vector3[] = [a];
    const sag = (tied ? 0.4 : 1) * (0.02 + slack * 0.07);
    if (routed) {
      const a1 = new THREE.Vector3(behind, Math.max(0.02, a.y), a.z);
      const z1 = new THREE.Vector3(behind, z.y, THREE.MathUtils.clamp(z.z + (z.z > 0 ? 0.02 : -0.02), -L.D / 2 + 0.02, L.D / 2 - 0.03));
      pts.push(a.clone().lerp(a1, 0.5).add(new THREE.Vector3(0, -sag * 0.3, 0)), a1, a1.clone().lerp(z1, 0.5).add(new THREE.Vector3(0, -sag * 0.5, 0)), z1, new THREE.Vector3(L.trayX + 0.012, z1.y, z1.z), z.clone().add(new THREE.Vector3(0.015, 0, 0)));
    } else {
      const mid = a.clone().lerp(z, 0.5).add(new THREE.Vector3(0.035 + slack * 0.04, -sag, 0));
      pts.push(a.clone().lerp(mid, 0.5).add(new THREE.Vector3(0.01, -sag * 0.4, 0)), mid, z.clone().lerp(mid, 0.4).add(new THREE.Vector3(0.01, 0, 0)));
    }
    pts.push(z);
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const r = CABLE_RADIUS[c.kind] ?? 0.003;
    const colr = c.kind === 'atx24' || c.kind === 'eps' || c.kind === 'pcie8' || c.kind === 'hpwr' ? '#1a1a1a' : c.color;
    const g = new THREE.Group();
    const geo = c.kind === 'atx24' || c.kind === 'pcie8' || c.kind === 'eps' ? new THREE.TubeGeometry(curve, 64, r, 6, false) : new THREE.TubeGeometry(curve, 48, r, 6, false);
    const tube = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: colr, roughness: 0.75, metalness: 0.05 }));
    tube.castShadow = true;
    tube.userData.pick = { kind: 'cable', id: c.id };
    g.add(tube);
    if (tied) {
      for (const t of [0.3, 0.55, 0.8]) {
        const p = curve.getPointAt(t);
        const tan = curve.getTangentAt(t);
        const tie = new THREE.Mesh(new THREE.TorusGeometry(r + 0.0012, 0.0008, 4, 12), mat('#f1f3f5', 0.1, 0.6));
        tie.position.copy(p);
        tie.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
        g.add(tie);
      }
    }
    // connector plugs
    for (const p of [a, z]) {
      const plug = new THREE.Mesh(new THREE.BoxGeometry(r * 2.6, r * 2.6, r * 2.6), mat('#0e0e0e', 0.1, 0.6));
      plug.position.copy(p);
      g.add(plug);
    }
    return g;
  }

  /** Per-frame animations (panel slide). */
  update(dt: number) {
    const cm = this.caseModel;
    if (cm && this.layout) {
      this.panelOpenAmount += (this.panelTarget - this.panelOpenAmount) * Math.min(1, dt * 5);
      const L = this.layout;
      const t = this.panelOpenAmount;
      const closed = new THREE.Vector3(L.W / 2 + 0.002, L.H / 2, 0);
      const lift = new THREE.Vector3(L.W / 2 + 0.12, L.H / 2 + 0.05, 0);
      const open = new THREE.Vector3(L.W / 2 + 0.36, 0.006, 0.12);
      const p = cm.panel;
      if (t < 0.5) p.position.lerpVectors(closed, lift, t * 2);
      else p.position.lerpVectors(lift, open, (t - 0.5) * 2);
      p.rotation.z = t < 0.5 ? 0 : -((t - 0.5) * 2) * (Math.PI / 2);
      p.visible = !(this.hidePanelWhenOpen && t > 0.5);
    }
  }

  /** Pickable objects for raycasting. */
  pickables(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    this.root.traverse((o) => {
      if (o.userData.pick && (o as THREE.Mesh).isMesh) out.push(o);
    });
    const cm = this.caseModel;
    if (cm) {
      cm.powerButton.userData.pick = { kind: 'power' };
      cm.panel.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.userData.pick = { kind: 'panel' }) : null));
    }
    return out;
  }

  screwObjects(): THREE.Object3D[] {
    return this.screws.children;
  }

  get current() {
    return this.build;
  }
}

export function clear(g: THREE.Group) {
  for (const c of [...g.children]) {
    g.remove(c);
    dispose(c);
  }
}

export function dispose(o: THREE.Object3D) {
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (m.isMesh) {
      if (m.geometry && !m.geometry.userData?.shared) m.geometry.dispose();
      // shared cached materials are not disposed; per-instance (rgb/screw) ones are tiny
    }
  });
}
