import * as THREE from 'three';
import type { RgbSettings, RgbZone } from '../core/build';
import type { AirflowInfo } from '../core/thermal';
import type { CaseLayout } from './layout';

// ---------------------------------------------------------------------------
// RGB controller: computes a colour per mesh per frame from the RGB settings.
// ---------------------------------------------------------------------------

const tmp = new THREE.Color();
const tmp2 = new THREE.Color();

export function rgbColor(s: RgbSettings, zone: RgbZone, pos: THREE.Vector3, t: number, beat: number, out: THREE.Color): number {
  const z = s.zones[zone];
  if (!z?.enabled || s.mode === 'off') {
    out.set('#000000');
    return 0;
  }
  const base = z.color ?? s.color;
  const sp = s.speed;
  const phase = (pos.y * 2.2 + pos.z * 1.5) * s.direction;
  let intensity = s.brightness;
  switch (s.mode) {
    case 'static':
      out.set(base);
      break;
    case 'rainbow':
      out.setHSL((((t * 0.12 * sp + phase * 0.25) % 1) + 1) % 1, 1, 0.5);
      break;
    case 'breathing':
      out.set(base);
      intensity *= 0.12 + 0.88 * (0.5 + 0.5 * Math.sin(t * 2.2 * sp));
      break;
    case 'wave': {
      const w = 0.5 + 0.5 * Math.sin(t * 3 * sp - phase * 6);
      out.set(base).lerp(tmp.set(s.color2), w);
      break;
    }
    case 'gradient':
      out.set(base).lerp(tmp.set(s.color2), THREE.MathUtils.clamp(pos.y * 2.1, 0, 1));
      break;
    case 'cycle':
      out.setHSL((((t * 0.08 * sp) % 1) + 1) % 1, 1, 0.5);
      break;
    case 'music': {
      out.set(base).lerp(tmp2.set(s.color2), beat);
      intensity *= 0.15 + 0.85 * beat;
      break;
    }
  }
  return intensity;
}

// ---------------------------------------------------------------------------
// Airflow visualisation: particles flow from intake fans to exhaust fans.
// ---------------------------------------------------------------------------

export class AirflowParticles {
  readonly points: THREE.Points;
  private n = 500;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: THREE.Vector3[] = [];
  private life: Float32Array;
  private intakes: { p: THREE.Vector3; n: THREE.Vector3; w: number }[] = [];
  private exhausts: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
  private strength = 1;
  enabled = false;

  constructor(count = 500) {
    this.n = count;
    this.pos = new Float32Array(this.n * 3);
    this.col = new Float32Array(this.n * 3);
    this.life = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) this.vel.push(new THREE.Vector3());
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.PointsMaterial({ size: 0.008, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    this.points = new THREE.Points(geo, m);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  configure(info: AirflowInfo, L: CaseLayout, pct: number) {
    this.intakes = [];
    this.exhausts = [];
    const inward = (slot: string): THREE.Vector3 => {
      const pos = slot.split('-')[1];
      return pos === 'front' ? new THREE.Vector3(0, 0, -1) : pos === 'top' ? new THREE.Vector3(0, -1, 0) : pos === 'rear' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    };
    for (const s of info.streams) {
      const f = L.fans[s.slot];
      if (!f || !s.spinning) continue;
      const n = inward(s.slot);
      if (s.direction === 'intake') this.intakes.push({ p: f.pos.clone(), n, w: s.cfm });
      else this.exhausts.push({ p: f.pos.clone(), n: n.clone().negate() });
    }
    if (info.radiator && info.radiator.cfm > 0) {
      const r = L.radiator[info.radiator.mount];
      const p = r.axis === 'y' ? new THREE.Vector3(r.pos.x, r.pos.y, 0) : new THREE.Vector3(r.pos.x, L.H * 0.55, r.pos.z);
      const n = info.radiator.mount === 'top' ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 0, -1);
      if (info.radiator.direction === 'intake') this.intakes.push({ p, n, w: info.radiator.cfm });
      else this.exhausts.push({ p, n: n.clone().negate() });
    }
    // passive leaks (rear slot covers / vents) when there are no exhausts
    if (!this.exhausts.length) this.exhausts.push({ p: new THREE.Vector3(L.mainX, L.H * 0.6, -L.D / 2), n: new THREE.Vector3(0, 0, -1) });
    this.strength = 0.3 + pct * 0.9;
    for (let i = 0; i < this.n; i++) this.life[i] = -Math.random() * 2;
  }

  update(dt: number, caseTemp: number) {
    if (!this.enabled || !this.intakes.length) {
      this.points.visible = false;
      return;
    }
    this.points.visible = true;
    const hot = THREE.MathUtils.clamp((caseTemp - 28) / 20, 0, 1);
    for (let i = 0; i < this.n; i++) {
      const i3 = i * 3;
      this.life[i] += dt;
      if (this.life[i] < 0) {
        this.pos[i3 + 1] = -10;
        continue;
      }
      const v = this.vel[i];
      if (this.life[i] > 3.2 || this.pos[i3 + 1] < -1) {
        // respawn at an intake
        const src = this.intakes[i % this.intakes.length];
        this.pos[i3] = src.p.x + (Math.random() - 0.5) * 0.1;
        this.pos[i3 + 1] = src.p.y + (Math.random() - 0.5) * 0.1;
        this.pos[i3 + 2] = src.p.z + (Math.random() - 0.5) * 0.1;
        v.copy(src.n).multiplyScalar(0.35 * this.strength);
        this.life[i] = 0;
      }
      // steer to nearest exhaust
      let best = this.exhausts[0];
      let bd = 1e9;
      for (const e of this.exhausts) {
        const d = (e.p.x - this.pos[i3]) ** 2 + (e.p.y - this.pos[i3 + 1]) ** 2 + (e.p.z - this.pos[i3 + 2]) ** 2;
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      const steer = new THREE.Vector3(best.p.x - this.pos[i3], best.p.y - this.pos[i3 + 1], best.p.z - this.pos[i3 + 2]);
      const dist = steer.length();
      steer.normalize().multiplyScalar(0.6 * this.strength * dt * (this.life[i] > 0.4 ? 1.6 : 0.3));
      v.add(steer);
      v.y += 0.04 * dt * (0.5 + hot); // warm air rises
      v.multiplyScalar(1 - 0.6 * dt);
      if (dist < 0.05) v.add(best.n.clone().multiplyScalar(0.4 * dt * 10));
      this.pos[i3] += v.x * dt;
      this.pos[i3 + 1] += v.y * dt;
      this.pos[i3 + 2] += v.z * dt;
      const k = Math.min(1, this.life[i] / 2.2) * (0.4 + hot * 0.6);
      this.col[i3] = 0.2 + 0.8 * k;
      this.col[i3 + 1] = 0.6 - 0.4 * k;
      this.col[i3 + 2] = 1 - 0.85 * k;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}

export function heatColor(temp: number, out = new THREE.Color()): THREE.Color {
  const k = THREE.MathUtils.clamp((temp - 30) / 65, 0, 1);
  return out.setHSL(0.66 - 0.66 * k, 1, 0.5);
}
