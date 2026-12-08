// Runtime glue between the game store, the simulation core, the 3D engine and
// audio: power/POST/BIOS/OS state machine, the thermal loop, benchmarks,
// animated auto-assembly and persistence. One instance runs for the app's
// lifetime; every timer is tracked so nothing runs twice.

import { audio } from '../audio/audio';
import { runPost, biosSummary, detectedDrives } from '../core/bios';
import { cloneBuild, resolve, slotLabel, type Build } from '../core/build';
import { isConnected } from '../core/cables';
import { applyStep, planAutoAssembly, type Step } from '../core/assembly';
import { ThermalSim, type ThermalReadings } from '../core/thermal';
import { cpuScores, GAMES, gpuScore, memoryConfig, ramBench, simulateGame, storageBench, type Preset, type Resolution } from '../core/performance';
import { estimatePower, wallPower } from '../core/power';
import { checkBuild } from '../core/compatibility';
import { catalog } from '../data/catalog';
import type { Engine, LiveState } from '../engine/Engine';
import type { ScreenState } from '../engine/screen';
import { loadLocal, saveLocal, getSetting, putSetting } from '../save/local';
import { actions, getGame, hasTool, sanitizeProfile, setGame, toast, unlock, useGame, addXp, defaultSettings, type BenchKind, type BenchResult, type Settings, type Profile } from './store';
import { detectDevice, defaultPreset } from '../platform/device';
import { THEMES } from '../engine/environment';

const timers = new Set<number>();
function later(fn: () => void, ms: number) {
  const id = window.setTimeout(() => {
    timers.delete(id);
    fn();
  }, ms);
  timers.add(id);
  return id;
}
function clearTimers() {
  for (const t of timers) clearTimeout(t);
  timers.clear();
}

let thermal: ThermalSim | null = null;
let tickHandle = 0;
let lastTick = 0;
let postAnim = 0;
let benchState: { kind: BenchKind; t: number; dur: number; speed: number; readings: ThermalReadings[]; shutdown: string | null } | null = null;
let assembling = false;

// ------------------------------------------------------------------ power

export function powerButton() {
  audio.unlock();
  const s = getGame();
  if (s.power === 'off') powerOn();
  else powerOff('Shut down.');
}

function powerOn() {
  const s = getGame();
  const b = s.build;
  if (!b.caseId) {
    toast('Install a case and the rest of the parts first.', 'warn');
    return;
  }
  clearTimers();
  const post = runPost(b);
  setGame({ post });
  audio.play('click');
  if (!post.powers) {
    toast(post.noPowerReason ?? 'Nothing happens.', 'error');
    audio.play('error');
    return;
  }
  thermal = new ThermalSim(b, s.settings.ambient);
  thermal.reset();
  setGame({ power: 'post', readings: null });
  audio.play('startup');
  const p = resolve(b);
  setScreen({ mode: 'post', title: p.mb?.brand ?? 'POST', lines: postLines(b, 0) });
  // debug LED walk: CPU → DRAM → VGA → BOOT
  postAnim = 0;
  const stages = ['CPU', 'DRAM', 'VGA', 'BOOT'];
  const halt = post.haltAt;
  const walk = (i: number) => {
    postAnim = i;
    if (getGame().power !== 'post') return;
    setScreen({ mode: 'post', title: p.mb?.brand ?? 'POST', lines: postLines(b, i) });
    if (halt && stages[i] === halt && halt !== 'BOOT') return later(() => postFailed(), 900);
    if (i < 3) later(() => walk(i + 1), 380);
    else later(() => postPassed(), 600);
  };
  later(() => walk(0), 250);
  startTick();
}

function postLines(b: Build, stage: number): string[] {
  const sum = biosSummary(b);
  const lines = [`${sum.board}  BIOS ${sum.biosVersion}`, ''];
  if (stage >= 0) lines.push(`CPU: ${sum.cpu}`);
  if (stage >= 1) lines.push(`Memory: ${sum.memory}`);
  if (stage >= 2) lines.push(`Display: ${sum.gpu}`);
  if (stage >= 3) lines.push(`Storage: ${detectedDrives(b).length} device(s) detected`);
  return lines;
}

