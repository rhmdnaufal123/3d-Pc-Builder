import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import type { Build, RgbSettings } from '../core/build';
import { catalog } from '../data/catalog';
import type { HardwareItem } from '../types/hardware';
import { CameraRig } from './camera';
import { buildLab, buildStudio, buildWorkshop, THEMES, type EnvBuild, type StudioId, type ThemeId } from './environment';
import { AirflowParticles, heatColor, rgbColor } from './effects';
import { PcRig, dispose } from './pcRig';
import { ScreenPainter, type ScreenState } from './screen';
import { buildDeskItem, buildPartModel } from './models/partModels';
import { GRAPHICS, type GraphicsPreset } from '../platform/device';
import { analyzeAirflow } from '../core/thermal';
import { slotPoses } from './layout';

export type SceneKind = 'workshop' | 'lab' | 'studio';

export interface LiveState {
  powered: boolean;
  caseFanPct: number;
  cpuFanPct: number;
  gpuFanPct: number;
  pump: boolean;
  fansConnected: Record<string, boolean>;
  cpuFanConnected: boolean;
  argb: { fans: boolean; cooler: boolean; case: boolean };
  ledStage: string | null; // CPU / DRAM / VGA / BOOT lit
  cpuTemp: number;
  gpuTemp: number;
  caseTemp: number;
  beat: number; // 0..1 for music-reactive RGB
}

export type PickInfo =
  | { kind: 'part'; slot: string }
  | { kind: 'screw'; slot: string; index: number }
  | { kind: 'port'; anchor: string }
  | { kind: 'cable'; id: string }
  | { kind: 'panel' }
  | { kind: 'power' }
  | { kind: 'marker'; slot: string };

export type GestureEvent = { type: 'tap' | 'doubletap' | 'longpress'; pick: PickInfo | null; x: number; y: number };

export interface DragCandidate {
  slot: string;
  ok: boolean;
  reason?: string;
}

