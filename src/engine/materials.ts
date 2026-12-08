import * as THREE from 'three';

// Procedural textures (canvas-generated so the game ships no binary assets)
// and a cached PBR material factory.

const texCache = new Map<string, THREE.Texture>();

function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, opts: { repeat?: [number, number]; srgb?: boolean } = {}): THREE.Texture {
  const k = key + (opts.repeat ? opts.repeat.join('x') : '');
  const hit = texCache.get(k);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  texCache.set(k, t);
  return t;
}

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Motherboard PCB with traces, vias and silkscreen. */
export function pcbTexture(color: string, accent: string, label: string, seed = 1): THREE.Texture {
  return canvasTex(`pcb-${color}-${accent}-${label}`, 1024, 1024, (g, w, h) => {
    const r = seeded(seed * 7919 + label.length);
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    // subtle noise
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = `rgba(255,255,255,${r() * 0.025})`;
      g.fillRect(r() * w, r() * h, 2, 2);
    }
    // traces
    g.lineWidth = 2;
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `rgba(${r() > 0.5 ? '120,130,140' : '90,100,110'},${0.18 + r() * 0.15})`;
      let x = r() * w;
      let y = r() * h;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        if (r() > 0.5) x += (r() - 0.5) * 220;
        else y += (r() - 0.5) * 220;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // vias
    for (let i = 0; i < 900; i++) {
      g.fillStyle = 'rgba(190,170,110,0.55)';
      g.beginPath();
      g.arc(r() * w, r() * h, 1.6, 0, Math.PI * 2);
      g.fill();
    }
    // silkscreen
    g.fillStyle = accent;
    g.globalAlpha = 0.85;
    g.font = 'bold 34px sans-serif';
    g.save();
    g.translate(w * 0.62, h * 0.86);
    g.fillText(label.toUpperCase(), 0, 0);
    g.restore();
    g.font = '14px monospace';
    g.fillStyle = 'rgba(235,235,235,0.6)';
    const marks = ['PCIEX16_1', 'M.2_1', 'CPU_FAN', 'SYS_FAN1', 'ATX_PWR', 'CPU_PWR', 'F_PANEL', 'USB3_1', 'HD_AUDIO', 'BIOS', 'DRAM', 'VGA', 'BOOT'];
    for (let i = 0; i < 40; i++) g.fillText(marks[i % marks.length], r() * w * 0.9, r() * h);
    g.globalAlpha = 1;
  });
}

export function brushedTexture(): THREE.Texture {
  return canvasTex('brushed', 512, 512, (g, w, h) => {
    const r = seeded(3);
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y++) {
      const v = 110 + r() * 50;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(0, y, w, 1);
    }
  }, { srgb: false, repeat: [1, 1] });
}

/** Perforated mesh alpha map (white = solid). */
export function meshAlpha(repeat: [number, number]): THREE.Texture {
  return canvasTex('meshalpha', 128, 128, (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#000';
    const step = 16;
    for (let y = 0; y < h; y += step)
      for (let x = (y / step) % 2 ? step / 2 : 0; x < w; x += step) {
        g.beginPath();
        g.arc(x + 4, y + 4, 5.2, 0, Math.PI * 2);
        g.fill();
      }
  }, { srgb: false, repeat });
}

export function woodTexture(base = '#6b4a2e'): THREE.Texture {
  return canvasTex('wood-' + base, 1024, 512, (g, w, h) => {
    const r = seeded(11);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      g.strokeStyle = `rgba(${r() > 0.5 ? '30,18,8' : '255,230,200'},${0.04 + r() * 0.08})`;
      g.lineWidth = 1 + r() * 3;
      const y = r() * h;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= w; x += 64) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 6 + (r() - 0.5) * 3);
      g.stroke();
    }
  }, { repeat: [1, 1] });
}

export function concreteTexture(base: string): THREE.Texture {
  return canvasTex('concrete-' + base, 512, 512, (g, w, h) => {
    const r = seeded(5);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 20000; i++) {
      const a = r() * 0.06;
      g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      g.fillRect(r() * w, r() * h, 2, 2);
    }
  }, { repeat: [6, 6] });
}

export function tileTexture(base: string, line: string): THREE.Texture {
  return canvasTex(`tile-${base}-${line}`, 512, 512, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = line;
    g.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      g.beginPath();
      g.moveTo((i * w) / 4, 0);
      g.lineTo((i * w) / 4, h);
      g.moveTo(0, (i * h) / 4);
      g.lineTo(w, (i * h) / 4);
      g.stroke();
    }
  }, { repeat: [5, 5] });
}