function postFailed() {
  const s = getGame();
  const post = s.post!;
  setGame({ power: 'error' });
  if (post.beep) audio.beep(post.beep);
  const card = hasTool('post-card');
  const lines = [`!POST halted at ${post.haltAt}`, '', ...(post.haltAt === 'VGA' ? [] : [post.error ?? ''])];
  // no display when VGA / CPU fail: the screen stays black (realistic)
  setScreen(post.haltAt === 'DRAM' || post.haltAt === 'CPU' || post.haltAt === 'VGA' ? { mode: 'off' } : { mode: 'error', lines });
  toast(`${post.error}${card && post.hint ? ` → ${post.hint}` : card ? '' : ' (Diagnostic POST card upgrade shows the fix.)'}`, 'error');
  audio.play('error');
}

function postPassed() {
  const s = getGame();
  const post = s.post!;
  audio.beep(post.beep ?? 's');
  actions.stat('posts');
  unlock('first-post');
  for (const w of post.warnings) toast(w, 'warn');
  if (post.memTrainingFailed) {
    const b = cloneBuild(s.build);
    b.bios.xmp = false;
    actions.setBuild(b, false);
  }
  if (post.haltAt === 'BOOT') {
    setGame({ power: 'noboot' });
    setScreen({ mode: 'error', lines: ['!' + (post.error ?? ''), '', post.hint ?? '', '', 'Open BIOS from the power menu to install an OS.'] });
    return;
  }
  later(() => bootOs(), 1200);
}

function bootOs() {
  const s = getGame();
  if (s.power !== 'post' && s.power !== 'bios' && s.power !== 'installing') return;
  setGame({ power: 'os' });
  actions.stat('boots');
  unlock('first-boot');
  audio.play('notify');
  osScreen();
}

function osScreen() {
  const b = getGame().build;
  const sum = biosSummary(b);
  setScreen({ mode: 'os', title: `${b.name}`, lines: [sum.cpu, sum.memory, sum.gpu, `Boot drive: ${b.osDrive ? slotLabel(b.osDrive) : '-'}`] });
}

export function powerOff(msg?: string, kind: 'info' | 'error' = 'info') {
  clearTimers();
  const s = getGame();
  if (s.power === 'off') return;
  benchState = null;
  setGame({ power: 'off', bench: null });
  setScreen({ mode: 'off' });
  if (msg) toast(msg, kind);
  audio.setFans(false, 0);
  audio.setPump(false);
}

export function enterBios() {
  const s = getGame();
  if (s.power === 'off' || s.power === 'error') return;
  clearTimers();
  setGame({ power: 'bios' });
  biosScreen();
  audio.play('click');
}

function biosScreen() {
  const b = getGame().build;
  const sum = biosSummary(b);
  const mem = memoryConfig(b);
  setScreen({
    mode: 'bios',
    lines: [
      `Board: ${sum.board}`,
      `BIOS:  ${sum.biosVersion}`,
      `CPU:   ${sum.cpu}`,
      `RAM:   ${sum.memory}`,
      `XMP/EXPO: ${b.bios.xmp ? 'Enabled' : 'Disabled'}${mem && !b.bios.xmp ? ' (running JEDEC speed)' : ''}`,
      `Fan profile: ${b.bios.fanProfile}   Power limit: ${b.bios.powerLimit}`,
      `Boot order: ${b.bios.bootOrder.map((x) => slotLabel(x)).join(' > ') || '-'}`,
    ],
  });
}

/** Save BIOS settings and reboot (POST runs again with the new settings). */
export function saveAndExit() {
  if (getGame().power !== 'bios') return;
  powerOff();
  later(() => powerOn(), 400);
}

