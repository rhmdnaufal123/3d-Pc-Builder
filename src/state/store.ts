import { create } from 'zustand';
import { buildCost, buildItems, buildUsage, cloneBuild, newBuild, openKitModules, resolve, type Build, type FanDirection, type FanProfile, type PasteState, type RgbMode, type RgbSettings } from '../core/build';
import { connectCable, driveScrew, firstFreeSlot, install, remove, setPaste, updateCable, validSlots } from '../core/assembly';
import { canInstall } from '../core/compatibility';
import { cableManagementScore, requiredCables } from '../core/cables';
import { catalog, formatPrice } from '../data/catalog';
import type { HardwareItem } from '../types/hardware';
import { ACHIEVEMENTS } from '../game/achievements';
import { dailyDeals, evaluateDelivery, generateOrders, levelFromXp, maxTier, newCareer, priceFor, restock, UPGRADES, type CareerState, type DeliveryResult, type Order } from '../game/career';
import { CHALLENGES, dailyChallenge, evaluateChallenge, type ChallengeResult } from '../game/challenges';
import { audio, type Mix, type Sfx } from '../audio/audio';
import type { GraphicsPreset } from '../platform/device';
import type { ThemeId, StudioId } from '../engine/environment';
import type { ThermalReadings } from '../core/thermal';
import type { PostResult } from '../core/bios';
import type { Preset, Resolution } from '../core/performance';
import type { Engine } from '../engine/Engine';

export type Screen = 'menu' | 'workshop' | 'store' | 'bench' | 'showcase' | 'career' | 'challenges' | 'settings' | 'achievements';
export type Mode = 'sandbox' | 'career' | 'challenge';
export type AssistMode = 'manual' | 'assisted' | 'auto';
export type PowerState = 'off' | 'post' | 'error' | 'noboot' | 'bios' | 'installing' | 'os';
export type LayoutMode = 'auto' | 'desktop' | 'tablet' | 'phone';
export type BenchKind = 'cpu' | 'gpu' | 'ram' | 'ssd' | 'gaming' | 'stress' | 'stability';

export interface Settings {
  graphics: GraphicsPreset;
  fpsCap: number; // 0 = uncapped (vsync)
  mix: Mix;
  accent: string;
  theme: ThemeId;
  lamp: number;
  ambient: number; // room temperature °C
  layout: LayoutMode;
  assist: AssistMode;
  showFps: boolean;
  reduceMotion: boolean;
  uiScale: number;
}

export interface BenchResult {
  id: string;
  kind: BenchKind;
  at: number;
  build: string;
  title: string;
  rows: { label: string; value: string }[];
  verdict?: string;
}

export interface Stats {
  installs: number;
  posts: number;
  boots: number;
  benches: number;
  screenshots: number;
  playSeconds: number;
}

export interface Profile {
  version: 1;
  xp: number;
  achievements: string[];
  rgbModesUsed: string[];
  stats: Stats;
  sandbox: Build;
  savedBuilds: Build[];
  career: CareerState | null;
  careerBuild: Build | null;
  challengeId: string | null;
  challengeBuild: Build | null;
  challengeBest: Record<string, { score: number; stars: number }>;
  dailyDone: string | null;
  desk: string[];
  imported: unknown[];
  benchHistory: BenchResult[];
  updatedAt: number;
}

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'success' | 'warn' | 'error';
}

export type Dialog =
  | { kind: 'delivery'; order: Order; result: DeliveryResult }
  | { kind: 'challenge'; title: string; result: ChallengeResult; daily: boolean }
  | { kind: 'confirm'; title: string; text: string; yes: string; onYes: () => void }
  | null;

export type Selection = { kind: 'slot'; slot: string } | { kind: 'item'; itemId: string } | null;

export interface BenchRun {
  kind: BenchKind;
  progress: number;
  game: string;
  res: Resolution;
  preset: Preset;
  samples: { t: number; fps: number; cpuT: number; gpuT: number; cpuP: number; gpuP: number; cpuU: number; gpuU: number }[];
}

export function defaultSettings(): Settings {
  return {
    graphics: 'high',
    fpsCap: 60,
    mix: { master: 0.8, music: 0.35, sfx: 0.8, ambient: 0.4 },
    accent: '#6c5cff',
    theme: 'gaming',
    lamp: 1,
    ambient: 25,
    layout: 'auto',
    assist: 'assisted',
    showFps: false,
    reduceMotion: false,
    uiScale: 1,
  };
}

