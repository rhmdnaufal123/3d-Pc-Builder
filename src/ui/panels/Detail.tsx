import { actions, available, hasTool, useGame } from '../../state/store';
import { catalog, formatPrice } from '../../data/catalog';
import { dependents, fanPosition, itemInSlot, resolve, screwsRequired, slotLabel, type PasteState, type RadiatorMount } from '../../core/build';
import { canInstall, itemFitsBuild } from '../../core/compatibility';
import { candidateSlots } from '../../core/assembly';
import type { HardwareItem } from '../../types/hardware';
import { Badge, Seg, Thumb } from '../common/ui';
import { itemPerfScore } from '../../core/performance';

export function specRows(item: HardwareItem): [string, string][] {
  const s = item.specs as unknown as Record<string, unknown>;
  const fmt = (k: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return '—';
    if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ');
    if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).map(([a, b]) => `${a}: ${b}`).join(', ');
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    const unit: Record<string, string> = {
      baseClock: ' GHz', boostClock: item.category === 'gpu' ? ' MHz' : ' GHz', eBoostClock: ' GHz', l3Cache: ' MB', tdp: ' W', maxPower: ' W', tjMax: ' °C', maxMemory: ' GB', maxMemSpeed: ' MT/s',
      capacity: item.category === 'storage' ? ' GB' : ' GB', speed: ' MT/s', voltage: ' V', heightMm: ' mm', vram: ' GB', memoryBus: '-bit', tbp: ' W', lengthMm: ' mm', recommendedPsu: ' W', read: ' MB/s', write: ' MB/s', power: item.category === 'storage' || item.category === 'expansion' ? ' W' : '',
      wattage: ' W', tdpRating: ' W', fanSize: ' mm', radiatorMm: ' mm', noiseDb: ' dB(A)', maxRpm: ' rpm', maxGpuLength: ' mm', maxCoolerHeight: ' mm', maxPsuLength: ' mm', size: ' mm', airflowCfm: ' CFM', pressure: ' mmH₂O', sizeInch: '"', refreshHz: ' Hz', tbw: ' TB',
    };
    return `${v}${unit[k] ?? ''}`;
  };
  const label = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
  return Object.entries(s).map(([k, v]) => [label(k), fmt(k, v)]);
}