export function installOs(slot: string) {
  const s = getGame();
  if (s.power !== 'bios') return;
  if (!detectedDrives(s.build).includes(slot)) {
    toast('That drive is not detected.', 'warn');
    return;
  }
  setGame({ power: 'installing', installProgress: 0 });
  const dur = 7000;
  const t0 = performance.now();
  const step = () => {
    const st = getGame();
    if (st.power !== 'installing') return;
    const k = Math.min(1, (performance.now() - t0) / dur);
    setGame({ installProgress: k });
    setScreen({ mode: 'installing', progress: k });
    if (Math.random() < 0.2) audio.play('typing');
    if (k < 1) later(step, 200);
    else {
      const b = cloneBuild(st.build);
      b.osDrive = slot;
      b.bios.bootOrder = [slot, ...b.bios.bootOrder.filter((x) => x !== slot)];
      actions.setBuild(b, false);
      toast(`Operating system installed on ${slotLabel(slot)}.`, 'success');
      later(() => {
        setGame({ post: runPost(getGame().build) });
        bootOs();
      }, 600);
    }
  };
  step();
}

// ------------------------------------------------------------------ thermal loop

function loads(): [number, number] {
  const s = getGame();
  if (benchState) {
    switch (benchState.kind) {
      case 'cpu':
        return [1, 0.06];
      case 'gpu':
        return [0.28, 1];
      case 'ram':
        return [0.45, 0.05];
      case 'ssd':
        return [0.2, 0.05];
      case 'gaming': {
        const r = s.bench ? simulateGame(s.build, GAMES.find((g) => g.id === s.bench!.game) ?? GAMES[0], s.bench.res, s.bench.preset) : null;
        return r ? [r.cpuUsage / 100, r.gpuUsage / 100] : [0.5, 0.9];
      }
      case 'stress':
      case 'stability':
        return [1, 1];
    }
  }
  switch (s.power) {
    case 'post':
    case 'error':
    case 'noboot':
      return [0.25, 0.05];
    case 'bios':
      return [0.12, 0.04];
    case 'installing':
      return [0.35, 0.06];
    case 'os':
      return [0.06, 0.04];
    default:
      return [0, 0];
  }
}

function startTick() {
  if (tickHandle) return;
  lastTick = performance.now();
  tickHandle = window.setInterval(tick, 200);
}

function stopTick() {
  clearInterval(tickHandle);
  tickHandle = 0;
}

function tick() {
  const s = getGame();
  const now = performance.now();
  const dt = Math.min(0.5, (now - lastTick) / 1000);
  lastTick = now;
  if (s.power === 'off' || !thermal) {
    // cool down visual temps after shutdown
    if (s.readings) setGame({ readings: null });
    pushLive();
    stopTick();
    return;
  }
  thermal.setBuild(s.build);
  thermal.ambient = s.settings.ambient;
  const speed = benchState?.speed ?? 1;
  const [cl, gl] = loads();
  let r: ThermalReadings | null = null;
  // sub-step for stability when time is accelerated
  const n = Math.ceil(speed);
  for (let i = 0; i < n; i++) r = thermal.step((dt * speed) / n, cl, gl);
  if (!r) return;
  setGame({ readings: r });
  if (benchState) benchTick(dt, r);
  pushLive();
  if (r.shutdown) {
    const psu = /PSU/.test(r.shutdown);
    if (benchState) benchState.shutdown = r.shutdown;
    finishBenchIfAny();
    powerOff(`System shut down: ${r.shutdown}`, 'error');
    audio.play('error');
    unlock(psu ? 'brownout' : 'meltdown');
  }
}