export function newProfile(): Profile {
  return {
    version: 1,
    xp: 0,
    achievements: [],
    rgbModesUsed: [],
    stats: { installs: 0, posts: 0, boots: 0, benches: 0, screenshots: 0, playSeconds: 0 },
    sandbox: newBuild('Sandbox Build'),
    savedBuilds: [],
    career: null,
    careerBuild: null,
    challengeId: null,
    challengeBuild: null,
    challengeBest: {},
    dailyDone: null,
    desk: ['lg-ultragear-27gr95qe', 'logitech-g-pro-x-tkl', 'logitech-g-pro-x-superlight-2'],
    imported: [],
    benchHistory: [],
    updatedAt: Date.now(),
  };
}

/** Repair / migrate a loaded profile so missing fields never crash the game. */
export function sanitizeProfile(p: Partial<Profile> | null): Profile {
  const base = newProfile();
  if (!p || typeof p !== 'object') return base;
  const out = { ...base, ...p, stats: { ...base.stats, ...(p.stats ?? {}) } } as Profile;
  const fixBuild = (b: Build | null | undefined): Build | null => {
    if (!b || typeof b !== 'object') return null;
    const nb = newBuild(b.name);
    const m = { ...nb, ...b, bios: { ...nb.bios, ...(b.bios ?? {}) }, rgb: { ...nb.rgb, ...(b.rgb ?? {}), zones: { ...nb.rgb.zones, ...(b.rgb?.zones ?? {}) } } } as Build;
    // drop references to parts that no longer exist in the catalog
    for (const k of ['caseId', 'motherboardId', 'cpuId', 'coolerId', 'gpuId', 'expansionId', 'psuId'] as const) if (m[k] && !catalog.get(m[k])) delete m[k];
    m.ram = (m.ram ?? []).map((x) => (x && catalog.get(x) ? x : null));
    m.m2 = (m.m2 ?? []).map((x) => (x && catalog.get(x) ? x : null));
    m.bays = (m.bays ?? []).map((x) => (x && catalog.get(x) ? x : null));
    for (const [k, f] of Object.entries(m.fans ?? {})) if (!catalog.get(f.itemId)) delete m.fans[k];
    return m;
  };
  out.sandbox = fixBuild(out.sandbox) ?? base.sandbox;
  out.careerBuild = fixBuild(out.careerBuild);
  out.challengeBuild = fixBuild(out.challengeBuild);
  out.savedBuilds = (out.savedBuilds ?? []).map(fixBuild).filter(Boolean) as Build[];
  if (!Array.isArray(out.achievements)) out.achievements = [];
  if (!Array.isArray(out.benchHistory)) out.benchHistory = [];
  return out;
}

interface State {
  ready: boolean;
  screen: Screen;
  mode: Mode;
  settings: Settings;
  profile: Profile;
  build: Build;
  past: Build[];
  future: Build[];
  selection: Selection;
  toasts: Toast[];
  dialog: Dialog;
  power: PowerState;
  post: PostResult | null;
  readings: ThermalReadings | null;
  installProgress: number;
  bench: BenchRun | null;
  lastBench: BenchResult | null;
  cart: Record<string, number>;
  compare: string[];
  airflowViz: boolean;
  thermalCam: boolean;
  showcaseStudio: StudioId;
  saveStatus: string;
  engine: Engine | null;
}

let toastId = 1;

export const useGame = create<State>(() => ({
  ready: false,
  screen: 'menu',
  mode: 'sandbox',
  settings: defaultSettings(),
  profile: newProfile(),
  build: newBuild('Sandbox Build'),
  past: [],
  future: [],
  selection: null,
  toasts: [],
  dialog: null,
  power: 'off',
  post: null,
  readings: null,
  installProgress: 0,
  bench: null,
  lastBench: null,
  cart: {},
  compare: [],
  airflowViz: false,
  thermalCam: false,
  showcaseStudio: 'dark',
  saveStatus: '',
  engine: null,
}));

const get = useGame.getState;
const set = useGame.setState;

