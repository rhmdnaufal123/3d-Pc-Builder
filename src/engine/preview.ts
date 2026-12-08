import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { HardwareItem } from '../types/hardware';
import { buildPartModel } from './models/partModels';
import { buildRadiator } from './models/partModels';
import { dispose } from './pcRig';

/** Product images are rendered from the same 3D models (cached data URLs). */
let thumbRenderer: THREE.WebGLRenderer | null = null;
let thumbScene: THREE.Scene;
let thumbCam: THREE.PerspectiveCamera;
const thumbs = new Map<string, string>();
const queue: { item: HardwareItem; resolve: (s: string) => void }[] = [];
let busy = false;

function modelFor(item: HardwareItem): THREE.Object3D {
  const slot = item.category === 'storage' && item.specs.formFactor === 'M.2 2280' ? 'm2-0' : 'preview-drive';
  const g = new THREE.Group();
  const m = buildPartModel(item, slot);
  g.add(m.group);
  if (item.category === 'cooler' && item.specs.radiatorMm) {
    const r = buildRadiator(item);
    r.group.position.set(0.0, 0.0, -0.18);
    r.group.rotation.y = Math.PI / 2;
    g.add(r.group);
  }
  if (item.category === 'case') {
    const panel = m.group.getObjectByName('sidePanel');
    if (panel) panel.position.x += 0.0;
  }
  return g;
}

function frame(obj: THREE.Object3D, cam: THREE.PerspectiveCamera, dir = new THREE.Vector3(1, 0.55, 0.9)) {
  const box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  const r = box.getSize(new THREE.Vector3()).length() / 2;
  obj.position.sub(c);
  const dist = r / Math.sin((cam.fov * Math.PI) / 360) * 1.05;
  cam.position.copy(dir.normalize().multiplyScalar(dist));
  cam.near = dist / 100;
  cam.far = dist * 10;
  cam.lookAt(0, 0, 0);
  cam.updateProjectionMatrix();
  return dist;
}

function initThumbs() {
  if (thumbRenderer) return;
  thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  thumbRenderer.setSize(256, 256, false);
  thumbRenderer.setPixelRatio(1);
  thumbRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  thumbRenderer.outputColorSpace = THREE.SRGBColorSpace;
  thumbScene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(thumbRenderer);
  thumbScene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const d = new THREE.DirectionalLight('#fff', 1.6);
  d.position.set(2, 3, 2);
  thumbScene.add(d, new THREE.AmbientLight('#fff', 0.3));
  thumbCam = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
}

function pump() {
  if (busy || !queue.length) return;
  busy = true;
  const job = queue.shift()!;
  requestAnimationFrame(() => {
    try {
      initThumbs();
      const obj = modelFor(job.item);
      thumbScene.add(obj);
      frame(obj, thumbCam);
      // light up RGB
      obj.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (m && (m as THREE.MeshStandardMaterial).emissive && m.emissiveIntensity > 1.5) m.emissive.setHSL(Math.random(), 1, 0.5);
      });
      thumbRenderer!.render(thumbScene, thumbCam);
      const url = thumbRenderer!.domElement.toDataURL('image/png');
      thumbScene.remove(obj);
      dispose(obj);
      thumbs.set(job.item.id, url);
      job.resolve(url);
    } catch (e) {
      console.warn('thumbnail failed', e);
      job.resolve('');
    }
    busy = false;
    pump();
  });
}

export function thumbnail(item: HardwareItem): Promise<string> {
  const hit = thumbs.get(item.id);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve) => {
    queue.push({ item, resolve });
    pump();
  });
}

export function cachedThumb(id: string): string | undefined {
  return thumbs.get(id);
}

/** Interactive 3D product preview in its own canvas. */
export class ProductPreview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  private controls: OrbitControls;
  private obj: THREE.Object3D | null = null;
  private raf = 0;
  private ro: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    const d = new THREE.DirectionalLight('#fff', 1.5);
    d.position.set(2, 3, 2);
    this.scene.add(d, new THREE.AmbientLight('#fff', 0.25));
    this.controls = new OrbitControls(this.cam, canvas);
    this.controls.enableDamping = true;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.2;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.controls.update();
      if (this.obj)
        this.obj.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (m?.emissive && m.emissiveIntensity > 1.5) m.emissive.setHSL((performance.now() / 4000) % 1, 1, 0.5);
        });
      this.renderer.render(this.scene, this.cam);
    };
    loop();
  }

  private resize() {
    const w = this.canvas.clientWidth || 300;
    const h = this.canvas.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  show(item: HardwareItem) {
    if (this.obj) {
      this.scene.remove(this.obj);
      dispose(this.obj);
    }
    this.obj = modelFor(item);
    this.scene.add(this.obj);
    frame(this.obj, this.cam);
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = this.cam.position.length() * 0.3;
    this.controls.maxDistance = this.cam.position.length() * 3;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    if (this.obj) dispose(this.obj);
    this.renderer.dispose();
  }
}