/** Build the engine's live state (fans, LEDs, temps). */
function pushLive() {
  const s = getGame();
  const e = s.engine;
  const b = s.build;
  const r = s.readings;
  const on = s.power !== 'off';
  const fansConnected: Record<string, boolean> = {};
  for (const k of Object.keys(b.fans)) fansConnected[k] = isConnected(b, `fan-${k}`);
  let ledStage: string | null = null;
  if (s.power === 'post') ledStage = ['CPU', 'DRAM', 'VGA', 'BOOT'][postAnim] ?? null;
  else if (s.power === 'error' || s.power === 'noboot') ledStage = s.post?.haltAt ?? null;
  const live: LiveState = {
    powered: on,
    caseFanPct: r?.caseFanPct ?? (on ? 0.4 : 0),
    cpuFanPct: r?.cpuFanPct ?? (on ? 0.4 : 0),
    gpuFanPct: r?.gpuFanPct ?? 0,
    pump: on && isConnected(b, 'pump'),
    fansConnected,
    cpuFanConnected: isConnected(b, 'cpu-fan'),
    argb: { fans: isConnected(b, 'argb-fans'), cooler: isConnected(b, 'argb-cooler'), case: isConnected(b, 'argb-case') },
    ledStage,
    cpuTemp: r?.cpuTemp ?? s.settings.ambient,
    gpuTemp: r?.gpuTemp ?? s.settings.ambient,
    caseTemp: r?.caseTemp ?? s.settings.ambient,
    beat: 0,
  };
  e?.setLive(live, b);
  const fanAvg = on ? Math.max(live.caseFanPct, live.cpuFanPct, live.gpuFanPct) : 0;
  audio.setFans(on, fanAvg, e ? { x: 0, y: 1, z: 0 } : undefined);
  audio.setPump(live.pump);
}

// ------------------------------------------------------------------ screen

let screenState: ScreenState = { mode: 'off' };
function setScreen(st: ScreenState) {
  screenState = { ...st, accent: getGame().settings.accent };
  getGame().engine?.setScreen(screenState);
}

// ------------------------------------------------------------------ benchmarks

const BENCH_TIME: Record<BenchKind, { dur: number; speed: number }> = {
  cpu: { dur: 8, speed: 3 },
  gpu: { dur: 8, speed: 3 },
  ram: { dur: 3, speed: 1 },
  ssd: { dur: 4, speed: 1 },
  gaming: { dur: 10, speed: 3 },
  stress: { dur: 15, speed: 8 },
  stability: { dur: 12, speed: 10 },
};

export function startBench(kind: BenchKind, game = 'frontier', res: Resolution = '1440p', preset: Preset = 'high') {
  const s = getGame();
  if (s.power !== 'os') {
    toast('Boot the PC into the operating system first (power button in the toolbar).', 'warn');
    return;
  }
  if (benchState) return;
  const p = resolve(s.build);
  if (kind === 'ssd' && !storageBench(s.build).length) return toast('No storage devices to test.', 'warn');
  if ((kind === 'gaming' || kind === 'gpu') && !p.gpu && !p.cpu?.specs.igpu) return toast('No graphics device.', 'warn');
  const t = BENCH_TIME[kind];
  benchState = { kind, t: 0, dur: t.dur, speed: t.speed, readings: [], shutdown: null };
  setGame({ bench: { kind, progress: 0, game, res, preset, samples: [] } });
  audio.play('click');
}

export function cancelBench() {
  if (!benchState) return;
  benchState = null;
  setGame({ bench: null });
  osScreen();
  toast('Benchmark cancelled.', 'info');
}

