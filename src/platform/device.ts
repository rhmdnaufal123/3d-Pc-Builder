export type DeviceClass = 'phone' | 'tablet' | 'desktop';
export type GraphicsPreset = 'battery' | 'performance' | 'balanced' | 'high' | 'ultra' | 'cinematic';

export const PRESET_LABEL: Record<GraphicsPreset, string> = {
  battery: 'Battery Saver',
  performance: 'Performance',
  balanced: 'Balanced',
  high: 'High',
  ultra: 'Ultra',
  cinematic: 'Cinematic',
};

export interface GraphicsConfig {
  pixelRatio: number; // multiplier on devicePixelRatio cap
  maxDpr: number;
  shadows: boolean;
  shadowMap: number;
  bloom: boolean;
  ao: boolean;
  dof: boolean;
  antialias: 'none' | 'fxaa' | 'smaa';
  particles: number;
  envIntensity: number;
  dynamicResolution: boolean;
}

export const GRAPHICS: Record<GraphicsPreset, GraphicsConfig> = {
  battery: { pixelRatio: 0.7, maxDpr: 1, shadows: false, shadowMap: 512, bloom: false, ao: false, dof: false, antialias: 'none', particles: 150, envIntensity: 0.8, dynamicResolution: true },
  performance: { pixelRatio: 0.85, maxDpr: 1.25, shadows: true, shadowMap: 1024, bloom: false, ao: false, dof: false, antialias: 'fxaa', particles: 250, envIntensity: 0.9, dynamicResolution: true },
  balanced: { pixelRatio: 1, maxDpr: 1.5, shadows: true, shadowMap: 1024, bloom: true, ao: false, dof: false, antialias: 'fxaa', particles: 400, envIntensity: 1, dynamicResolution: true },
  high: { pixelRatio: 1, maxDpr: 2, shadows: true, shadowMap: 2048, bloom: true, ao: true, dof: false, antialias: 'smaa', particles: 600, envIntensity: 1, dynamicResolution: true },
  ultra: { pixelRatio: 1, maxDpr: 2, shadows: true, shadowMap: 4096, bloom: true, ao: true, dof: false, antialias: 'smaa', particles: 900, envIntensity: 1.1, dynamicResolution: false },
  cinematic: { pixelRatio: 1, maxDpr: 2.5, shadows: true, shadowMap: 4096, bloom: true, ao: true, dof: true, antialias: 'smaa', particles: 900, envIntensity: 1.15, dynamicResolution: false },
};

export interface DeviceInfo {
  cls: DeviceClass;
  touch: boolean;
  dpr: number;
  webgl2: boolean;
  webgpu: boolean;
  gpuName: string;
  lowMemory: boolean;
  maxRefresh: number;
}

export function detectDevice(): DeviceInfo {
  const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const minSide = Math.min(screen.width, screen.height);
  const ua = navigator.userAgent;
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  let cls: DeviceClass = 'desktop';
  if (touch && (iPad || minSide >= 600)) cls = 'tablet';
  else if (touch && minSide < 600) cls = 'phone';
  let webgl2 = false;
  let gpuName = 'unknown';
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    webgl2 = !!gl;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpuName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    /* ignore */
  }
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  return {
    cls,
    touch,
    dpr: window.devicePixelRatio || 1,
    webgl2,
    webgpu: 'gpu' in navigator,
    gpuName,
    lowMemory: mem !== undefined && mem <= 4,
    maxRefresh: 60,
  };
}

/** Default preset: heavy effects are never on by default on phones. */
export function defaultPreset(d: DeviceInfo): GraphicsPreset {
  if (d.cls === 'phone') return d.lowMemory ? 'battery' : 'performance';
  if (d.cls === 'tablet') return 'balanced';
  if (/swiftshader|llvmpipe|software/i.test(d.gpuName)) return 'performance';
  return 'high';
}

/** Measure the display refresh rate (used to offer 90 FPS only where supported). */
export function measureRefresh(): Promise<number> {
  return new Promise((resolve) => {
    let n = 0;
    const t0 = performance.now();
    const tick = () => {
      n++;
      if (n < 30) requestAnimationFrame(tick);
      else resolve(Math.round((n * 1000) / (performance.now() - t0)));
    };
    requestAnimationFrame(tick);
  });
}
