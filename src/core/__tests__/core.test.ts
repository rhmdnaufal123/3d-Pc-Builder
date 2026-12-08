import { describe, expect, it } from 'vitest';
import { catalog, validateItem } from '../../data/catalog';
import { newBuild, resolve, buildCost } from '../build';
import { autoAssemble, install, remove, connectCable } from '../assembly';
import { canInstall, checkBuild, compatStatus } from '../compatibility';
import { runPost } from '../bios';
import { requiredCables, cableManagementScore } from '../cables';
import { GAMES, simulateGame, cpuScores, memoryConfig } from '../performance';
import { ThermalSim, analyzeAirflow } from '../thermal';
import { estimatePower } from '../power';
import { evaluateDelivery, newCareer } from '../../game/career';
import { CHALLENGES, evaluateChallenge } from '../../game/challenges';

const GAMING = [
  'corsair-4000d-airflow',
  'asus-tuf-gaming-b650-plus-wifi',
  'amd-ryzen-7-7800x3d',
  'thermalright-peerless-assassin-120-se',
  'gskill-trident-z5-neo-rgb-32gb-ddr5-6000',
  'samsung-990-pro-2tb',
  'nvidia-rtx-4090-fe',
  'corsair-rm850x-2024',
];

describe('catalog', () => {
  it('loads without validation errors', () => {
    expect(catalog.loadErrors).toEqual([]);
    expect(catalog.all().length).toBeGreaterThan(150);
  });
  it('has unique ids', () => {
    const ids = catalog.all().map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('references valid boxed coolers', () => {
    for (const c of catalog.byCategory('cpu')) if (c.specs.boxedCooler) expect(catalog.get(c.specs.boxedCooler)).toBeTruthy();
  });
  it('rejects malformed imports', () => {
    expect(validateItem({ id: 'x' }).ok).toBe(false);
    const r = catalog.importJson('[{"id":"test-fan","brand":"T","name":"T","model":"T","category":"fan","releaseYear":2024,"price":5,"tier":1,"source":"approximate","visual":{"color":"#000"},"specs":{"size":120,"airflowCfm":50,"pressure":2,"maxRpm":1500,"noiseDb":20}}]');
    expect(r.errors).toEqual([]);
    expect(catalog.get('test-fan')).toBeTruthy();
  });
});

describe('compatibility', () => {
  it('blocks socket mismatch', () => {
    let b = install(newBuild(), 'case', 'corsair-4000d-airflow');
    b = install(b, 'motherboard', 'msi-mag-b550-tomahawk');
    expect(canInstall(b, 'cpu', catalog.get('amd-ryzen-7-7800x3d')!).ok).toBe(false);
    expect(canInstall(b, 'cpu', catalog.get('amd-ryzen-5-5600')!).ok).toBe(true);
  });
  it('blocks DDR5 in DDR4 board', () => {
    let b = install(newBuild(), 'case', 'corsair-4000d-airflow');
    b = install(b, 'motherboard', 'msi-mag-b550-tomahawk');
    expect(canInstall(b, 'ram-1', catalog.get('gskill-trident-z5-neo-rgb-32gb-ddr5-6000')!).ok).toBe(false);
  });
  it('blocks ATX board in ITX case and long GPU', () => {
    const b = install(newBuild(), 'case', 'lian-li-a4-h2o');
    expect(canInstall(b, 'motherboard', catalog.get('asus-tuf-gaming-b650-plus-wifi')!).ok).toBe(false);
    expect(canInstall(b, 'psu', catalog.get('corsair-rm850x-2024')!).ok).toBe(false);
  });
  it('full gaming build is compatible', () => {
    const b = autoAssemble(newBuild(), GAMING);
    const issues = checkBuild(b);
    expect(issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(compatStatus(issues)).not.toBe('incompatible');
    expect(buildCost(b)).toBeGreaterThan(2500);
  });
  it('flags undersized PSU', () => {
    const b = autoAssemble(newBuild(), [...GAMING.filter((x) => !x.includes('rm850x')), 'corsair-cv450']);
    expect(checkBuild(b).some((i) => i.code === 'psu-capacity' || i.code === 'psu-16pin')).toBe(true);
  });
});

describe('POST', () => {
  it('fully assembled build boots', () => {
    const b = autoAssemble(newBuild(), GAMING);
    const r = runPost(b);
    expect(r.powers).toBe(true);
    expect(r.haltAt).toBe(null);
  });
  it('no power without front panel cable', () => {
    let b = autoAssemble(newBuild(), GAMING);
    b = { ...b, cables: { ...b.cables, 'front-panel': { ...b.cables['front-panel'], connected: false } } };
    expect(runPost(b).powers).toBe(false);
  });
  it('VGA halt when GPU power missing', () => {
    let b = autoAssemble(newBuild(), GAMING);
    const gpuCable = requiredCables(b).find((c) => c.to === 'gpu:power')!;
    b = { ...b, cables: { ...b.cables, [gpuCable.id]: { ...b.cables[gpuCable.id], connected: false } } };
    expect(runPost(b).haltAt).toBe('VGA');
  });
  it('DRAM halt without memory', () => {
    const b = autoAssemble(newBuild(), GAMING.filter((x) => !x.includes('trident')));
    expect(runPost(b).haltAt).toBe('DRAM');
  });
  it('BIOS update needed for newer CPU', () => {
    let b = install(newBuild(), 'case', 'corsair-4000d-airflow');
    b = autoAssemble(b, ['asus-tuf-gaming-b650-plus-wifi', 'amd-ryzen-7-9800x3d', 'deepcool-ak400', 'crucial-pro-32gb-ddr5-5600', 'samsung-980-1tb', 'nvidia-rtx-5070-fe', 'corsair-rm750e-2023']);
    expect(b.biosFlashed).toBe(true);
    expect(runPost(b).haltAt).toBe(null);
    expect(runPost({ ...b, biosFlashed: false }).haltAt).toBe('CPU');
  });
  it('detects unplugged SATA drives', () => {
    let b = autoAssemble(newBuild(), [...GAMING.filter((x) => !x.includes('990')), 'samsung-870-evo-1tb'], true);
    expect(runPost(b).haltAt).toBe(null);
    const id = Object.keys(b.cables).find((k) => k.startsWith('sata-data'))!;
    b = { ...b, cables: { ...b.cables, [id]: { ...b.cables[id], connected: false } } };
    expect(runPost(b).haltAt).toBe('BOOT');
  });
});

describe('performance & thermal', () => {
  it('4090 beats 4060 at 4K', () => {
    const hi = autoAssemble(newBuild(), GAMING);
    const lo = autoAssemble(newBuild(), [...GAMING.filter((x) => !x.includes('4090')), 'asus-dual-rtx-4060-oc']);
    const g = GAMES.find((x) => x.id === 'frontier')!;
    const a = simulateGame(hi, g, '4K', 'ultra')!;
    const c = simulateGame(lo, g, '4K', 'ultra')!;
    expect(a.avg).toBeGreaterThan(c.avg * 2);
    expect(a.low1).toBeLessThan(a.avg);
  });
  it('multi-core ranks sensibly', () => {
    const mem = { channels: 2, speed: 6000, cas: 30, capacity: 32, type: 'DDR5' };
    const r5 = cpuScores(catalog.getAs('amd-ryzen-5-5600', 'cpu')!, mem).multi;
    const r9 = cpuScores(catalog.getAs('amd-ryzen-9-9950x', 'cpu')!, mem).multi;
    const tr = cpuScores(catalog.getAs('amd-ryzen-threadripper-7960x', 'cpu')!, mem).multi;
    expect(r9).toBeGreaterThan(r5 * 2.5);
    expect(tr).toBeGreaterThan(r9);
  });
  it('XMP raises memory speed', () => {
    const b = autoAssemble(newBuild(), GAMING);
    expect(memoryConfig(b)!.speed).toBe(6000);
    expect(memoryConfig({ ...b, bios: { ...b.bios, xmp: false } })!.speed).toBe(4800);
  });
  it('temperatures stay plausible and missing paste is hotter', () => {
    const b = autoAssemble(newBuild(), GAMING);
    const t = new ThermalSim(b).settle(1, 1);
    expect(t.cpuTemp).toBeGreaterThan(50);
    expect(t.cpuTemp).toBeLessThan(96);
    expect(t.shutdown).toBe(null);
    const hot = new ThermalSim({ ...b, paste: 'none' }).settle(1, 1);
    expect(hot.cpuTemp).toBeGreaterThan(t.cpuTemp);
    expect(analyzeAirflow(b).effectiveCfm).toBeGreaterThan(40);
  });
  it('no cooler leads to thermal shutdown', () => {
    const b = autoAssemble(newBuild(), GAMING.filter((x) => !x.includes('peerless')));
    const t = new ThermalSim(b).settle(1, 0.2, 60);
    expect(t.shutdown).toMatch(/THERMTRIP/);
  });
  it('power estimate sane', () => {
    const b = autoAssemble(newBuild(), GAMING);
    const pw = estimatePower(b);
    expect(pw.total).toBeGreaterThan(550);
    expect(pw.total).toBeLessThan(800);
  });
});

describe('cables', () => {
  it('auto assembly scores high on cable management', () => {
    const b = autoAssemble(newBuild(), GAMING);
    expect(cableManagementScore(b).score).toBeGreaterThan(80);
  });
  it('unrouted connections score lower', () => {
    let b = autoAssemble(newBuild(), GAMING);
    for (const c of requiredCables(b)) b = connectCable(b, c.id, { routed: false, tied: false });
    expect(cableManagementScore(b).score).toBeLessThan(60);
  });
});

describe('gameplay', () => {
  it('career delivery pays for a good build', () => {
    const s = newCareer(42);
    const order = { ...s.orders[0], requirements: [{ kind: 'ram' as const, min: 16 }], budget: 4000, fee: 200 };
    const b = autoAssemble(newBuild(), GAMING);
    const r = evaluateDelivery(order, b, 1);
    expect(r.blocked).toBe(null);
    expect(r.rating).toBeGreaterThanOrEqual(4);
    expect(r.payment).toBeGreaterThan(buildCost(b));
  });
  it('broken build is refused', () => {
    const s = newCareer(42);
    const b = remove(remove(autoAssemble(newBuild(), GAMING), 'ram-1'), 'ram-3');
    const r = evaluateDelivery(s.orders[0], { ...b }, 1);
    expect(r.blocked).toBeTruthy();
  });
  it('challenges evaluate', () => {
    const b = autoAssemble(newBuild(), GAMING);
    const r = evaluateChallenge(CHALLENGES.find((c) => c.id === '4k-gaming')!, b);
    expect(r.passed).toBe(true);
    expect(r.stars).toBeGreaterThan(0);
  });
  it('resolve is consistent', () => {
    const b = autoAssemble(newBuild(), GAMING);
    const p = resolve(b);
    expect(p.ram.length).toBe(2);
    expect(p.fans.length).toBeGreaterThan(0);
  });
});