function benchTick(dt: number, r: ThermalReadings) {
  const bs = benchState!;
  const s = getGame();
  const bench = s.bench!;
  bs.t += dt;
  bs.readings.push(r);
  const throttle = { cpu: r.cpuThrottle, gpu: r.gpuThrottle };
  let fps = 0;
  let cpuU = 100;
  let gpuU = 5;
  if (bs.kind === 'gaming') {
    const g = simulateGame(s.build, GAMES.find((x) => x.id === bench.game) ?? GAMES[0], bench.res, bench.preset, throttle);
    if (g) {
      // frame-time noise + occasional dips around the 1% low
      const dip = Math.random() < 0.04 ? g.low1 / g.avg : 1;
      fps = g.avg * (0.95 + Math.random() * 0.1) * dip;
      cpuU = g.cpuUsage;
      gpuU = g.gpuUsage;
    }
    setScreen({ mode: 'bench', fps, title: `${GAMES.find((x) => x.id === bench.game)?.name} · ${bench.res} ${bench.preset}` });
  } else {
    if (bs.kind === 'gpu' || bs.kind === 'stress' || bs.kind === 'stability') gpuU = 99;
    if (bs.kind === 'gpu') cpuU = 28;
    if (bs.kind === 'ram' || bs.kind === 'ssd') cpuU = 40;
    setScreen({ mode: 'bench', fps: 0, title: `${bs.kind.toUpperCase()} test running… ${Math.round((bs.t / bs.dur) * 100)}%` });
  }
  const sample = { t: bs.t, fps, cpuT: r.cpuTemp, gpuT: r.gpuTemp, cpuP: r.cpuPower, gpuP: r.gpuPower, cpuU, gpuU };
  setGame({ bench: { ...bench, progress: Math.min(1, bs.t / bs.dur), samples: [...bench.samples, sample].slice(-200) } });
  if (bs.t >= bs.dur) finishBenchIfAny();
}