/** Anti-static mat with grid. */
export function matTexture(): THREE.Texture {
  return canvasTex('mat', 1024, 512, (g, w, h) => {
    g.fillStyle = '#2f3a45';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.08)';
    for (let x = 0; x < w; x += 32) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    for (let y = 0; y < h; y += 32) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,200,0,0.7)';
    g.font = 'bold 22px sans-serif';
    g.fillText('⚠ ESD PROTECTED AREA', 24, h - 24);
  });
}

/** Text label texture (brand logos on parts and boxes). */
export function labelTexture(text: string, bg: string, fg: string, w = 512, h = 128, font = 'bold 64px sans-serif'): THREE.Texture {
  return canvasTex(`label-${text}-${bg}-${fg}-${w}x${h}`, w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fg;
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = parseInt(font.match(/(\d+)px/)?.[1] ?? '64', 10);
    while (g.measureText(text).width > w * 0.92 && size > 10) {
      size -= 2;
      g.font = font.replace(/\d+px/, size + 'px');
    }
    g.fillText(text, w / 2, h / 2);
  });
}

export function boxArtTexture(brand: string, name: string, color: string): THREE.Texture {
  return canvasTex(`box-${brand}-${name}`, 512, 384, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, color);
    grad.addColorStop(1, '#0c0d10');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.font = 'bold 44px sans-serif';
    g.fillText(brand.toUpperCase(), 28, 70);
    g.font = '26px sans-serif';
    g.fillStyle = 'rgba(255,255,255,0.8)';
    const words = name.split(' ');
    let line = '';
    let y = 120;
    for (const wd of words) {
      if (g.measureText(line + wd).width > w - 56) {
        g.fillText(line, 28, y);
        y += 32;
        line = '';
      }
      line += wd + ' ';
    }
    g.fillText(line, 28, y);
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = 6;
    g.strokeRect(10, 10, w - 20, h - 20);
  });
}

// ---------------------------------------------------------------------------

const matCache = new Map<string, THREE.Material>();

export function mat(color: string, metalness = 0.2, roughness = 0.6, extra: Partial<THREE.MeshPhysicalMaterialParameters> = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${metalness}|${roughness}|${JSON.stringify(Object.keys(extra).length ? Object.entries(extra).map(([k, v]) => [k, (v as { uuid?: string })?.uuid ?? v]) : '')}`;
  const hit = matCache.get(key);
  if (hit) return hit as THREE.MeshStandardMaterial;
  const m = new THREE.MeshStandardMaterial({ color, metalness, roughness, ...(extra as THREE.MeshStandardMaterialParameters) });
  matCache.set(key, m);
  return m;
}

export const M = {
  metal: (c = '#b9bec4') => mat(c, 0.9, 0.32, { map: brushedTexture() }),
  darkMetal: (c = '#2a2c30') => mat(c, 0.75, 0.4),
  plastic: (c = '#18191c') => mat(c, 0.05, 0.55),
  rubber: (c = '#0e0e0e') => mat(c, 0, 0.9),
  gold: () => mat('#d4af37', 1, 0.25),
  copper: () => mat('#c87533', 1, 0.3),
  aluminium: () => mat('#c8ccd2', 0.85, 0.35),
  fin: () => mat('#c5c9cf', 0.8, 0.38),
  black: () => mat('#0f1012', 0.3, 0.5),
};

export function glassMaterial(tint = '#5d6b78'): THREE.MeshPhysicalMaterial {
  const key = 'glass-' + tint;
  const hit = matCache.get(key);
  if (hit) return hit as THREE.MeshPhysicalMaterial;
  const m = new THREE.MeshPhysicalMaterial({
    color: tint,
    metalness: 0,
    roughness: 0.04,
    transmission: 0,
    transparent: true,
    opacity: 0.1,
    clearcoat: 0.35,
    clearcoatRoughness: 0.05,
    envMapIntensity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  matCache.set(key, m);
  return m;
}

/** New (uncached) emissive material for an RGB zone – animated per frame. */
export function rgbMaterial(base = '#111111'): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: base, emissive: '#00d0ff', emissiveIntensity: 2.2, roughness: 0.4, metalness: 0 });
}

export function ledMaterial(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#111', emissive: color, emissiveIntensity: 0, roughness: 0.4 });
}
