import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type CameraMode = 'orbit' | 'free' | 'firstperson' | 'cinematic';
export type CameraPreset = 'default' | 'front' | 'side' | 'top' | 'interior' | 'closeup' | 'rear';

interface Tween {
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  t: number;
  dur: number;
}

/** Camera system: orbit (default), free fly, first-person walk, cinematic and animated presets. */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  mode: CameraMode = 'orbit';
  private tween: Tween | null = null;
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = 0;
  private look = { active: false, x: 0, y: 0, id: -1 };
  private cineT = 0;
  focus = new THREE.Vector3(0, 1, 0); // centre of the PC (world)
  focusSize = 0.5;
  bounds = { min: new THREE.Vector3(-2.4, 0.2, -1.1), max: new THREE.Vector3(2.4, 2.9, 3) };
  private dom: HTMLElement;

  constructor(dom: HTMLElement, aspect: number) {
    this.dom = dom;
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.01, 60);
    this.camera.position.set(1.0, 1.35, 1.1);
    this.controls = new OrbitControls(this.camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.12;
    this.controls.maxDistance = 4.5;
    this.controls.maxPolarAngle = Math.PI * 0.52;
    this.controls.screenSpacePanning = true;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.target.set(0, 1, 0);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    dom.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
  }

  dispose() {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKeyUp);
    this.dom.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.controls.dispose();
  }

  private onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
    this.keys.add(e.key.toLowerCase());
  };
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());

  private onDown = (e: PointerEvent) => {
    if (this.mode !== 'free' && this.mode !== 'firstperson') return;
    this.look = { active: true, x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  private onMove = (e: PointerEvent) => {
    if (!this.look.active || e.pointerId !== this.look.id) return;
    const dx = e.clientX - this.look.x;
    const dy = e.clientY - this.look.y;
    this.look.x = e.clientX;
    this.look.y = e.clientY;
    this.yaw -= dx * 0.004;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.004, -1.4, 1.4);
  };
  private onUp = (e: PointerEvent) => {
    if (e.pointerId === this.look.id) this.look.active = false;
  };

  setMode(m: CameraMode) {
    this.mode = m;
    this.tween = null;
    this.controls.enabled = m === 'orbit';
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    this.yaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    if (m === 'firstperson') {
      this.camera.position.set(this.focus.x + 0.2, 1.62, this.focus.z + 1.3);
      this.camera.lookAt(this.focus);
      this.camera.getWorldDirection(dir);
      this.yaw = Math.atan2(-dir.x, -dir.z);
      this.pitch = Math.asin(dir.y);
    }
    if (m === 'orbit') this.controls.target.copy(this.focus);
  }

  /** Animate to a named viewpoint around the PC. */
  preset(p: CameraPreset, dur = 0.9) {
    if (this.mode !== 'orbit') this.setMode('orbit');
    const f = this.focus;
    const s = this.focusSize;
    const d = s * 2.2 + 0.25;
    let pos: THREE.Vector3;
    let target = f.clone();
    switch (p) {
      case 'front':
        pos = new THREE.Vector3(f.x + 0.05, f.y + 0.05, f.z + d);
        break;
      case 'side':
        pos = new THREE.Vector3(f.x + d, f.y + 0.03, f.z);
        break;
      case 'rear':
        pos = new THREE.Vector3(f.x - 0.1, f.y + 0.1, f.z - d);
        break;
      case 'top':
        pos = new THREE.Vector3(f.x + 0.02, f.y + d * 1.1, f.z + 0.02);
        break;
      case 'interior':
        pos = new THREE.Vector3(f.x + s * 0.9, f.y + s * 0.15, f.z + s * 0.15);
        target = new THREE.Vector3(f.x - s * 0.2, f.y + s * 0.1, f.z - s * 0.05);
        break;
      case 'closeup':
        pos = new THREE.Vector3(f.x + s * 0.55, f.y + s * 0.4, f.z - s * 0.2);
        target = new THREE.Vector3(f.x - s * 0.15, f.y + s * 0.35, f.z - s * 0.3);
        break;
      default:
        pos = new THREE.Vector3(f.x + d * 0.75, f.y + d * 0.45, f.z + d * 0.8);
    }
    this.animateTo(pos, target, dur);
  }

  /** Focus on an object (double-tap / inspect). */
  focusOn(obj: THREE.Object3D, dur = 0.7) {
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    const size = Math.max(0.05, box.getSize(new THREE.Vector3()).length());
    if (this.mode !== 'orbit') this.setMode('orbit');
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    if (dir.x < 0.2) dir.x = 0.6;
    dir.normalize();
    this.animateTo(c.clone().add(dir.multiplyScalar(size * 1.6 + 0.08)), c, dur);
  }

  animateTo(pos: THREE.Vector3, target: THREE.Vector3, dur = 0.8) {
    this.tween = { fromPos: this.camera.position.clone(), toPos: pos, fromTarget: this.controls.target.clone(), toTarget: target, t: 0, dur };
  }

  update(dt: number) {
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const k = tw.t < 0.5 ? 4 * tw.t ** 3 : 1 - (-2 * tw.t + 2) ** 3 / 2;
      this.camera.position.lerpVectors(tw.fromPos, tw.toPos, k);
      this.controls.target.lerpVectors(tw.fromTarget, tw.toTarget, k);
      if (tw.t >= 1) this.tween = null;
    }
    const speed = (this.keys.has('shift') ? 2.2 : 0.9) * dt;
    if (this.mode === 'orbit') {
      // WASD pans the orbit target on desktop
      const move = new THREE.Vector3();
      const fwd = new THREE.Vector3();
      this.camera.getWorldDirection(fwd);
      fwd.y = 0;
      fwd.normalize();
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
      if (this.keys.has('w')) move.add(fwd);
      if (this.keys.has('s')) move.sub(fwd);
      if (this.keys.has('d')) move.add(right);
      if (this.keys.has('a')) move.sub(right);
      if (this.keys.has('e')) move.y += 1;
      if (this.keys.has('q')) move.y -= 1;
      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(speed * 0.6);
        this.camera.position.add(move);
        this.controls.target.add(move);
      }
      this.controls.update();
    } else if (this.mode === 'free' || this.mode === 'firstperson') {
      const dir = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
      const flat = new THREE.Vector3(dir.x, 0, dir.z).normalize();
      const fwd = this.mode === 'free' ? dir : flat;
      const right = new THREE.Vector3().crossVectors(flat, new THREE.Vector3(0, 1, 0));
      const mv = new THREE.Vector3();
      if (this.keys.has('w') || this.keys.has('arrowup')) mv.add(fwd);
      if (this.keys.has('s') || this.keys.has('arrowdown')) mv.sub(fwd);
      if (this.keys.has('d') || this.keys.has('arrowright')) mv.add(right);
      if (this.keys.has('a') || this.keys.has('arrowleft')) mv.sub(right);
      if (this.mode === 'free') {
        if (this.keys.has('e')) mv.y += 1;
        if (this.keys.has('q')) mv.y -= 1;
      }
      if (mv.lengthSq()) this.camera.position.add(mv.normalize().multiplyScalar(speed));
      if (this.mode === 'firstperson') this.camera.position.y = 1.62;
      this.camera.position.clamp(this.bounds.min, this.bounds.max);
      this.camera.lookAt(this.camera.position.clone().add(dir));
    } else if (this.mode === 'cinematic') {
      this.cineT += dt;
      const t = this.cineT * 0.18;
      const r = this.focusSize * 2.4 + 0.3;
      const f = this.focus;
      this.camera.position.set(f.x + Math.cos(t) * r, f.y + 0.15 + Math.sin(t * 0.7) * 0.18, f.z + Math.sin(t) * r);
      const look = f.clone().add(new THREE.Vector3(Math.sin(t * 0.5) * 0.04, 0, 0));
      this.camera.lookAt(look);
      this.controls.target.copy(look);
    }
  }

  /** Pinch/dolly for free modes from the UI (touch). */
  dolly(amount: number) {
    if (this.mode === 'orbit') {
      const off = this.camera.position.clone().sub(this.controls.target);
      off.multiplyScalar(1 - amount);
      if (off.length() > this.controls.minDistance && off.length() < this.controls.maxDistance) this.camera.position.copy(this.controls.target).add(off);
    } else {
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      this.camera.position.add(dir.multiplyScalar(amount));
    }
  }
}
