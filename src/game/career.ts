import type { Build } from '../core/build';
import { checkRequirement, describeRequirement, measure, type Requirement } from './evaluate';
import { catalog } from '../data/catalog';

export interface Order {
  id: string;
  customer: string;
  avatar: string;
  type: string;
  title: string;
  brief: string;
  budget: number; // what the customer pays for parts
  fee: number; // labour fee
  requirements: Requirement[];
  deadline: number; // day
  status: 'open' | 'accepted' | 'delivered' | 'failed';
  minReputation: number;
}

export interface CareerState {
  day: number;
  money: number;
  reputation: number; // 0..100
  xp: number;
  inventory: Record<string, number>;
  stock: Record<string, number>;
  orders: Order[];
  activeOrderId: string | null;
  completed: number;
  failed: number;
  upgrades: string[];
  history: { day: number; title: string; customer: string; profit: number; rating: number }[];
  seed: number;
}

export const UPGRADES: { id: string; name: string; price: number; level: number; description: string }[] = [
  { id: 'post-card', name: 'Diagnostic POST card', price: 150, level: 1, description: 'Shows the exact cause of POST failures instead of only the debug LED.' },
  { id: 'electric-screwdriver', name: 'Electric screwdriver', price: 120, level: 1, description: 'Drives all screws of a component with one action.' },
  { id: 'thermal-camera', name: 'Thermal camera', price: 400, level: 3, description: 'Adds a live heat overlay to components in the 3D view.' },
  { id: 'supplier-contract', name: 'Supplier contract', price: 1500, level: 4, description: '8% discount on every store purchase.' },
  { id: 'showroom', name: 'Luxury showroom', price: 2500, level: 6, description: 'Unlocks the Luxury PC Building Studio and the Luxury Showroom studio.' },
];

const FIRST = ['Andi', 'Sari', 'Budi', 'Maya', 'Rizky', 'Dewi', 'Kevin', 'Laura', 'Tomás', 'Aiko', 'Omar', 'Priya', 'Jonas', 'Nadia', 'Felix', 'Hana', 'Yusuf', 'Clara'];
const LAST = ['Pratama', 'Wijaya', 'Santoso', 'Kim', 'Novak', 'Haddad', 'Silva', 'Tanaka', 'Rahman', 'Müller', 'Lestari', 'Okafor'];
const AVATARS = ['#ff6b6b', '#4dabf7', '#51cf66', '#fcc419', '#cc5de8', '#ff922b', '#20c997', '#748ffc'];

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

interface Template {
  type: string;
  title: string;
  brief: string;
  budget: [number, number];
  fee: number;
  rep: number;
  reqs: (r: () => number) => Requirement[];
}