function finishBenchIfAny() {
  const bs = benchState;
  if (!bs) return;
  benchState = null;
  const s = getGame();
  const b = s.build;
  const bench = s.bench;
  const rs = bs.readings;
  const max = (f: (r: ThermalReadings) => number) => (rs.length ? Math.max(...rs.map(f)) : 0);
  const avg = (f: (r: ThermalReadings) => number) => (rs.length ? rs.reduce((a, r) => a + f(r), 0) / rs.length : 0);
  const thrCpu = avg((r) => r.cpuThrottle) || 1;
  const thrGpu = avg((r) => r.gpuThrottle) || 1;
  const p = resolve(b);
  const rows: BenchResult['rows'] = [];
  let title = '';
  let verdict: string | undefined;
  const tempRows = () => {
    rows.push({ label: 'CPU temperature (max)', value: `${max((r) => r.cpuTemp).toFixed(0)} °C` });
    rows.push({ label: 'GPU temperature (max)', value: `${max((r) => r.gpuTemp).toFixed(0)} °C` });
    rows.push({ label: 'CPU package power (avg)', value: `${avg((r) => r.cpuPower).toFixed(0)} W` });
    rows.push({ label: 'GPU board power (avg)', value: `${avg((r) => r.gpuPower).toFixed(0)} W` });
    rows.push({ label: 'Noise (max)', value: `${max((r) => r.noiseDb).toFixed(0)} dB(A)` });
  };
  switch (bs.kind) {
    case 'cpu': {
      const cs = p.cpu ? cpuScores(p.cpu, memoryConfig(b), thrCpu) : null;
      title = `CPU benchmark – ${p.cpu?.name}`;
      rows.push({ label: 'Multi-core score', value: `${cs?.multi.toLocaleString() ?? 0} pts` });
      rows.push({ label: 'Single-core score', value: `${cs?.single.toLocaleString() ?? 0} pts` });
      rows.push({ label: 'Throttling', value: thrCpu < 0.995 ? `${((1 - thrCpu) * 100).toFixed(1)}% performance lost` : 'none' });
      tempRows();
      break;
    }
    case 'gpu': {
      title = `GPU benchmark – ${p.gpu?.name ?? p.cpu?.specs.igpu}`;
      rows.push({ label: 'Graphics score', value: `${gpuScore(b, thrGpu).toLocaleString()} pts` });
      rows.push({ label: 'Throttling', value: thrGpu < 0.995 ? `${((1 - thrGpu) * 100).toFixed(1)}% performance lost` : 'none' });
      tempRows();
      break;
    }
    case 'ram': {
      const r = ramBench(b);
      const m = memoryConfig(b);
      title = 'Memory benchmark';
      rows.push({ label: 'Configuration', value: m ? `${m.capacity} GB ${m.type}-${m.speed} CL${m.cas}, ${m.channels}-channel` : '-' });
      rows.push({ label: 'Read bandwidth', value: `${r?.bandwidth.toFixed(1)} GB/s` });
      rows.push({ label: 'Latency', value: `${r?.latency.toFixed(1)} ns` });
      if (m && !b.bios.xmp && (m.rated ?? 0) > m.speed) verdict = `XMP/EXPO is disabled: memory runs at ${m.speed} instead of ${m.rated} MT/s. Enable it in the BIOS.`;
      break;
    }
    case 'ssd': {
      title = 'Storage benchmark';
      for (const d of storageBench(b)) {
        rows.push({ label: `${d.name} – sequential read / write`, value: `${d.seqRead.toLocaleString()} / ${d.seqWrite.toLocaleString()} MB/s` });
        rows.push({ label: `${d.name} – 4K random read / write`, value: `${d.rand4kRead} / ${d.rand4kWrite} MB/s` });
      }
      break;
    }
    case 'gaming': {
      const g = bench ? simulateGame(b, GAMES.find((x) => x.id === bench.game) ?? GAMES[0], bench.res, bench.preset, { cpu: thrCpu, gpu: thrGpu }) : null;
      title = `${g?.game.name} – ${bench?.res} ${bench?.preset}`;
      if (g) {
        rows.push({ label: 'Average FPS', value: g.avg.toFixed(0) });
        rows.push({ label: '1% low FPS', value: g.low1.toFixed(0) });
        rows.push({ label: 'CPU usage', value: `${g.cpuUsage.toFixed(0)}%` });
        rows.push({ label: 'GPU usage', value: `${g.gpuUsage.toFixed(0)}%` });
        rows.push({ label: 'VRAM', value: `${g.vramUsed.toFixed(1)} / ${g.vramTotal} GB` });
        rows.push({ label: 'Limited by', value: g.bottleneck });
        tempRows();
        rows.push({ label: 'Wall power (system)', value: `${wallPower(b, estimatePower(b, g.cpuUsage / 100, g.gpuUsage / 100).total).toFixed(0)} W` });
        unlock('benchmarker');
        if (bench?.res === '4K' && bench.preset === 'ultra' && g.avg >= 60) unlock('fps-4k60');
        if (max((r) => r.noiseDb) < 30) unlock('whisper');
        verdict =
          g.bottleneck === 'CPU'
            ? 'CPU-limited: a faster CPU (or one with more cache) would raise FPS. The GPU has headroom.'
            : g.bottleneck === 'VRAM'
              ? 'Out of video memory: lower texture quality / resolution or use a GPU with more VRAM.'
              : g.bottleneck === 'GPU'
                ? 'GPU-limited – typical for high resolutions. A faster graphics card raises FPS.'
                : 'Well balanced CPU / GPU pairing.';
      }
      break;
    }
    case 'stress':
    case 'stability': {
      title = bs.kind === 'stress' ? 'Full-system stress test (simulated 2 min)' : 'Stability test (simulated 2 min)';
      tempRows();
      const peak = max((r) => r.cpuPower + r.gpuPower);
      rows.push({ label: 'Peak CPU + GPU power', value: `${peak.toFixed(0)} W` });
      rows.push({ label: 'CPU throttling', value: rs.some((r) => r.cpuThrottling) ? `yes (−${((1 - thrCpu) * 100).toFixed(1)}%)` : 'no' });
      rows.push({ label: 'GPU throttling', value: rs.some((r) => r.gpuThrottling) ? `yes (−${((1 - thrGpu) * 100).toFixed(1)}%)` : 'no' });
      const problems: string[] = [];
      if (bs.shutdown) problems.push(bs.shutdown);
      if (rs.some((r) => r.cpuThrottling)) problems.push('CPU thermal throttling');
      if (rs.some((r) => r.gpuThrottling)) problems.push('GPU thermal throttling');
      if (bs.kind === 'stability') {
        for (const i of checkBuild(b)) if (i.level === 'error' || ['psu-headroom', 'mixed-ram', 'cooler-weak'].includes(i.code)) problems.push(i.message);
        if (s.post?.memTrainingFailed) problems.push('Memory training failed at XMP speed');
      }
      verdict = problems.length ? `FAIL – ${problems.join('; ')}` : 'PASS – no errors, no throttling.';
      rows.push({ label: 'Result', value: problems.length ? 'FAIL' : 'PASS' });
      if (bs.kind === 'stress' && !bs.shutdown && max((r) => r.cpuTemp) < 70) unlock('cool-runner');
      break;
    }
  }
  const res: BenchResult = { id: `r${Date.now()}`, kind: bs.kind, at: Date.now(), build: b.name, title, rows, verdict };
  setGame({ bench: null, lastBench: res });
  useGame.setState((st) => ({ profile: { ...st.profile, benchHistory: [res, ...st.profile.benchHistory].slice(0, 40), updatedAt: Date.now() } }));
  actions.stat('benches');
  addXp(15);
  audio.play('notify');
  if (getGame().power === 'os') osScreen();
}

