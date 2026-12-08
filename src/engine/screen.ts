import * as THREE from 'three';

export interface ScreenState {
  mode: 'off' | 'post' | 'error' | 'bios' | 'os' | 'bench' | 'installing';
  title?: string;
  lines?: string[];
  progress?: number;
  fps?: number;
  accent?: string;
}

/** Draws the workshop monitor's content (POST, BIOS, OS, benchmark HUD). */
export class ScreenPainter {
  readonly canvas = document.createElement('canvas');
  readonly texture: THREE.CanvasTexture;
  private g: CanvasRenderingContext2D;
  private last = '';

  constructor() {
    this.canvas.width = 1024;
    this.canvas.height = 576;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.draw({ mode: 'off' });
  }

  draw(s: ScreenState, t = 0) {
    const key = JSON.stringify(s) + (s.mode === 'bench' || s.mode === 'os' ? Math.floor(t * 4) : '');
    if (key === this.last) return;
    this.last = key;
    const g = this.g;
    const W = this.canvas.width;
    const H = this.canvas.height;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'top';
    const accent = s.accent ?? '#4dabf7';
    switch (s.mode) {
      case 'off':
        break;
      case 'post':
      case 'error': {
        g.fillStyle = '#d0d0d0';
        g.font = '22px monospace';
        (s.lines ?? []).forEach((l, i) => {
          g.fillStyle = l.startsWith('!') ? '#ff6b6b' : '#d0d0d0';
          g.fillText(l.replace(/^!/, ''), 40, 40 + i * 30);
        });
        if (s.mode === 'post') {
          g.fillStyle = accent;
          g.font = 'bold 54px sans-serif';
          g.fillText(s.title ?? 'POST', W - 420, H - 120);
          g.font = '20px monospace';
          g.fillStyle = '#aaa';
          g.fillText('Press DEL to enter SETUP', W - 420, H - 50);
        }
        break;
      }
      case 'bios': {
        g.fillStyle = '#0d1b2a';
        g.fillRect(0, 0, W, H);
        g.fillStyle = accent;
        g.fillRect(0, 0, W, 56);
        g.fillStyle = '#fff';
        g.font = 'bold 28px sans-serif';
        g.fillText('UEFI BIOS UTILITY – EZ Mode', 24, 14);
        g.font = '22px monospace';
        (s.lines ?? []).forEach((l, i) => g.fillText(l, 40, 90 + i * 32));
        break;
      }
      case 'installing': {
        g.fillStyle = '#0b3d91';
        g.fillRect(0, 0, W, H);
        g.fillStyle = '#fff';
        g.font = 'bold 36px sans-serif';
        g.fillText('Installing operating system…', 60, 200);
        g.fillStyle = 'rgba(255,255,255,0.25)';
        g.fillRect(60, 280, W - 120, 24);
        g.fillStyle = '#fff';
        g.fillRect(60, 280, (W - 120) * (s.progress ?? 0), 24);
        break;
      }
      case 'os': {
        const grad = g.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, '#1b2a4a');
        grad.addColorStop(1, accent);
        g.fillStyle = grad;
        g.fillRect(0, 0, W, H);
        g.fillStyle = 'rgba(0,0,0,0.45)';
        g.fillRect(0, H - 48, W, 48);
        g.fillStyle = '#fff';
        g.font = 'bold 26px sans-serif';
        g.fillText(s.title ?? 'Desktop', 30, 30);
        g.font = '20px sans-serif';
        (s.lines ?? []).forEach((l, i) => g.fillText(l, 30, 80 + i * 28));
        g.fillText(new Date().toLocaleTimeString(), W - 130, H - 36);
        break;
      }
      case 'bench': {
        // pseudo 3D game scene
        const tt = t * 0.6;
        const sky = g.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#0b1026');
        sky.addColorStop(1, '#3a1c5c');
        g.fillStyle = sky;
        g.fillRect(0, 0, W, H);
        for (let i = 0; i < 18; i++) {
          const x = ((i * 97 - tt * 160) % (W + 200)) - 100;
          const h = 120 + ((i * 53) % 180);
          g.fillStyle = `hsl(${250 + i * 6},40%,${12 + (i % 4) * 4}%)`;
          g.fillRect(x < -100 ? x + W + 200 : x, H * 0.62 - h, 70, h);
        }
        g.fillStyle = '#120a1f';
        g.fillRect(0, H * 0.62, W, H);
        for (let i = 0; i < 12; i++) {
          g.strokeStyle = accent;
          g.globalAlpha = 0.5;
          const y = H * 0.62 + ((i * 30 + tt * 120) % (H * 0.4));
          g.beginPath();
          g.moveTo(0, y);
          g.lineTo(W, y);
          g.stroke();
        }
        g.globalAlpha = 1;
        g.fillStyle = 'rgba(0,0,0,0.55)';
        g.fillRect(16, 16, 300, 80);
        g.fillStyle = '#94d82d';
        g.font = 'bold 36px monospace';
        g.fillText(`${(s.fps ?? 0).toFixed(0)} FPS`, 30, 24);
        g.font = '18px monospace';
        g.fillStyle = '#ddd';
        g.fillText(s.title ?? '', 30, 68);
        break;
      }
    }
    this.texture.needsUpdate = true;
  }
}