const TEMPLATES: Template[] = [
  { type: 'office', title: 'Home office PC', brief: 'Needs a reliable machine for spreadsheets, video calls and browsing. Integrated graphics are fine.', budget: [450, 650], fee: 60, rep: 0, reqs: () => [{ kind: 'ram', min: 16 }, { kind: 'storage', min: 480 }] },
  { type: 'esports', title: 'Esports 1080p rig', brief: 'Plays competitive shooters and wants very high frame rates on a 1080p high-refresh monitor.', budget: [800, 1100], fee: 90, rep: 0, reqs: () => [{ kind: 'fps', game: 'arena', res: '1080p', preset: 'low', min: 280 }, { kind: 'ram', min: 16 }] },
  { type: 'gaming1080', title: '1080p gaming PC', brief: 'First gaming PC for big open-world games at 1080p high settings.', budget: [850, 1200], fee: 90, rep: 0, reqs: () => [{ kind: 'fps', game: 'frontier', res: '1080p', preset: 'high', min: 70 }, { kind: 'storage', min: 1000 }] },
  { type: 'gaming1440', title: '1440p high-refresh build', brief: 'Wants smooth 1440p gaming with high settings and a clean look.', budget: [1500, 2100], fee: 140, rep: 15, reqs: () => [{ kind: 'fps', game: 'frontier', res: '1440p', preset: 'high', min: 95 }, { kind: 'ram', min: 32 }, { kind: 'cable', min: 55 }] },
  { type: 'quiet', title: 'Whisper-quiet living room PC', brief: 'Bedroom PC that must stay quiet while gaming at 1080p.', budget: [1100, 1600], fee: 130, rep: 20, reqs: () => [{ kind: 'noise', max: 33 }, { kind: 'fps', game: 'drift', res: '1080p', preset: 'high', min: 100 }] },
  { type: 'sff', title: 'Small form factor gaming', brief: 'Tiny Mini-ITX build for a desk with little space, still good at 1440p.', budget: [1600, 2300], fee: 180, rep: 30, reqs: () => [{ kind: 'formFactor', value: 'Mini-ITX' }, { kind: 'fps', game: 'drift', res: '1440p', preset: 'high', min: 110 }, { kind: 'wifi' }] },
  { type: 'streamer', title: 'Streaming & gaming PC', brief: 'Streams while gaming – needs strong CPU multi-thread performance and plenty of RAM.', budget: [1900, 2600], fee: 200, rep: 30, reqs: () => [{ kind: 'multi', min: 24000 }, { kind: 'ram', min: 32 }, { kind: 'fps', game: 'arena', res: '1440p', preset: 'medium', min: 240 }] },
  { type: 'rgb', title: 'RGB showcase build', brief: 'Wants a glass-panel build glowing with synchronized RGB and tidy cables.', budget: [1700, 2400], fee: 170, rep: 25, reqs: () => [{ kind: 'rgb', min: 3 }, { kind: 'cable', min: 70 }, { kind: 'fps', game: 'frontier', res: '1440p', preset: 'high', min: 70 }] },
  { type: 'enthusiast4k', title: '4K enthusiast rig', brief: 'No compromises: 4K high settings above 60 FPS, kept cool under load.', budget: [3200, 4500], fee: 320, rep: 45, reqs: () => [{ kind: 'fps', game: 'frontier', res: '4K', preset: 'high', min: 62 }, { kind: 'gpuTemp', max: 80 }, { kind: 'ram', min: 32 }] },
  { type: 'workstation', title: '3D rendering workstation', brief: 'Renders and compiles all day – needs many cores, lots of RAM and fast storage.', budget: [3000, 5200], fee: 380, rep: 50, reqs: () => [{ kind: 'multi', min: 38000 }, { kind: 'ram', min: 64 }, { kind: 'storage', min: 2000 }, { kind: 'cpuTemp', max: 90 }] },
];

export function levelFromXp(xp: number): number {
  return Math.floor(Math.sqrt(xp / 120)) + 1;
}
export function xpForLevel(level: number): number {
  return (level - 1) * (level - 1) * 120;
}
export function maxTier(level: number): number {
  return Math.min(5, 1 + Math.floor((level - 1) / 2));
}

export function generateOrders(state: CareerState, count: number): Order[] {
  const r = rng(state.seed + state.day * 7919 + state.completed * 31);
  const avail = TEMPLATES.filter((t) => t.rep <= state.reputation + 5);
  const out: Order[] = [];
  for (let i = 0; i < count; i++) {
    const t = avail[Math.floor(r() * avail.length)];
    const budget = Math.round((t.budget[0] + r() * (t.budget[1] - t.budget[0])) / 10) * 10;
    out.push({
      id: `o-${state.day}-${i}-${Math.floor(r() * 1e6)}`,
      customer: `${FIRST[Math.floor(r() * FIRST.length)]} ${LAST[Math.floor(r() * LAST.length)]}`,
      avatar: AVATARS[Math.floor(r() * AVATARS.length)],
      type: t.type,
      title: t.title,
      brief: t.brief,
      budget,
      fee: Math.round(t.fee * (1 + state.reputation / 200)),
      requirements: t.reqs(r),
      deadline: state.day + 2 + Math.floor(r() * 3),
      status: 'open',
      minReputation: t.rep,
    });
  }
  return out;
}