const GHOST_OK = new THREE.MeshStandardMaterial({ color: '#40ff9a', transparent: true, opacity: 0.45, emissive: '#20c070', emissiveIntensity: 0.6, depthWrite: false });
const GHOST_BAD = new THREE.MeshStandardMaterial({ color: '#ff4d4d', transparent: true, opacity: 0.4, emissive: '#c02020', emissiveIntensity: 0.6, depthWrite: false });
const GHOST_FREE = new THREE.MeshStandardMaterial({ color: '#9ecbff', transparent: true, opacity: 0.55, depthWrite: false });

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam: CameraRig;
  readonly rig = new PcRig();
  readonly screen = new ScreenPainter();
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloom: UnrealBloomPass;
  private ao: GTAOPass;
  private bokeh: BokehPass;
  private smaa: SMAAPass;
  private fxaa: ShaderPass;
  private output: OutputPass;
  private env: EnvBuild | null = null;
  private envKey = '';
  private pcAnchor = new THREE.Group();
  private desk = new THREE.Group();
  private markers = new THREE.Group();
  private ports = new THREE.Group();
  private arrow: THREE.Mesh;
  readonly airflow = new AirflowParticles(600);
  private raf = 0;
  private last = performance.now();
  private acc = 0;
  private fpsCap = 60;
  private preset: GraphicsPreset = 'high';
  private dynScale = 1;
  private frameTimes: number[] = [];
  measuredFps = 0;
  private time = 0;
  private live: LiveState | null = null;
  private rgb: RgbSettings | null = null;
  private thermalCam = false;
  private screenState: ScreenState = { mode: 'off' };
  private monitorScreen: THREE.Mesh | null = null;
  private listeners = new Set<(e: GestureEvent) => void>();
  private disposed = false;
  private sceneKind: SceneKind = 'workshop';
  private accent = '#6c5cff';
  private canvas: HTMLCanvasElement;
  private drag: { ghost: THREE.Group; cands: (DragCandidate & { center: THREE.Vector3; obj: THREE.Mesh })[]; snapped: DragCandidate | null; itemId: string; assist: boolean } | null = null;
  assist: 'manual' | 'assisted' | 'auto' = 'assisted';
  /** Optional per-frame beat source (music-reactive RGB). */
  beatSource: ((dt: number) => number) | null = null;
  /** Called each rendered frame with the camera (used for the spatial audio listener). */
  onFrame: ((cam: THREE.PerspectiveCamera) => void) | null = null;
  private insertAnims: { obj: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number }[] = [];
  private knownSlots = new Set<string>();
  private pmrem: THREE.PMREMGenerator;
  private envTex: THREE.Texture;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false, alpha: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 600;
    this.cam = new CameraRig(canvas, w / h);
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.cam.camera);
    this.ao = new GTAOPass(this.scene, this.cam.camera, w, h);
    this.ao.blendIntensity = 0.75;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.5, 0.82);
    this.bokeh = new BokehPass(this.scene, this.cam.camera, { focus: 1.2, aperture: 0.0025, maxblur: 0.008 });
    this.output = new OutputPass();
    this.smaa = new SMAAPass();
    this.fxaa = new ShaderPass(FXAAShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.ao);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.bokeh);
    this.composer.addPass(this.output);
    this.composer.addPass(this.smaa);
    this.composer.addPass(this.fxaa);
    this.scene.add(this.pcAnchor, this.desk, this.markers, this.ports);
    this.pcAnchor.add(this.rig.root);
    this.rig.root.add(this.airflow.points);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.045, 16), new THREE.MeshStandardMaterial({ color: '#40ff9a', emissive: '#20c070', emissiveIntensity: 1 }));
    this.arrow.rotation.x = Math.PI;
    this.arrow.visible = false;
    this.scene.add(this.arrow);
    this.setScene('workshop', 'gaming');
    this.setGraphics('high');
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('contextmenu', this.onContext);
    canvas.addEventListener('webglcontextlost', this.onLost, false);
    this.resize();
    this.loop();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.cam.dispose();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerCancel);
    this.canvas.removeEventListener('contextmenu', this.onContext);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.composer.dispose();
    this.renderer.dispose();
  }

  private onLost = (e: Event) => {
    e.preventDefault();
    console.warn('WebGL context lost');
  };

  // ------------------------------------------------------------------ setup

  setScene(kind: SceneKind, id: string, accent = this.accent, lamp = 1) {
    const key = `${kind}|${id}|${accent}|${lamp}`;
    if (key === this.envKey) return;
    this.envKey = key;
    this.sceneKind = kind;
    this.accent = accent;
    if (this.env) {
      this.scene.remove(this.env.group);
      dispose(this.env.group);
    }
    if (kind === 'workshop') this.env = buildWorkshop(THEMES.find((t) => t.id === (id as ThemeId)) ?? THEMES[0], accent, lamp);
    else if (kind === 'lab') this.env = buildLab(accent);
    else this.env = buildStudio(id as StudioId, accent);
    this.scene.add(this.env.group);
    this.scene.background = this.env.background;
    this.scene.fog = kind === 'studio' ? new THREE.Fog(this.env.background, 4, 11) : null;
    this.pcAnchor.position.copy(this.env.pcAnchor);
    this.desk.visible = kind !== 'studio';
    this.rig.hidePanelWhenOpen = kind === 'studio';
    this.applyShadowRes();
    this.updateFocus();
    this.cam.preset('default', 0.01);
  }

  setGraphics(p: GraphicsPreset) {
    this.preset = p;
    const g = GRAPHICS[p];
    this.renderer.shadowMap.enabled = g.shadows;
    this.ao.enabled = g.ao;
    this.bloom.enabled = g.bloom;
    this.bokeh.enabled = g.dof && this.sceneKind === 'studio';
    this.smaa.enabled = g.antialias === 'smaa';
    this.fxaa.enabled = g.antialias === 'fxaa';
    this.scene.environmentIntensity = g.envIntensity;
    this.dynScale = 1;
    this.applyShadowRes();
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) m.needsUpdate = true;
    });
    this.resize();
  }

  setDof(on: boolean) {
    this.bokeh.enabled = on;
  }

  private applyShadowRes() {
    const g = GRAPHICS[this.preset];
    const l = this.env?.shadowLight;
    if (l) {
      l.castShadow = g.shadows;
      if (l.shadow.mapSize.x !== g.shadowMap) {
        l.shadow.mapSize.set(g.shadowMap, g.shadowMap);
        l.shadow.map?.dispose();
        l.shadow.map = null as unknown as THREE.WebGLRenderTarget;
      }
    }
  }

  setFpsCap(n: number) {
    this.fpsCap = n;
  }

  resize() {
    const c = this.canvas;
    const w = c.clientWidth || 1;
    const h = c.clientHeight || 1;
    const g = GRAPHICS[this.preset];
    const pr = Math.min(window.devicePixelRatio || 1, g.maxDpr) * g.pixelRatio * this.dynScale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.cam.camera.aspect = w / h;
    this.cam.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ data

  syncBuild(b: Build) {
    const before = new Set(this.knownSlots);
    this.rig.sync(b);
    const now = new Set<string>();
    for (const s of Object.keys(this.rig.poses)) if (this.rig.partObject(s)) now.add(s);
    // install animation for newly added parts
    for (const s of now) {
      if (before.has(s) || s === 'case') continue;
      const obj = this.rig.partObject(s);
      if (!obj) continue;
      const to = obj.position.clone();
      const dir = s.startsWith('fan-') ? new THREE.Vector3(0, 0, 0.08) : s === 'psu' || s.startsWith('bay-') ? new THREE.Vector3(0.12, 0.02, 0) : new THREE.Vector3(0.08, 0, 0);
      this.insertAnims.push({ obj, from: to.clone().add(dir), to, t: 0 });
      obj.position.copy(to).add(dir);
    }
    const newCase = now.has('case') && !before.has('case');
    this.knownSlots = now;
    this.updateFocus();
    if (newCase) this.cam.preset('default', 1);
    if (this.live) this.configureAirflow(b);
  }

  private updateFocus() {
    const L = this.rig.layout;
    const a = this.pcAnchor.position;
    if (L) {
      this.cam.focus.set(a.x, a.y + L.H * 0.55, a.z);
      this.cam.focusSize = Math.max(L.H, L.D) * 0.75;
    } else {
      this.cam.focus.set(a.x, a.y + 0.2, a.z);
      this.cam.focusSize = 0.4;
    }
  }

  private configureAirflow(b: Build) {
    const L = this.rig.layout;
    if (!L || !this.live) return;
    this.airflow.configure(analyzeAirflow(b, this.live.caseFanPct), L, this.live.caseFanPct);
  }

  setLive(s: LiveState, b: Build) {
    const changed = !this.live || this.live.powered !== s.powered || Math.abs(this.live.caseFanPct - s.caseFanPct) > 0.05;
    this.live = s;
    if (changed) this.configureAirflow(b);
  }

  setRgb(s: RgbSettings) {
    this.rgb = s;
  }

  setAirflowVisible(on: boolean) {
    this.airflow.enabled = on;
  }

  setThermalCamera(on: boolean) {
    this.thermalCam = on;
    if (!on)
      for (const s of ['cpu', 'gpu', 'motherboard']) for (const m of this.rig.heatMaterials(s)) {
        m.emissive.set('#000000');
        m.emissiveIntensity = 1;
      }
  }

  setScreen(s: ScreenState) {
    this.screenState = s;
  }

  /** Monitor + peripherals on the desk. */
  setDesk(items: HardwareItem[]) {
    for (const c of [...this.desk.children]) {
      this.desk.remove(c);
      dispose(c);
    }
    this.monitorScreen = null;
    if (!this.env) return;
    const monitor = items.find((i) => i.category === 'monitor') ?? catalog.get('dell-s2721h')!;
    const mm = buildDeskItem(monitor);
    if (this.env.monitorAnchor) {
      mm.group.position.copy(this.env.monitorAnchor);
      mm.group.rotation.y = 0.35;
      this.desk.add(mm.group);
      const scr = mm.group.getObjectByName('screen') as THREE.Mesh;
      if (scr) {
        scr.material = new THREE.MeshBasicMaterial({ map: this.screen.texture, toneMapped: false });
        this.monitorScreen = scr;
      }
    }
    for (const it of items) {
      if (it.category !== 'peripheral') continue;
      const pos = this.env.deskAnchors[it.specs.kind];
      if (!pos) continue;
      const m = buildDeskItem(it);
      m.group.position.copy(pos);
      if (it.specs.kind === 'keyboard') m.group.rotation.y = 0.2;
      this.desk.add(m.group);
    }
  }

  // ------------------------------------------------------------------ loop

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const raw = (now - this.last) / 1000;
    this.last = now;
    if (document.hidden) return;
    this.acc += raw;
    const minFrame = this.fpsCap > 0 ? 1 / this.fpsCap - 0.002 : 0;
    if (this.acc < minFrame) return;
    const dt = Math.min(0.1, this.acc);
    this.acc = 0;
    this.time += dt;
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 60) this.frameTimes.shift();
    if (this.frameTimes.length === 60 && Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) {
      const avg = this.frameTimes.reduce((a, b) => a + b, 0) / 60;
      this.measuredFps = 1 / avg;
      this.dynamicResolution();
    }
    this.update(dt);
    this.onFrame?.(this.cam.camera);
    this.composer.render(dt);
  };

  private dynamicResolution() {
    if (!GRAPHICS[this.preset].dynamicResolution) return;
    const target = this.fpsCap > 0 ? this.fpsCap : 60;
    const prev = this.dynScale;
    if (this.measuredFps < target * 0.8 && this.dynScale > 0.55) this.dynScale = Math.max(0.55, this.dynScale - 0.1);
    else if (this.measuredFps > target * 0.95 && this.dynScale < 1) this.dynScale = Math.min(1, this.dynScale + 0.05);
    if (prev !== this.dynScale) this.resize();
  }

  get resolutionScale() {
    return this.dynScale;
  }

  private update(dt: number) {
    this.cam.update(dt);
    this.rig.update(dt);
    // install animations
    for (const a of this.insertAnims) {
      a.t = Math.min(1, a.t + dt / 0.35);
      const k = 1 - (1 - a.t) ** 3;
      a.obj.position.lerpVectors(a.from, a.to, k);
    }
    this.insertAnims = this.insertAnims.filter((a) => a.t < 1);
    const live = this.live;
    const on = !!live?.powered;
    // spinning
    for (const s of this.rig.spinners()) {
      let pct = 0;
      if (on && live) {
        if (s.kind === 'gpu') pct = live.gpuFanPct > 0.05 ? live.gpuFanPct : 0;
        else if (s.kind === 'cooler') pct = live.cpuFanConnected ? live.cpuFanPct : 0;
        else if (s.slot.startsWith('fan-')) pct = live.fansConnected[s.slot] ? live.caseFanPct : 0;
        else pct = 0.5; // PSU fan
      }
      s.obj.rotation.z += s.speed * pct * dt * 55;
    }
    // RGB
    const tmp = new THREE.Color();
    const wp = new THREE.Vector3();
    const beat = this.beatSource ? this.beatSource(dt) : live?.beat ?? 0;
    if (this.rgb) {
      for (const r of this.rig.rgbMeshes()) {
        const m = r.mesh.material as THREE.MeshStandardMaterial;
        let powered = on;
        if (r.zone === 'fans') powered = on && !!live?.argb.fans;
        if (r.zone === 'cooler') powered = on && !!live?.argb.cooler;
        if (r.zone === 'case') powered = on && !!live?.argb.case;
        if (!powered) {
          m.emissiveIntensity = 0;
          continue;
        }
        r.mesh.getWorldPosition(wp);
        wp.sub(this.pcAnchor.position);
        const k = rgbColor(this.rgb, r.zone, wp, this.time, beat, tmp);
        m.emissive.copy(tmp);
        m.emissiveIntensity = 2.4 * k;
      }
      for (const s of this.env?.rgbStrips ?? []) {
        const m = s.material as THREE.MeshStandardMaterial;
        s.getWorldPosition(wp);
        const k = rgbColor(this.rgb, 'strip', wp.multiplyScalar(0.3), this.time, beat, tmp);
        m.emissive.copy(tmp);
        m.emissiveIntensity = 2 * Math.max(0.25, k);
      }
      for (const l of this.env?.accentLights ?? []) {
        if (this.rgb.mode === 'off' || this.sceneKind === 'lab') continue;
        rgbColor(this.rgb, 'strip', l.position.clone().multiplyScalar(0.2), this.time, beat, tmp);
        l.color.lerp(tmp, 0.1);
      }
    }
    // debug LEDs and power LED
    const leds = this.rig.leds();
    for (const [k, m] of Object.entries(leds)) {
      m.emissiveIntensity = on && live?.ledStage === k ? 3 + Math.sin(this.time * 12) * 0.3 : 0;
    }
    const cm = this.rig.caseModel;
    if (cm) cm.powerLed.emissiveIntensity = on ? 2.5 : 0;
    // screws pulse
    for (const s of this.rig.screwObjects()) {
      if (s.userData.pulse) ((s as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5 + 0.5 * Math.sin(this.time * 6);
    }
    // thermal camera
    if (this.thermalCam && live) {
      const c = new THREE.Color();
      for (const m of this.rig.heatMaterials('cpu')) {
        m.emissive.copy(heatColor(live.cpuTemp, c));
        m.emissiveIntensity = 0.9;
      }
      for (const m of this.rig.heatMaterials('gpu')) {
        m.emissive.copy(heatColor(live.gpuTemp, c));
        m.emissiveIntensity = 0.6;
      }
      for (const m of this.rig.heatMaterials('motherboard')) {
        m.emissive.copy(heatColor(live.caseTemp + 15, c));
        m.emissiveIntensity = 0.5;
      }
    }
    // airflow
    this.airflow.update(on ? dt : 0, live?.caseTemp ?? 30);
    if (!on) this.airflow.points.visible = false;
    // markers / arrow
    for (const m of this.markers.children) {
      const mat = (m as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (mat?.userData.pulse) mat.opacity = 0.18 + 0.12 * Math.sin(this.time * 5);
    }
    for (const m of this.ports.children) m.scale.setScalar(1 + 0.25 * Math.sin(this.time * 6));
    if (this.arrow.visible) this.arrow.position.y = this.arrow.userData.baseY + 0.02 + Math.sin(this.time * 4) * 0.012;
    // screen
    this.screen.draw(this.screenState, this.time);
    // depth of field focus on the PC
    if (this.bokeh.enabled) (this.bokeh.uniforms as Record<string, THREE.IUniform>).focus.value = this.cam.camera.position.distanceTo(this.cam.focus);
  }

  // ------------------------------------------------------------------ picking & gestures

  private raycaster = new THREE.Raycaster();
  private ndc(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }

  pick(x: number, y: number): PickInfo | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.cam.camera);
    const targets = [...this.rig.pickables(), ...this.ports.children, ...this.markers.children];
    const cm = this.rig.caseModel;
    if (cm) {
      targets.push(cm.powerButton);
      cm.panel.traverse((o) => (o as THREE.Mesh).isMesh && targets.push(o));
    }
    const hits = this.raycaster.intersectObjects(targets, false);
    // prefer small interactive targets (screws, ports, power) when close in depth
    const pri = (p: PickInfo) => (p.kind === 'screw' || p.kind === 'port' || p.kind === 'power' ? 0 : p.kind === 'marker' ? 1 : 2);
    let best: PickInfo | null = null;
    let bestScore = Infinity;
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && !o.userData.pick) o = o.parent;
      if (!o) continue;
      const p = o.userData.pick as PickInfo;
      if (p.kind === 'panel' && this.rig.panelTarget > 0.5) continue; // panel lying on desk
      const score = h.distance + pri(p) * 0.03;
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  onGesture(fn: (e: GestureEvent) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private pointers = new Map<number, { x: number; y: number; t: number; sx: number; sy: number }>();
  private lpTimer = 0;
  private lastTap = { t: 0, x: 0, y: 0 };
  private gestureCancelled = false;

  private emit(type: GestureEvent['type'], x: number, y: number) {
    const e: GestureEvent = { type, pick: this.pick(x, y), x, y };
    for (const l of this.listeners) l(e);
  }

  private onPointerDown = (e: PointerEvent) => {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), sx: e.clientX, sy: e.clientY });
    if (this.pointers.size > 1) {
      this.gestureCancelled = true;
      clearTimeout(this.lpTimer);
      return;
    }
    this.gestureCancelled = false;
    clearTimeout(this.lpTimer);
    if (e.button === 2) return;
    this.lpTimer = window.setTimeout(() => {
      if (!this.gestureCancelled && this.pointers.size === 1) {
        this.gestureCancelled = true;
        this.emit('longpress', e.clientX, e.clientY);
      }
    }, 550);
  };
  private onPointerMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > 8) {
      this.gestureCancelled = true;
      clearTimeout(this.lpTimer);
    }
  };
  private onPointerUp = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    clearTimeout(this.lpTimer);
    if (!p || this.gestureCancelled || e.button === 2) return;
    const now = performance.now();
    if (now - p.t > 500) return;
    if (now - this.lastTap.t < 320 && Math.hypot(e.clientX - this.lastTap.x, e.clientY - this.lastTap.y) < 30) {
      this.lastTap.t = 0;
      this.emit('doubletap', e.clientX, e.clientY);
      return;
    }
    this.lastTap = { t: now, x: e.clientX, y: e.clientY };
    this.emit('tap', e.clientX, e.clientY);
  };
  private onPointerCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    clearTimeout(this.lpTimer);
    this.gestureCancelled = true;
  };
  private onContext = (e: MouseEvent) => {
    e.preventDefault();
    this.emit('longpress', e.clientX, e.clientY);
  };

  // ------------------------------------------------------------------ assembly drag & highlights

  private ghostFor(item: HardwareItem): THREE.Group {
    const model = buildPartModel(item);
    model.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.material = GHOST_FREE;
        m.castShadow = false;
        m.userData.pick = undefined;
      }
    });
    return model.group;
  }

  /** Begin dragging an item from the inventory. */
  dragStart(itemId: string, cands: DragCandidate[]) {
    this.dragCancel();
    const item = catalog.get(itemId);
    if (!item) return;
    const ghost = this.ghostFor(item);
    ghost.visible = false;
    this.rig.root.add(ghost);
    const box = new THREE.Box3().setFromObject(ghost);
    const size = box.getSize(new THREE.Vector3());
    const localCenter = box.getCenter(new THREE.Vector3());
    const out: (DragCandidate & { center: THREE.Vector3; obj: THREE.Mesh })[] = [];
    const poses = this.posesFor(item);
    for (const c of cands) {
      const pose = poses[c.slot];
      if (!pose) continue;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.01, size.x), Math.max(0.01, size.y), Math.max(0.01, size.z)),
        new THREE.MeshStandardMaterial({ color: c.ok ? '#40ff9a' : '#ff4d4d', transparent: true, opacity: 0.25, emissive: c.ok ? '#20c070' : '#c02020', emissiveIntensity: 0.8, depthWrite: false }),
      );
      (m.material as THREE.Material).userData.pulse = true;
      const holder = new THREE.Object3D();
      holder.position.copy(pose.pos);
      holder.rotation.copy(pose.rot);
      holder.updateMatrix();
      m.position.copy(localCenter.clone().applyMatrix4(holder.matrix));
      m.rotation.copy(pose.rot);
      m.userData.pick = { kind: 'marker', slot: c.slot };
      m.visible = this.assist !== 'manual';
      this.markers.add(m);
      const center = m.position.clone().add(this.pcAnchor.position);
      out.push({ ...c, center, obj: m });
    }
    this.drag = { ghost, cands: out, snapped: null, itemId, assist: this.assist !== 'manual' };
    // assistance arrow
    const best = out.find((c) => c.ok);
    if (best && this.assist !== 'manual') {
      this.arrow.visible = true;
      this.arrow.position.copy(best.center).add(new THREE.Vector3(0, size.y / 2 + 0.03, 0));
      this.arrow.userData.baseY = this.arrow.position.y;
    }
  }

  private posesFor(item: HardwareItem) {
    const b = this.rig.current;
    const poses = { ...this.rig.poses };
    if (item.category === 'case') poses.case = { pos: new THREE.Vector3(0, 0, 0), rot: new THREE.Euler() };
    if (b) {
      // a board not yet installed: use the layout the board would have
      if (item.category === 'motherboard' && !poses.motherboard && b.caseId) poses.motherboard = slotPoses({ ...b, motherboardId: item.id }).poses.motherboard;
    }
    return poses;
  }

  /** Update the drag ghost from a screen position; returns the snapped slot. */
  dragMove(x: number, y: number): DragCandidate | null {
    const d = this.drag;
    if (!d) return null;
    const r = this.canvas.getBoundingClientRect();
    const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    d.ghost.visible = inside;
    if (!inside) {
      d.snapped = null;
      return null;
    }
    let best: (typeof d.cands)[number] | null = null;
    let bd = (matchMedia('(pointer: coarse)').matches ? 110 : 80) ** 2;
    for (const c of d.cands) {
      const p = c.center.clone().project(this.cam.camera);
      const sx = ((p.x + 1) / 2) * r.width + r.left;
      const sy = ((1 - p.y) / 2) * r.height + r.top;
      const dd = (sx - x) ** 2 + (sy - y) ** 2;
      if (dd < bd) {
        bd = dd;
        best = c;
      }
    }
    // in manual mode markers only appear when near
    for (const c of d.cands) c.obj.visible = d.assist || c === best;
    const poses = this.posesFor(catalog.get(d.itemId)!);
    if (best) {
      const pose = poses[best.slot];
      d.ghost.position.copy(pose.pos);
      d.ghost.rotation.copy(pose.rot);
      const mat = best.ok ? GHOST_OK : GHOST_BAD;
      d.ghost.traverse((o) => ((o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).material = mat) : null));
      d.snapped = { slot: best.slot, ok: best.ok, reason: best.reason };
    } else {
      // follow the pointer on a plane through the PC focus
      this.raycaster.setFromCamera(this.ndc(x, y), this.cam.camera);
      const n = new THREE.Vector3();
      this.cam.camera.getWorldDirection(n);
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, this.cam.focus);
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(plane, hit)) d.ghost.position.copy(hit.sub(this.pcAnchor.position));
      d.ghost.traverse((o) => ((o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).material = GHOST_FREE) : null));
      d.snapped = null;
    }
    return d.snapped;
  }

  dragEnd(): DragCandidate | null {
    const s = this.drag?.snapped ?? null;
    this.dragCancel();
    return s;
  }

  dragCancel() {
    if (this.drag) {
      this.rig.root.remove(this.drag.ghost);
      dispose(this.drag.ghost);
    }
    this.drag = null;
    this.clearMarkers();
  }

  get dragging() {
    return !!this.drag;
  }

  /** Tap-to-install highlights (no ghost). */
  showSlotHighlights(itemId: string, cands: DragCandidate[]) {
    this.dragStart(itemId, cands);
    if (this.drag) {
      for (const c of this.drag.cands) c.obj.visible = true;
      this.rig.root.remove(this.drag.ghost);
      this.drag = null;
    }
  }

  clearMarkers() {
    for (const c of [...this.markers.children]) {
      this.markers.remove(c);
      dispose(c);
    }
    this.arrow.visible = false;
  }

  /** Pulsing markers on cable ports (anchor ids). */
  showPorts(anchors: string[]) {
    for (const c of [...this.ports.children]) {
      this.ports.remove(c);
      dispose(c);
    }
    for (const a of anchors) {
      const p = this.rig.anchor(a);
      if (!p) continue;
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.009, 16, 12), new THREE.MeshStandardMaterial({ color: '#ffd43b', emissive: '#ffb000', emissiveIntensity: 1.5, transparent: true, opacity: 0.9, depthTest: false }));
      m.renderOrder = 10;
      m.position.copy(p).add(this.pcAnchor.position);
      m.userData.pick = { kind: 'port', anchor: a };
      this.ports.add(m);
    }
  }

  focusMonitor() {
    if (this.monitorScreen) this.cam.focusOn(this.monitorScreen);
  }

  focusSlot(slot: string) {
    const o = this.rig.partObject(slot);
    if (o) this.cam.focusOn(o);
  }

  /** Capture a screenshot (PNG data URL) at a higher pixel ratio. */
  screenshot(scale = 2): string {
    const prev = this.renderer.getPixelRatio();
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const pr = Math.min(3, (window.devicePixelRatio || 1) * scale);
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.composer.render(0);
    const url = this.renderer.domElement.toDataURL('image/png');
    this.renderer.setPixelRatio(prev);
    this.composer.setPixelRatio(prev);
    this.composer.setSize(w, h);
    return url;
  }
}