// ---------------------------------------------------------------- utilities

export function toast(text: string, kind: Toast['kind'] = 'info') {
  const t = { id: toastId++, text, kind };
  set((s) => ({ toasts: [...s.toasts.slice(-4), t] }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), kind === 'error' ? 6500 : 4200);
}

export function sfx(s: Sfx) {
  audio.play(s);
}

export function level(): number {
  return levelFromXp(get().profile.xp);
}

function patchProfile(fn: (p: Profile) => Partial<Profile>) {
  set((s) => ({ profile: { ...s.profile, ...fn(s.profile), updatedAt: Date.now() } }));
}

export function addXp(n: number) {
  const before = level();
  patchProfile((p) => ({ xp: p.xp + n }));
  const after = level();
  if (after > before) {
    sfx('unlock');
    toast(`Level up! You are now level ${after}.`, 'success');
  }
}

export function unlock(id: string) {
  const p = get().profile;
  if (p.achievements.includes(id)) return;
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) return;
  patchProfile((pp) => ({ achievements: [...pp.achievements, id] }));
  sfx('unlock');
  toast(`${a.icon} Achievement: ${a.title} (+${a.xp} XP)`, 'success');
  addXp(a.xp);
}

/** Whether the player has a career upgrade (tools are always available outside career). */
export function hasTool(id: string): boolean {
  const s = get();
  if (s.mode !== 'career') return true;
  return !!s.profile.career?.upgrades.includes(id);
}

// ---------------------------------------------------------------- inventory

/** Units of an item the player can still install into the current build. */
export function available(itemId: string): number {
  const s = get();
  if (s.mode !== 'career') return Infinity;
  const owned = s.profile.career?.inventory[itemId] ?? 0;
  const used = buildUsage(s.build).get(itemId) ?? 0;
  const open = openKitModules(s.build).get(itemId) ?? 0;
  return Math.max(0, owned - used) + open;
}

export function inventoryItems(): HardwareItem[] {
  const s = get();
  if (s.mode !== 'career') return catalog.all();
  const inv = s.profile.career?.inventory ?? {};
  const ids = new Set(Object.keys(inv).filter((k) => inv[k] > 0));
  for (const k of openKitModules(s.build).keys()) ids.add(k);
  return [...ids].map((id) => catalog.get(id)!).filter(Boolean);
}

// ---------------------------------------------------------------- build edits

const PHYSICAL_WHILE_ON = 'Shut down the PC before changing hardware – hot-plugging components can damage them.';

function commit(b: Build, opts: { undo?: boolean } = {}) {
  const s = get();
  const past = opts.undo === false ? s.past : [...s.past.slice(-40), s.build];
  set({ build: b, past, future: [] });
  storeBuild(b);
  checkBuildAchievements(b);
}

function storeBuild(b: Build) {
  const m = get().mode;
  if (m === 'sandbox') patchProfile(() => ({ sandbox: b }));
  else if (m === 'career') patchProfile(() => ({ careerBuild: b }));
  else patchProfile(() => ({ challengeBuild: b }));
}

function checkBuildAchievements(b: Build) {
  if (buildCost(b) > 5000 && resolve(b).mb) unlock('big-build');
  const cs = cableManagementScore(b);
  if (cs.total >= 6 && cs.connected === cs.total && cs.score >= 90) unlock('cable-master');
}

function guardPower(): boolean {
  if (get().power !== 'off') {
    toast(PHYSICAL_WHILE_ON, 'warn');
    sfx('error');
    return false;
  }
  return true;
}