export function newCareer(seed = Date.now() % 1e9): CareerState {
  const s: CareerState = {
    day: 1,
    money: 1500,
    reputation: 10,
    xp: 0,
    inventory: {},
    stock: {},
    orders: [],
    activeOrderId: null,
    completed: 0,
    failed: 0,
    upgrades: [],
    history: [],
    seed,
  };
  s.stock = restock(s);
  s.orders = generateOrders(s, 3);
  return s;
}

export function restock(s: CareerState): Record<string, number> {
  const r = rng(s.seed + s.day * 104729);
  const out: Record<string, number> = {};
  for (const it of catalog.all()) out[it.id] = it.tier <= 2 ? 3 + Math.floor(r() * 5) : Math.floor(r() * 4);
  return out;
}

/** Daily deals: 4 items at 10–25% off, deterministic per day. */
export function dailyDeals(day: number, seed: number): Record<string, number> {
  const r = rng(seed + day * 3571);
  const items = catalog.all().filter((i) => !['peripheral', 'monitor'].includes(i.category) || r() > 0.5);
  const out: Record<string, number> = {};
  for (let i = 0; i < 5; i++) {
    const it = items[Math.floor(r() * items.length)];
    out[it.id] = 0.1 + Math.round(r() * 3) * 0.05;
  }
  return out;
}

export function priceFor(itemId: string, day: number, seed: number, upgrades: string[]): number {
  const it = catalog.get(itemId);
  if (!it) return 0;
  let p = it.price;
  const deal = dailyDeals(day, seed)[itemId];
  if (deal) p *= 1 - deal;
  if (upgrades.includes('supplier-contract')) p *= 0.92;
  return Math.round(p * 100) / 100;
}

export interface DeliveryResult {
  rating: number; // 0..5
  payment: number;
  partsValue: number;
  profit: number;
  xp: number;
  repDelta: number;
  lines: { label: string; ok: boolean; value: string }[];
  notes: string[];
  blocked: string | null;
}

export function evaluateDelivery(order: Order, b: Build, day: number): DeliveryResult {
  const m = measure(b);
  const lines = order.requirements.map((r) => ({ label: describeRequirement(r), ...checkRequirement(m, r) }));
  const notes: string[] = [];
  if (!m.boots) {
    return { rating: 0, payment: 0, partsValue: m.cost, profit: 0, xp: 0, repDelta: 0, lines, notes, blocked: `The PC does not boot: ${m.postError ?? 'unknown fault'}. Customers only accept working systems.` };
  }
  let rating = 5;
  const failedReqs = lines.filter((l) => !l.ok).length;
  rating -= failedReqs * 1.5;
  if (m.cost > order.budget) {
    const over = (m.cost - order.budget) / order.budget;
    rating -= Math.min(2, over * 8);
    notes.push(`Over budget by $${Math.round(m.cost - order.budget)} – the customer only pays the agreed $${order.budget}.`);
  }
  if (!m.panelOn) {
    rating -= 0.5;
    notes.push('Side panel was left off.');
  }
  if (m.secured < 1) {
    rating -= (1 - m.secured) * 1.5;
    notes.push(`${Math.round((1 - m.secured) * 100)}% of components not screwed down.`);
  }
  if (m.cableScore < 40) {
    rating -= 0.5;
    notes.push('Messy cable management.');
  }
  if (m.throttles) {
    rating -= 0.75;
    notes.push('System throttles or shuts down under full load.');
  }
  if (m.errors > 0) {
    rating -= 1;
    notes.push('Compatibility errors present.');
  }
  if (day > order.deadline) {
    rating -= 1;
    notes.push('Delivered after the deadline.');
  }
  rating = Math.max(0, Math.min(5, Math.round(rating * 2) / 2));
  const partsPaid = Math.min(m.cost, order.budget);
  const payment = Math.round(partsPaid + order.fee * (rating / 5) * (rating >= 4.5 ? 1.2 : 1));
  const profit = payment - m.cost;
  const xp = Math.round(40 + order.fee * 0.6 * (rating / 5));
  const repDelta = rating >= 4 ? 4 + (rating - 4) * 4 : rating >= 2.5 ? 1 : -5;
  return { rating, payment, partsValue: m.cost, profit, xp, repDelta, lines, notes, blocked: null };
}