// ------------------------------------------------------------------ auto assembly

export function isAssembling() {
  return assembling;
}

/** Animated assembly: each step is applied with a short delay (Auto mode / Quick Build). */
export function autoAssemble(parts: string[], onDone?: () => void) {
  const s = getGame();
  if (assembling) return;
  if (s.power !== 'off') {
    toast('Shut down the PC first.', 'warn');
    return;
  }
  // career: every part must be owned
  if (s.mode === 'career') {
    const missing = parts.filter((id) => (s.profile.career?.inventory[id] ?? 0) <= 0);
    if (missing.length) {
      toast(`Missing parts in inventory: ${missing.map((m) => catalog.get(m)?.name ?? m).join(', ')}`, 'warn');
      return;
    }
  }
  let steps: Step[];
  try {
    steps = planAutoAssembly(s.build, parts);
  } catch (e) {
    toast((e as Error).message, 'error');
    return;
  }
  assembling = true;
  let i = 0;
  const delay = s.settings.reduceMotion ? 60 : 260;
  const next = () => {
    if (i >= steps.length || getGame().power !== 'off') {
      assembling = false;
      useGame.setState({});
      onDone?.();
      return;
    }
    const st = steps[i++];
    try {
      actions.setBuild(applyStep(getGame().build, st), i === 1);
      audio.play(st.kind === 'install' ? 'place' : st.kind === 'screws' ? 'screw' : st.kind === 'cable' ? 'connect' : 'click');
      if (st.kind === 'install') {
        actions.stat('installs');
        unlock('first-install');
      }
      if (st.kind === 'flash') unlock('flash');
    } catch {
      /* skip steps that became invalid */
    }
    later(next, st.kind === 'install' ? delay * 2 : delay);
  };
  useGame.setState({});
  next();
}

/** Finish the current build: paste, screws, cables, panel (Auto assist). */
export function finishAssembly() {
  autoAssemble([]);
}

// ------------------------------------------------------------------ engine wiring

let unsub: (() => void)[] = [];

function sceneFor(screen: string): ['workshop' | 'lab' | 'studio', string] {
  const s = getGame();
  if (screen === 'bench') return ['lab', 'lab'];
  if (screen === 'showcase') return ['studio', s.showcaseStudio];
  let theme = s.settings.theme;
  const def = THEMES.find((t) => t.id === theme);
  const lvl = Math.floor(Math.sqrt(s.profile.xp / 120)) + 1;
  const showroom = !!s.profile.career?.upgrades.includes('showroom');
  if (def && lvl < def.unlockLevel && !(theme === 'luxury' && showroom)) theme = 'gaming';
  return ['workshop', theme];
}