export function ItemSpecs({ item }: { item: HardwareItem }) {
  const perf = itemPerfScore(item);
  return (
    <>
      <p className="desc">{item.description}</p>
      <table className="specs">
        <tbody>
          <tr>
            <th>Brand / model</th>
            <td>
              {item.brand} · {item.model}
            </td>
          </tr>
          <tr>
            <th>Release year</th>
            <td>{item.releaseYear}</td>
          </tr>
          {item.dimensions && (
            <tr>
              <th>Dimensions</th>
              <td>
                {item.dimensions.w} × {item.dimensions.h} × {item.dimensions.d} mm
              </td>
            </tr>
          )}
          {perf > 0 && (
            <tr>
              <th>Relative performance</th>
              <td>{perf.toFixed(0)} (simulated index)</td>
            </tr>
          )}
          {specRows(item).map(([k, v]) => (
            <tr key={k}>
              <th>{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {item.source === 'approximate' && <p className="tiny muted">Some figures for this product are approximations (not taken from an official spec sheet).</p>}
    </>
  );
}

const PASTES: { v: PasteState; label: string; title: string }[] = [
  { v: 'pea', label: 'Pea', title: 'Pea-sized dot in the centre – the classic method' },
  { v: 'x', label: 'X', title: 'X pattern – good coverage on large IHS' },
  { v: 'spread', label: 'Spread', title: 'Thin spread layer – risk of air bubbles' },
  { v: 'excess', label: 'Lots', title: 'Far too much paste' },
  { v: 'none', label: 'Clean', title: 'Remove the paste' },
];

export function DetailPanel() {
  const sel = useGame((s) => s.selection);
  const build = useGame((s) => s.build);
  const assist = useGame((s) => s.settings.assist);
  const engine = useGame((s) => s.engine);
  const mode = useGame((s) => s.mode);
  if (!sel)
    return (
      <div className="detail empty-detail">
        <p>Tap a component in the 3D view or a part in the inventory.</p>
        <ul className="hints">
          <li>
            <b>Drag</b> a part onto the PC to install it ({assist === 'manual' ? 'manual: find the slot yourself' : 'it snaps to the nearest valid slot'}).
          </li>
          <li>
            <b>Tap</b> screws to drive them; <b>long-press</b> / right-click a part for more actions.
          </li>
          <li>
            <b>Double-tap</b> a part to zoom in. Pinch / scroll to zoom, two fingers / right-drag to pan.
          </li>
        </ul>
      </div>
    );

  if (sel.kind === 'item') {
    const item = catalog.get(sel.itemId);
    if (!item) return null;
    const fit = itemFitsBuild(build, item);
    const cands = candidateSlots(build, item).map((slot) => ({ slot, ...canInstall(build, slot, item) }));
    const free = cands.filter((c) => c.ok);
    const n = available(item.id);
    return (
      <div className="detail">
        <div className="detail-head">
          <Thumb item={item} size={72} />
          <div>
            <h3>{item.name}</h3>
            <div className="muted">
              {item.brand} · {formatPrice(item.price)}
              {mode === 'career' ? ` · you own ${Number.isFinite(n) ? n : 0} spare` : ''}
            </div>
            {fit.ok ? <Badge kind="ok">Compatible with this build</Badge> : <Badge kind="bad">{fit.reason}</Badge>}
          </div>
        </div>
        <div className="row wrap">
          {assist !== 'manual' && (
            <button className="primary" disabled={!free.length} onClick={() => actions.installItem(item.id)}>
              Install{free.length ? ` in ${slotLabel(free[0].slot)}` : ''}
            </button>
          )}
          {assist !== 'manual' &&
            free.slice(1, 6).map((c) => (
              <button key={c.slot} onClick={() => actions.installItem(item.id, c.slot)}>
                {slotLabel(c.slot)}
              </button>
            ))}
        </div>
        {assist === 'manual' && <p className="tiny muted">Manual mode: drag the part onto its slot in the 3D view (or tap the glowing marker after selecting).</p>}
        {!free.length && cands.length > 0 && <p className="warn-text">{cands.find((c) => !c.ok)?.reason}</p>}
        <ItemSpecs item={item} />
      </div>
    );
  }

  // installed slot
  const slot = sel.slot;
  const itemId = itemInSlot(build, slot);
  const item = catalog.get(itemId);
  if (!item)
    return (
      <div className="detail">
        <p className="muted">{slotLabel(slot)} is empty.</p>
      </div>
    );
  const need = screwsRequired(build, slot);
  const have = build.screws[slot] ?? 0;
  const deps = dependents(build, slot);
  const p = resolve(build);
  const fan = slot.startsWith('fan-') ? build.fans[slot] : null;
  const radSize = slot === 'cooler' ? (p.cooler?.specs.radiatorMm ?? 0) : 0;
  const rads: RadiatorMount[] = radSize && p.pcCase ? (['top', 'side', 'front', 'bottom'] as RadiatorMount[]).filter((m) => (p.pcCase!.specs.radiator[m] ?? 0) >= radSize) : [];
  return (
    <div className="detail">
      <div className="detail-head">
        <Thumb item={item} size={72} />
        <div>
          <div className="muted tiny">{slotLabel(slot)}</div>
          <h3>{item.name}</h3>
          <div className="muted">{item.brand}</div>
        </div>
      </div>
      <div className="row wrap">
        <button onClick={() => engine?.focusSlot(slot)}>Zoom to</button>
        {need > 0 && (
          <>
            <button disabled={have >= need} onClick={() => actions.screw(slot)}>
              Drive screw ({have}/{need})
            </button>
            {hasTool('electric-screwdriver') && (
              <button disabled={have >= need} onClick={() => actions.screw(slot, true)}>
                All screws
              </button>
            )}
          </>
        )}
        <button className="danger" disabled={deps.length > 0} title={deps.length ? `Remove ${deps.map(slotLabel).join(', ')} first` : ''} onClick={() => actions.removeSlot(slot)}>
          Remove
        </button>
        {slot === 'motherboard' && (
          <button onClick={() => actions.flashBios()} disabled={build.biosFlashed} title="Update the BIOS without a CPU using the Flashback button">
            {build.biosFlashed ? 'BIOS updated' : 'BIOS Flashback'}
          </button>
        )}
      </div>
      {deps.length > 0 && <p className="tiny muted">To remove it, first remove: {deps.map(slotLabel).join(', ')}.</p>}
      {slot === 'cpu' && (
        <div className="block">
          <h4>Thermal paste</h4>
          <Seg value={build.paste} options={PASTES.map((x) => ({ v: x.v, label: x.label, title: x.title }))} onChange={(v) => actions.paste(v)} small />
          <p className="tiny muted">{build.coolerId ? 'Remove the cooler to re-apply paste.' : 'Apply before mounting the cooler.'}</p>
        </div>
      )}
      {fan && (
        <div className="block">
          <h4>Fan direction</h4>
          <Seg
            value={fan.direction}
            options={[
              { v: 'intake', label: 'Intake' },
              { v: 'exhaust', label: 'Exhaust' },
            ]}
            onChange={(v) => actions.fanDirection(slot, v)}
            small
          />
          <p className="tiny muted">Recommended for {fanPosition(slot)}: {fanPosition(slot) === 'front' || fanPosition(slot) === 'bottom' ? 'intake' : 'exhaust'}.</p>
        </div>
      )}
      {rads.length > 1 && (
        <div className="block">
          <h4>Radiator position</h4>
          <Seg value={build.radiatorMount ?? rads[0]} options={rads.map((r) => ({ v: r, label: r }))} onChange={(v) => actions.radiatorMount(v)} small />
        </div>
      )}
      <ItemSpecs item={item} />
    </div>
  );
}