export const actions = {
  undo() {
    const s = get();
    if (!s.past.length || !guardPower()) return;
    const prev = s.past[s.past.length - 1];
    set({ build: prev, past: s.past.slice(0, -1), future: [s.build, ...s.future] });
    storeBuild(prev);
    sfx('click');
  },
  redo() {
    const s = get();
    if (!s.future.length || !guardPower()) return;
    const next = s.future[0];
    set({ build: next, future: s.future.slice(1), past: [...s.past, s.build] });
    storeBuild(next);
    sfx('click');
  },

  /** Install an item in a specific slot (or the first valid slot). Returns the slot or null. */
  installItem(itemId: string, slot?: string): string | null {
    if (!guardPower()) return null;
    const s = get();
    const item = catalog.get(itemId);
    if (!item) return null;
    if (available(itemId) <= 0) {
      toast(`You don't own a spare ${item.name}. Buy one in the store.`, 'warn');
      sfx('error');
      return null;
    }
    const target = slot ?? firstFreeSlot(s.build, item);
    if (!target) {
      const reason = canInstall(s.build, (validSlots(s.build, item)[0] ?? item.category) as string, item).reason;
      toast(`Can't install ${item.name}: ${explainNoSlot(item) ?? reason ?? 'no free compatible slot.'}`, 'warn');
      sfx('error');
      return null;
    }
    try {
      let b = install(s.build, target, itemId);
      if (s.settings.assist === 'auto') b = driveScrew(b, target, true);
      commit(b);
      sfx('place');
      patchProfile((p) => ({ stats: { ...p.stats, installs: p.stats.installs + 1 } }));
      unlock('first-install');
      set({ selection: { kind: 'slot', slot: target } });
      return target;
    } catch (e) {
      toast((e as Error).message, 'warn');
      sfx('error');
      return null;
    }
  },

  removeSlot(slot: string) {
    if (!guardPower()) return;
    try {
      const b = remove(get().build, slot);
      commit(b);
      sfx('remove');
      set({ selection: null });
    } catch (e) {
      toast((e as Error).message, 'warn');
      sfx('error');
    }
  },

  screw(slot: string, all = false) {
    if (!guardPower()) return;
    const useAll = all && hasTool('electric-screwdriver');
    if (all && !useAll) toast('Tip: the Electric Screwdriver upgrade drives all screws at once.', 'info');
    commit(driveScrew(get().build, slot, useAll));
    sfx('screw');
  },

  paste(p: PasteState) {
    if (!guardPower()) return;
    commit(setPaste(get().build, p));
    sfx('click');
    if (p === 'pea' || p === 'x') unlock('paste-pro');
    if (p === 'excess') toast('Too much paste! It squeezes out over the socket edges – clean it and re-apply.', 'warn');
    if (p === 'none') toast('Paste cleaned off the CPU.', 'info');
  },

  connect(id: string, routed = false) {
    if (!guardPower()) return;
    commit(connectCable(get().build, id, { routed, tied: false }));
    sfx('connect');
  },

  cable(id: string, patch: Partial<Build['cables'][string]>) {
    if (patch.connected === false && !guardPower()) return;
    commit(updateCable(get().build, id, patch));
    sfx(patch.connected === false ? 'remove' : 'click');
  },

  connectAll(routed: boolean) {
    if (!guardPower()) return;
    let b = get().build;
    for (const c of requiredCables(b)) {
      const st = b.cables[c.id];
      if (!st?.connected) b = connectCable(b, c.id, { routed, tied: routed });
      else if (routed && (!st.routed || !st.tied)) b = updateCable(b, c.id, { routed: true, tied: true, slack: 0.2 });
    }
    commit(b);
    sfx('connect');
  },

  panel(on: boolean) {
    const b = cloneBuild(get().build);
    if (!b.caseId) return;
    b.panelOn = on;
    commit(b);
    sfx(on ? 'snap' : 'whoosh');
  },

  fanDirection(slot: string, dir: FanDirection) {
    if (!guardPower()) return;
    const b = cloneBuild(get().build);
    if (!b.fans[slot]) return;
    b.fans[slot].direction = dir;
    commit(b);
    sfx('click');
  },

  radiatorMount(mount: Build['radiatorMount']) {
    if (!guardPower()) return;
    const b = cloneBuild(get().build);
    b.radiatorMount = mount;
    commit(b);
    sfx('place');
  },

  bios(patch: Partial<Build['bios']>) {
    const b = cloneBuild(get().build);
    b.bios = { ...b.bios, ...patch };
    commit(b);
    sfx('click');
  },

  fanProfile(p: FanProfile) {
    actions.bios({ fanProfile: p });
  },

  flashBios() {
    if (!guardPower()) return;
    const s = get();
    const p = resolve(s.build);
    if (!p.mb) return;
    if (!p.psu || !s.build.cables.atx24?.connected) {
      toast('BIOS Flashback needs standby power: install a PSU and connect the 24-pin ATX cable.', 'warn');
      return;
    }
    if (s.build.biosFlashed) {
      toast('The BIOS is already up to date.', 'info');
      return;
    }
    const b = cloneBuild(s.build);
    b.biosFlashed = true;
    commit(b);
    sfx('notify');
    toast('BIOS Flashback complete – the board now supports the latest processors.', 'success');
    unlock('flash');
  },

  rgb(patch: Partial<RgbSettings>) {
    const b = cloneBuild(get().build);
    b.rgb = { ...b.rgb, ...patch };
    commit(b, { undo: false });
    if (patch.mode) {
      const used = new Set(get().profile.rgbModesUsed);
      used.add(patch.mode);
      patchProfile(() => ({ rgbModesUsed: [...used] }));
      if ([...used].filter((m) => (m as RgbMode) !== 'off').length >= 5) unlock('rgb-artist');
    }
  },

  rename(name: string) {
    const b = cloneBuild(get().build);
    b.name = name.slice(0, 40) || 'Untitled';
    commit(b, { undo: false });
  },

  newBuild() {
    if (!guardPower()) return;
    const s = get();
    if (s.mode === 'career' && s.profile.career?.activeOrderId) {
      toast('Finish or abandon the active order first.', 'warn');
      return;
    }
    commit(newBuild(s.mode === 'sandbox' ? 'Sandbox Build' : 'New Build'));
    set({ selection: null });
  },

  saveBuildCopy() {
    const b = cloneBuild(get().build);
    b.id = newBuild().id;
    patchProfile((p) => ({ savedBuilds: [b, ...p.savedBuilds].slice(0, 30) }));
    toast(`Saved "${b.name}" to your build library.`, 'success');
  },

  loadBuild(id: string) {
    if (!guardPower()) return;
    const s = get();
    if (s.mode !== 'sandbox') {
      toast('Saved builds can be loaded in Sandbox mode.', 'warn');
      return;
    }
    const b = s.profile.savedBuilds.find((x) => x.id === id);
    if (!b) return;
    commit(cloneBuild(b));
    toast(`Loaded "${b.name}".`, 'success');
  },

  deleteSavedBuild(id: string) {
    patchProfile((p) => ({ savedBuilds: p.savedBuilds.filter((x) => x.id !== id) }));
  },

  /** Apply an entire build (from the auto-assembler) step by step. */
  setBuild(b: Build, undo = true) {
    commit(b, { undo });
  },

  setDesk(ids: string[]) {
    patchProfile(() => ({ desk: ids }));
  },

  // ------------------------------------------------------------ UI / modes

  go(screen: Screen) {
    audio.unlock();
    set({ screen, selection: null });
    sfx('click');
  },

  select(sel: Selection) {
    set({ selection: sel });
  },

  dialog(d: Dialog) {
    set({ dialog: d });
  },

  setSettings(patch: Partial<Settings>) {
    set((s) => ({ settings: { ...s.settings, ...patch } }));
    const st = get().settings;
    if (patch.mix) audio.setMix(st.mix);
  },

  setMode(mode: Mode) {
    const s = get();
    if (s.power !== 'off') set({ power: 'off', post: null, readings: null });
    let build: Build;
    if (mode === 'sandbox') build = s.profile.sandbox;
    else if (mode === 'career') {
      if (!s.profile.career) patchProfile(() => ({ career: newCareer() }));
      build = get().profile.careerBuild ?? newBuild('Workbench');
    } else build = s.profile.challengeBuild ?? newBuild('Challenge Build');
    set({ mode, build, past: [], future: [], selection: null, cart: {} });
    storeBuild(build);
  },

  toggleAirflow() {
    set((s) => ({ airflowViz: !s.airflowViz }));
  },

  toggleThermalCam() {
    if (!hasTool('thermal-camera')) {
      toast('Buy the Thermal Camera upgrade in Career → Upgrades.', 'warn');
      return;
    }
    set((s) => ({ thermalCam: !s.thermalCam }));
  },

  // ------------------------------------------------------------ store / cart

  price(itemId: string): number {
    const s = get();
    const c = s.profile.career;
    if (s.mode === 'career' && c) return priceFor(itemId, c.day, c.seed, c.upgrades);
    return catalog.get(itemId)?.price ?? 0;
  },

  deals(): Record<string, number> {
    const c = get().profile.career;
    return c ? dailyDeals(c.day, c.seed) : dailyDeals(Math.floor(Date.now() / 864e5), 7);
  },

  stock(itemId: string): number {
    const s = get();
    if (s.mode !== 'career') return Infinity;
    return s.profile.career?.stock[itemId] ?? 0;
  },

  locked(item: HardwareItem): string | null {
    const s = get();
    if (s.mode !== 'career') return null;
    const t = maxTier(level());
    return item.tier > t ? `Unlocks at level ${(item.tier - 1) * 2 + 1}` : null;
  },

  addToCart(itemId: string, n = 1) {
    const s = get();
    const item = catalog.get(itemId);
    if (!item) return;
    const lock = actions.locked(item);
    if (lock) {
      toast(`${item.name}: ${lock}.`, 'warn');
      return;
    }
    const inCart = s.cart[itemId] ?? 0;
    if (inCart + n > actions.stock(itemId)) {
      toast(`Only ${actions.stock(itemId)} in stock.`, 'warn');
      return;
    }
    set({ cart: { ...s.cart, [itemId]: inCart + n } });
    sfx('click');
  },

  setCartQty(itemId: string, n: number) {
    const cart = { ...get().cart };
    if (n <= 0) delete cart[itemId];
    else cart[itemId] = Math.min(n, actions.stock(itemId));
    set({ cart });
  },

  cartTotal(): number {
    return Object.entries(get().cart).reduce((a, [id, n]) => a + actions.price(id) * n, 0);
  },

  /** Career: buy the cart. Sandbox/Challenge: parts are free – install them into the build. */
  checkout() {
    const s = get();
    const entries = Object.entries(s.cart);
    if (!entries.length) return;
    if (s.mode === 'career') {
      const c = s.profile.career!;
      const total = actions.cartTotal();
      if (total > c.money) {
        toast(`Not enough money: cart ${formatPrice(total)}, balance ${formatPrice(c.money)}.`, 'error');
        sfx('error');
        return;
      }
      const inventory = { ...c.inventory };
      const stock = { ...c.stock };
      for (const [id, n] of entries) {
        inventory[id] = (inventory[id] ?? 0) + n;
        stock[id] = Math.max(0, (stock[id] ?? 0) - n);
      }
      patchProfile(() => ({ career: { ...c, money: Math.round((c.money - total) * 100) / 100, inventory, stock } }));
      set({ cart: {} });
      sfx('cash');
      toast(`Purchased ${entries.reduce((a, [, n]) => a + n, 0)} item(s) for ${formatPrice(total)}. They are in your inventory.`, 'success');
    } else {
      let ok = 0;
      const failed: string[] = [];
      for (const [id, n] of entries)
        for (let i = 0; i < n; i++) {
          if (actions.installItem(id)) ok++;
          else failed.push(catalog.get(id)?.name ?? id);
        }
      set({ cart: {} });
      if (ok) toast(`Installed ${ok} part(s) into "${get().build.name}".`, 'success');
      if (failed.length) toast(`Could not place: ${[...new Set(failed)].join(', ')}.`, 'warn');
    }
  },

  sell(itemId: string) {
    const s = get();
    const c = s.profile.career;
    if (s.mode !== 'career' || !c) return;
    if (available(itemId) <= 0 || (c.inventory[itemId] ?? 0) <= 0) return;
    const item = catalog.get(itemId)!;
    const value = Math.round(item.price * 0.6);
    patchProfile(() => ({ career: { ...c, money: c.money + value, inventory: { ...c.inventory, [itemId]: c.inventory[itemId] - 1 } } }));
    sfx('cash');
    toast(`Sold ${item.name} for ${formatPrice(value)} (60% resale value).`, 'info');
  },

  toggleCompare(itemId: string) {
    const c = get().compare;
    if (c.includes(itemId)) set({ compare: c.filter((x) => x !== itemId) });
    else if (c.length >= 4) toast('Compare up to 4 items.', 'warn');
    else set({ compare: [...c, itemId] });
  },

  // ------------------------------------------------------------ career

  newCareer() {
    patchProfile(() => ({ career: newCareer(), careerBuild: newBuild('Workbench') }));
    if (get().mode === 'career') set({ build: get().profile.careerBuild!, past: [], future: [] });
    toast('New career started. Good luck with the shop!', 'success');
  },

  acceptOrder(id: string) {
    const c = get().profile.career;
    if (!c) return;
    if (c.activeOrderId) {
      toast('You are already working on an order.', 'warn');
      return;
    }
    const o = c.orders.find((x) => x.id === id);
    if (!o) return;
    patchProfile(() => ({ career: { ...c, activeOrderId: id, orders: c.orders.map((x) => (x.id === id ? { ...x, status: 'accepted' } : x)) } }));
    if (get().mode !== 'career') actions.setMode('career');
    if (!guardPower()) return;
    commit(newBuild(`${o.customer} – ${o.title}`));
    sfx('notify');
    toast(`Order accepted: ${o.title} for ${o.customer}. Budget ${formatPrice(o.budget)}.`, 'success');
  },

  abandonOrder() {
    const c = get().profile.career;
    if (!c?.activeOrderId) return;
    patchProfile(() => ({
      career: { ...c, activeOrderId: null, failed: c.failed + 1, reputation: Math.max(0, c.reputation - 4), orders: c.orders.map((x) => (x.id === c.activeOrderId ? { ...x, status: 'failed' } : x)) },
    }));
    toast('Order abandoned (−4 reputation). Parts stay in your inventory.', 'warn');
  },

  deliver() {
    const s = get();
    const c = s.profile.career;
    if (!c?.activeOrderId) return;
    if (s.power !== 'off') {
      toast('Shut the PC down before packing it for delivery.', 'warn');
      return;
    }
    const order = c.orders.find((o) => o.id === c.activeOrderId)!;
    const r = evaluateDelivery(order, s.build, c.day);
    if (r.blocked) {
      toast(r.blocked, 'error');
      sfx('error');
      set({ dialog: { kind: 'delivery', order, result: r } });
      return;
    }
    // consume parts from inventory
    const inventory = { ...c.inventory };
    for (const [id, n] of buildUsage(s.build)) inventory[id] = Math.max(0, (inventory[id] ?? 0) - n);
    const next: CareerState = {
      ...c,
      money: Math.round((c.money + r.payment) * 100) / 100,
      reputation: Math.max(0, Math.min(100, c.reputation + r.repDelta)),
      inventory,
      activeOrderId: null,
      completed: c.completed + 1,
      orders: c.orders.map((o) => (o.id === order.id ? { ...o, status: 'delivered' } : o)),
      history: [{ day: c.day, title: order.title, customer: order.customer, profit: r.profit, rating: r.rating }, ...c.history].slice(0, 50),
    };
    patchProfile(() => ({ career: next }));
    commit(newBuild('Workbench'), { undo: false });
    set({ past: [], future: [], dialog: { kind: 'delivery', order, result: r } });
    sfx('cash');
    addXp(r.xp);
    unlock('first-order');
    if (r.rating >= 5) unlock('five-star');
    if (next.completed >= 10) unlock('ten-orders');
    if (next.reputation >= 80) unlock('reputation-80');
  },

  endDay() {
    const c = get().profile.career;
    if (!c) return;
    const day = c.day + 1;
    let orders = c.orders.filter((o) => o.status === 'accepted' || (o.status === 'open' && o.deadline >= day));
    const expired = c.orders.filter((o) => o.status === 'open' && o.deadline < day).length;
    const next: CareerState = { ...c, day, orders };
    next.stock = restock(next);
    const open = orders.filter((o) => o.status === 'open').length;
    if (open < 4) orders = [...orders, ...generateOrders(next, 4 - open)];
    next.orders = orders;
    // workshop rent
    const rent = 40 + c.upgrades.length * 10;
    next.money = Math.round((next.money - rent) * 100) / 100;
    patchProfile(() => ({ career: next }));
    set({ cart: {} });
    toast(`Day ${day}. Rent paid: ${formatPrice(rent)}. Store restocked${expired ? `, ${expired} order(s) expired` : ''}.`, 'info');
    sfx('notify');
  },

  buyUpgrade(id: string) {
    const c = get().profile.career;
    const u = UPGRADES.find((x) => x.id === id);
    if (!c || !u || c.upgrades.includes(id)) return;
    if (level() < u.level) {
      toast(`Requires level ${u.level}.`, 'warn');
      return;
    }
    if (c.money < u.price) {
      toast('Not enough money.', 'error');
      return;
    }
    patchProfile(() => ({ career: { ...c, money: c.money - u.price, upgrades: [...c.upgrades, id] } }));
    sfx('cash');
    toast(`Purchased upgrade: ${u.name}.`, 'success');
  },

  // ------------------------------------------------------------ challenges

  startChallenge(id: string) {
    patchProfile(() => ({ challengeId: id, challengeBuild: newBuild(CHALLENGES.find((c) => c.id === id)?.title ?? 'Challenge') }));
    set({ mode: 'challenge', build: get().profile.challengeBuild!, past: [], future: [], power: 'off', post: null, readings: null });
    actions.go('workshop');
    toast('Challenge started – all parts are available. Submit the build from the toolbar when ready.', 'info');
  },

  submitChallenge() {
    const s = get();
    const ch = CHALLENGES.find((c) => c.id === s.profile.challengeId);
    if (!ch) return;
    if (s.power !== 'off') {
      toast('Shut the PC down before submitting.', 'warn');
      return;
    }
    const r = evaluateChallenge(ch, s.build);
    const daily = dailyChallenge();
    const isDaily = daily.challenge.id === ch.id && s.profile.dailyDone !== daily.key;
    set({ dialog: { kind: 'challenge', title: ch.title, result: r, daily: isDaily && r.passed } });
    if (!r.passed) {
      sfx('error');
      return;
    }
    const best = s.profile.challengeBest[ch.id];
    if (!best || r.score > best.score || r.stars > best.stars)
      patchProfile((p) => ({ challengeBest: { ...p.challengeBest, [ch.id]: { score: Math.max(r.score, best?.score ?? 0), stars: Math.max(r.stars, best?.stars ?? 0) } } }));
    sfx('unlock');
    addXp(60 + r.stars * 40);
    if (r.stars >= 3) unlock('challenge-3star');
    if (isDaily) {
      patchProfile(() => ({ dailyDone: daily.key }));
      addXp(daily.bonusXp);
      toast(`Daily challenge bonus: +${daily.bonusXp} XP`, 'success');
    }
  },

  // ------------------------------------------------------------ data

  importHardware(text: string): { added: string[]; errors: string[] } {
    const r = catalog.importJson(text);
    if (r.added.length) {
      try {
        const parsed = JSON.parse(text);
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        const ok = arr.filter((x: { id?: string }) => x && r.added.includes(x.id ?? ''));
        patchProfile((p) => ({ imported: [...p.imported.filter((x) => !r.added.includes((x as { id: string }).id)), ...ok] }));
      } catch {
        /* already validated */
      }
      unlock('importer');
      set({}); // re-render lists
    }
    return r;
  },

  replaceProfile(p: Profile) {
    const prof = sanitizeProfile(p);
    for (const raw of prof.imported) catalog.importJson(JSON.stringify(raw));
    set({ profile: prof, mode: 'sandbox', build: prof.sandbox, past: [], future: [], power: 'off', post: null, readings: null });
  },

  stat(k: keyof Stats, n = 1) {
    patchProfile((p) => ({ stats: { ...p.stats, [k]: p.stats[k] + n } }));
  },

  partsInBuild(): HardwareItem[] {
    return buildItems(get().build);
  },
};

function explainNoSlot(item: HardwareItem): string | null {
  const b = get().build;
  const p = resolve(b);
  if (item.category !== 'case' && !p.pcCase && !['cpu', 'memory', 'storage'].includes(item.category)) return 'install a case first.';
  if (['cpu', 'memory'].includes(item.category) && !p.mb) return 'install a motherboard first.';
  if (item.category === 'storage' && item.specs.formFactor === 'M.2 2280' && !p.mb) return 'install a motherboard first.';
  if (item.category === 'cooler' && !p.cpu) return 'install the CPU first.';
  for (const slot of [item.category === 'memory' ? 'ram-1' : item.category]) {
    const c = canInstall(b, slot, item);
    if (!c.ok && c.reason !== 'Slot is already occupied') return c.reason ?? null;
  }
  return null;
}

export { get as getGame, set as setGame, patchProfile };