export function attachEngine(e: Engine) {
  for (const u of unsub) u();
  unsub = [];
  setGame({ engine: e });
  const s = getGame();
  e.beatSource = (dt) => audio.beat(dt);
  const fwd = { x: 0, y: 0, z: -1 };
  e.onFrame = (cam) => {
    const d = cam.getWorldDirection(cam.position.clone());
    fwd.x = d.x;
    fwd.y = d.y;
    fwd.z = d.z;
    audio.setListener(cam.position, fwd);
  };
  const applyScene = () => {
    const st = getGame();
    const [kind, id] = sceneFor(st.screen);
    e.setScene(kind, id, st.settings.accent, st.settings.lamp);
    e.setDesk(st.profile.desk.map((x) => catalog.get(x)!).filter(Boolean));
  };
  e.setGraphics(s.settings.graphics);
  e.setFpsCap(s.settings.fpsCap);
  e.assist = s.settings.assist;
  applyScene();
  e.syncBuild(s.build);
  e.setRgb(s.build.rgb);
  e.setScreen(screenState);
  pushLive();
  unsub.push(
    useGame.subscribe((st, prev) => {
      if (st.build !== prev.build) {
        e.syncBuild(st.build);
        e.setRgb(st.build.rgb);
        pushLive();
        if (st.power === 'bios') biosScreen();
      }
      if (st.settings !== prev.settings) {
        if (st.settings.graphics !== prev.settings.graphics) e.setGraphics(st.settings.graphics);
        if (st.settings.fpsCap !== prev.settings.fpsCap) e.setFpsCap(st.settings.fpsCap);
        e.assist = st.settings.assist;
      }
      if (
        st.screen !== prev.screen ||
        st.showcaseStudio !== prev.showcaseStudio ||
        st.settings.theme !== prev.settings.theme ||
        st.settings.accent !== prev.settings.accent ||
        st.settings.lamp !== prev.settings.lamp ||
        st.profile.desk !== prev.profile.desk
      )
        applyScene();
      if (st.airflowViz !== prev.airflowViz) e.setAirflowVisible(st.airflowViz);
      if (st.thermalCam !== prev.thermalCam) e.setThermalCamera(st.thermalCam);
    }),
  );
}

export function detachEngine() {
  for (const u of unsub) u();
  unsub = [];
  setGame({ engine: null });
}

// ------------------------------------------------------------------ persistence & boot

let saveTimer = 0;
let lastSavedProfile: Profile | null = null;

async function flushSave() {
  const s = getGame();
  if (!s.ready || s.profile === lastSavedProfile) return;
  lastSavedProfile = s.profile;
  try {
    await saveLocal('profile', s.profile);
    setGame({ saveStatus: `Saved ${new Date().toLocaleTimeString()}` });
  } catch (e) {
    setGame({ saveStatus: 'Save failed: ' + (e as Error).message });
  }
}

export async function initGame() {
  const dev = detectDevice();
  const stored = await getSetting<Settings>('settings');
  const settings: Settings = { ...defaultSettings(), graphics: defaultPreset(dev), fpsCap: dev.cls === 'phone' ? 30 : 60, ...(stored ?? {}) };
  if (!stored && dev.cls !== 'desktop') settings.assist = 'assisted';
  const res = await loadLocal<Profile>('profile');
  const profile = sanitizeProfile(res.data);
  for (const raw of profile.imported) catalog.importJson(JSON.stringify(raw));
  lastSavedProfile = profile;
  setGame({ settings, profile, build: profile.sandbox, ready: true });
  audio.setMix(settings.mix);
  if (res.source === 'backup') toast('The main save was damaged – progress restored from the automatic backup.', 'warn');
  else if (res.corrupted) toast('The save file was damaged and could not be recovered. A new profile was created.', 'error');

  useGame.subscribe((st, prev) => {
    if (st.profile !== prev.profile) {
      clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => void flushSave(), 1200);
    }
    if (st.settings !== prev.settings) void putSetting('settings', st.settings);
  });
  // play-time counter
  window.setInterval(() => {
    if (!document.hidden && getGame().screen !== 'menu') actions.stat('playSeconds', 30);
  }, 30000);
  const flush = () => void flushSave();
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.hidden && flush());
}

export function saveNow() {
  lastSavedProfile = null;
  return flushSave();
}

export function resetProfileData() {
  actions.replaceProfile(sanitizeProfile(null));
  void saveNow();
}
