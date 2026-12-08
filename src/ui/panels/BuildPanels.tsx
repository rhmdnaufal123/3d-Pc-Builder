import { useEffect } from 'react';
import { actions, useGame } from '../../state/store';
import { buildCost, installedSlots, isSecured, resolve, RGB_ZONES, slotLabel, type RgbMode, type RgbZone } from '../../core/build';
import { checkBuild, compatStatus } from '../../core/compatibility';
import { cableManagementScore, cableState, CABLE_INFO, requiredCables } from '../../core/cables';
import { estimatePower } from '../../core/power';
import { analyzeAirflow } from '../../core/thermal';
import { detectedDrives } from '../../core/bios';
import { formatPrice } from '../../data/catalog';
import { Badge, Bar, Seg, Slider, Toggle, tempColor } from '../common/ui';
import { setUi, useUi } from '../common/uiState';
import { enterBios, installOs, powerButton, saveAndExit } from '../../state/sim';
import { Icon } from '../common/Icon';

// ---------------------------------------------------------------- checklist

export function ChecklistPanel() {
  const b = useGame((s) => s.build);
  const mode = useGame((s) => s.mode);
  const career = useGame((s) => s.profile.career);
  const p = resolve(b);
  const issues = checkBuild(b);
  const status = compatStatus(issues);
  const cables = requiredCables(b);
  const essentialOk = cables.filter((c) => c.essential).every((c) => cableState(b, c.id).connected);
  const slots = installedSlots(b);
  const unsecured = slots.filter((s) => !isSecured(b, s));
  const pw = estimatePower(b, 1, 1);
  const order = mode === 'career' ? career?.orders.find((o) => o.id === career.activeOrderId) : null;
  const cost = buildCost(b);
  const steps: { label: string; ok: boolean; slot?: string; optional?: boolean }[] = [
    { label: 'Case', ok: !!p.pcCase, slot: 'case' },
    { label: 'Power supply', ok: !!p.psu, slot: 'psu' },
    { label: 'Motherboard', ok: !!p.mb, slot: 'motherboard' },
    { label: 'CPU', ok: !!p.cpu, slot: 'cpu' },
    { label: 'Thermal paste', ok: b.paste !== 'none', slot: 'cpu' },
    { label: 'CPU cooler', ok: !!p.cooler, slot: 'cooler' },
    { label: 'Memory (2 modules for dual channel)', ok: p.ram.length >= 2 },
    { label: 'Storage', ok: p.m2.length + p.bays.length > 0 },
    { label: p.cpu?.specs.igpu ? 'Graphics card (optional – CPU has iGPU)' : 'Graphics card', ok: !!p.gpu || !!p.cpu?.specs.igpu, slot: 'gpu', optional: !!p.cpu?.specs.igpu },
    { label: `All screws driven${unsecured.length ? ` (${unsecured.length} left)` : ''}`, ok: slots.length > 0 && !unsecured.length, slot: unsecured[0] },
    { label: 'Essential cables connected', ok: cables.length > 0 && essentialOk },
    { label: 'Side panel closed', ok: b.panelOn },
  ];
  return (
    <div className="panel-pad">
      <div className="row between">
        <h4>Compatibility</h4>
        <Badge kind={status === 'compatible' ? 'ok' : status === 'warning' ? 'warn' : 'bad'}>{status === 'compatible' ? 'Compatible' : status === 'warning' ? 'Warning' : 'Incompatible'}</Badge>
      </div>
      {issues.length === 0 ? (
        <p className="muted tiny">{slots.length ? 'No problems found.' : 'Start by installing a case.'}</p>
      ) : (
        <ul className="issues">
          {issues.map((i, k) => (
            <li key={k} className={i.level} onClick={() => i.slots[0] && actions.select({ kind: 'slot', slot: i.slots[0] })}>
              <span className="dot" />
              {i.message}
            </li>
          ))}
        </ul>
      )}
      <h4>Assembly checklist</h4>
      <ul className="checklist">
        {steps.map((s) => (
          <li key={s.label} className={s.ok ? 'ok' : s.optional ? 'opt' : ''} onClick={() => s.slot && actions.select({ kind: 'slot', slot: s.slot })}>
            <span>{s.ok ? <Icon name="check" size={14} /> : <Icon name="circle" size={14} />}</span> {s.label}
          </li>
        ))}
      </ul>
      <h4>Power & cost</h4>
      <div className="kv">
        <span>Estimated full load (DC)</span>
        <b>{pw.total.toFixed(0)} W</b>
        <span>Transient peak</span>
        <b>{pw.transientPeak.toFixed(0)} W</b>
        <span>PSU</span>
        <b>{p.psu ? `${p.psu.specs.wattage} W (${Math.round((pw.total / p.psu.specs.wattage) * 100)}% load)` : '—'}</b>
        <span>Parts cost</span>
        <b>{formatPrice(cost)}</b>
        {order && (
          <>
            <span>Customer budget</span>
            <b className={cost > order.budget ? 'bad-text' : 'ok-text'}>{formatPrice(order.budget)}</b>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- cables

export function CablesPanel() {
  const b = useGame((s) => s.build);
  const engine = useGame((s) => s.engine);
  const assist = useGame((s) => s.settings.assist);
  const active = useUi((s) => s.activeCable);
  const cables = requiredCables(b);
  const score = cableManagementScore(b);
  useEffect(() => {
    const c = cables.find((x) => x.id === active);
    if (c && !cableState(b, c.id).connected) engine?.showPorts([c.from, c.to]);
    else engine?.showPorts([]);
  }, [active, b, engine, cables]);
  useEffect(() => () => engine?.showPorts([]), [engine]);
  if (!cables.length) return <div className="panel-pad muted">Install a motherboard and power supply to see the required cables.</div>;
  return (
    <div className="panel-pad">
      <div className="row between">
        <h4>Cable management</h4>
        <b style={{ color: score.score >= 80 ? '#51cf66' : score.score >= 50 ? '#fcc419' : '#ff6b6b' }}>{score.score}/100</b>
      </div>
      <Bar value={score.score} color={score.score >= 80 ? '#51cf66' : score.score >= 50 ? '#fcc419' : '#ff6b6b'} />
      {score.notes.length > 0 && (
        <ul className="notes">
          {score.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {assist !== 'manual' && (
        <div className="row wrap">
          <button onClick={() => actions.connectAll(false)}>Connect all</button>
          <button className="primary" onClick={() => actions.connectAll(true)}>
            Connect, route & tie all
          </button>
        </div>
      )}
      <p className="tiny muted">Select a cable to highlight its two ports in 3D, then tap a port (or press Connect).</p>
      <ul className="cables">
        {cables.map((c) => {
          const st = cableState(b, c.id);
          return (
            <li key={c.id} className={`${st.connected ? 'on' : ''} ${active === c.id ? 'sel' : ''}`} onClick={() => setUi({ activeCable: active === c.id ? null : c.id })}>
              <div className="row between">
                <span>
                  <i className="swatch" style={{ background: c.color }} /> {c.label}
                  {c.essential && !st.connected && <Badge kind="warn">required</Badge>}
                </span>
                <span className="tiny muted">{CABLE_INFO[c.kind].pins}</span>
              </div>
              {active === c.id && (
                <div className="cable-ctl" onClick={(e) => e.stopPropagation()}>
                  {!st.connected ? (
                    <button className="primary" onClick={() => actions.connect(c.id)}>
                      Connect
                    </button>
                  ) : (
                    <>
                      <Toggle label="Route behind tray" value={st.routed} onChange={(v) => actions.cable(c.id, { routed: v })} />
                      <Toggle label="Cable ties" value={st.tied} onChange={(v) => actions.cable(c.id, { tied: v })} />
                      <Slider label="Slack" value={st.slack} min={0} max={1} step={0.05} onChange={(v) => actions.cable(c.id, { slack: v })} fmt={(v) => (v < 0.15 ? 'tight' : v > 0.55 ? 'loose' : 'good')} />
                      <button className="danger" onClick={() => actions.cable(c.id, { connected: false })}>
                        Unplug
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- RGB

const MODES: { v: RgbMode; label: string }[] = [
  { v: 'off', label: 'Off' },
  { v: 'static', label: 'Static' },
  { v: 'rainbow', label: 'Rainbow' },
  { v: 'breathing', label: 'Breathing' },
  { v: 'wave', label: 'Wave' },
  { v: 'gradient', label: 'Gradient' },
  { v: 'cycle', label: 'Color cycle' },
  { v: 'music', label: 'Music' },
];

const ZONE_LABEL: Record<RgbZone, string> = { fans: 'Case fans', cooler: 'CPU cooler', memory: 'Memory', gpu: 'Graphics card', motherboard: 'Motherboard', case: 'Case lighting', strip: 'Desk / room strip' };

export function RgbPanel() {
  const b = useGame((s) => s.build);
  const power = useGame((s) => s.power);
  const rgb = b.rgb;
  const missing = requiredCables(b).filter((c) => c.kind === 'argb' && !cableState(b, c.id).connected);
  return (
    <div className="panel-pad">
      <h4>RGB controller</h4>
      {power === 'off' && <p className="tiny muted">Lighting on the PC shows when it is powered on. The desk strip is always live.</p>}
      {missing.length > 0 && <p className="warn-text tiny">Not connected to the 5V ARGB header: {missing.map((m) => m.label.split(' ARGB')[0]).join(', ')} – those zones stay dark.</p>}
      <div className="mode-grid">
        {MODES.map((m) => (
          <button key={m.v} className={rgb.mode === m.v ? 'on' : ''} onClick={() => actions.rgb({ mode: m.v })}>
            {m.label}
          </button>
        ))}
      </div>
      <div className="row wrap">
        <label className="color">
          Color <input type="color" value={rgb.color} onChange={(e) => actions.rgb({ color: e.target.value })} />
        </label>
        <label className="color">
          Color 2 <input type="color" value={rgb.color2} onChange={(e) => actions.rgb({ color2: e.target.value })} />
        </label>
        <Seg
          small
          value={rgb.direction}
          options={[
            { v: 1, label: 'Up' },
            { v: -1, label: 'Down' },
          ]}
          onChange={(v) => actions.rgb({ direction: v })}
        />
      </div>
      <Slider label="Brightness" value={rgb.brightness} min={0} max={1} onChange={(v) => actions.rgb({ brightness: v })} fmt={(v) => `${Math.round(v * 100)}%`} />
      <Slider label="Speed" value={rgb.speed} min={0.2} max={3} onChange={(v) => actions.rgb({ speed: v })} fmt={(v) => `${v.toFixed(1)}×`} />
      {rgb.mode === 'music' && <p className="tiny muted">Music mode reacts to the in-game soundtrack beat (raise the music volume in Settings; it follows the tempo even when muted).</p>}
      <h4>Zones</h4>
      <ul className="zones">
        {RGB_ZONES.map((z) => {
          const zs = rgb.zones[z];
          return (
            <li key={z}>
              <Toggle label={ZONE_LABEL[z]} value={zs.enabled} onChange={(v) => actions.rgb({ zones: { ...rgb.zones, [z]: { ...zs, enabled: v } } })} />
              <label className="color small" title="Custom zone colour (static / breathing / wave / gradient / music)">
                <input type="color" value={zs.color ?? rgb.color} onChange={(e) => actions.rgb({ zones: { ...rgb.zones, [z]: { ...zs, color: e.target.value } } })} />
              </label>
              {zs.color && (
                <button className="link" onClick={() => actions.rgb({ zones: { ...rgb.zones, [z]: { ...zs, color: null } } })}>
                  reset
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- status / thermal

export function StatusPanel() {
  const b = useGame((s) => s.build);
  const r = useGame((s) => s.readings);
  const power = useGame((s) => s.power);
  const airViz = useGame((s) => s.airflowViz);
  const thermalCam = useGame((s) => s.thermalCam);
  const ambient = useGame((s) => s.settings.ambient);
  const air = analyzeAirflow(b, r?.caseFanPct ?? 1);
  return (
    <div className="panel-pad">
      <div className="row between">
        <h4>System monitor</h4>
        <Badge kind={power === 'off' ? 'muted' : power === 'error' ? 'bad' : 'ok'}>{power.toUpperCase()}</Badge>
      </div>
      {r ? (
        <div className="monitor">
          <Meter label="CPU" value={r.cpuTemp} unit="°C" max={105} color={tempColor(r.cpuTemp)} sub={`${r.cpuPower.toFixed(0)} W${r.cpuThrottling ? ' · THROTTLING' : ''}`} />
          <Meter label="GPU" value={r.gpuTemp} unit="°C" max={100} color={tempColor(r.gpuTemp)} sub={`${r.gpuPower.toFixed(0)} W${r.gpuThrottling ? ' · THROTTLING' : ''}`} />
          <Meter label="Case air" value={r.caseTemp} unit="°C" max={60} color={tempColor(r.caseTemp + 20)} />
          <div className="kv">
            <span>Case fans</span>
            <b>{Math.round(r.caseFanPct * 100)}%</b>
            <span>CPU fan</span>
            <b>{Math.round(r.cpuFanPct * 100)}%</b>
            <span>GPU fans</span>
            <b>{Math.round(r.gpuFanPct * 100)}%</b>
            <span>Noise</span>
            <b>{r.noiseDb.toFixed(0)} dB(A)</b>
            <span>Cooling efficiency</span>
            <b>{r.coolingEfficiency.toFixed(0)}%</b>
          </div>
        </div>
      ) : (
        <p className="muted tiny">Power the PC on to see live temperatures, power draw and fan speeds.</p>
      )}
      <h4>Fan curve</h4>
      <Seg
        small
        value={b.bios.fanProfile}
        options={[
          { v: 'silent', label: 'Silent' },
          { v: 'standard', label: 'Standard' },
          { v: 'performance', label: 'Perform.' },
          { v: 'full', label: 'Full' },
        ]}
        onChange={(v) => actions.fanProfile(v)}
      />
      <h4>Airflow</h4>
      <div className="kv">
        <span>Intake / exhaust</span>
        <b>
          {air.intakeCfm.toFixed(0)} / {air.exhaustCfm.toFixed(0)} CFM
        </b>
        <span>Pressure</span>
        <b>{air.pressure}</b>
        <span>Airflow score</span>
        <b>{air.score}/100</b>
      </div>
      <Toggle label="Show airflow particles" value={airViz} onChange={() => actions.toggleAirflow()} />
      <Toggle label="Thermal camera overlay" value={thermalCam} onChange={() => actions.toggleThermalCam()} />
      <Slider label="Room temperature" value={ambient} min={15} max={40} step={1} onChange={(v) => actions.setSettings({ ambient: v })} fmt={(v) => `${v} °C`} />
    </div>
  );
}

function Meter({ label, value, unit, max, color, sub }: { label: string; value: number; unit: string; max: number; color: string; sub?: string }) {
  return (
    <div className="meter">
      <div className="row between">
        <span>{label}</span>
        <b style={{ color }}>
          {value.toFixed(0)}
          {unit}
        </b>
      </div>
      <Bar value={value} max={max} color={color} />
      {sub && <small className="muted">{sub}</small>}
    </div>
  );
}

// ---------------------------------------------------------------- BIOS

export function BiosPanel() {
  const b = useGame((s) => s.build);
  const power = useGame((s) => s.power);
  const post = useGame((s) => s.post);
  const progress = useGame((s) => s.installProgress);
  const drives = detectedDrives(b);
  if (power === 'off')
    return (
      <div className="panel-pad">
        <p className="muted">The PC is off.</p>
        <button className="primary" onClick={powerButton}>
          Power on
        </button>
      </div>
    );
  if (power === 'post') return <div className="panel-pad muted">POST in progress…</div>;
  if (power === 'error')
    return (
      <div className="panel-pad">
        <h4>POST failed</h4>
        <p className="bad-text">{post?.error}</p>
        <p className="tiny muted">The motherboard debug LED shows where it stopped. Shut down, fix the problem and try again.</p>
        <button onClick={powerButton}>Shut down</button>
      </div>
    );
  if (power === 'installing')
    return (
      <div className="panel-pad">
        <h4>Installing operating system…</h4>
        <Bar value={progress} max={1} />
      </div>
    );
  if (power === 'os' || power === 'noboot')
    return (
      <div className="panel-pad">
        {power === 'noboot' && <p className="warn-text">{post?.error}</p>}
        {power === 'os' && <p className="ok-text">Booted into the operating system from {b.osDrive ? slotLabel(b.osDrive) : '—'}.</p>}
        <div className="row wrap">
          <button className="primary" onClick={enterBios}>
            {power === 'os' ? 'Restart into BIOS' : 'Enter BIOS (DEL)'}
          </button>
          <button onClick={powerButton}>Shut down</button>
        </div>
      </div>
    );
  // BIOS
  return (
    <div className="panel-pad bios">
      <h4>UEFI BIOS</h4>
      <Toggle label="XMP / EXPO memory profile" value={b.bios.xmp} onChange={(v) => actions.bios({ xmp: v })} />
      <div className="field">
        <span>CPU power limit</span>
        <Seg
          small
          value={b.bios.powerLimit}
          options={[
            { v: 'eco', label: 'Eco' },
            { v: 'stock', label: 'Stock' },
            { v: 'unlimited', label: 'Unlimited' },
          ]}
          onChange={(v) => actions.bios({ powerLimit: v })}
        />
      </div>
      <div className="field">
        <span>Fan profile</span>
        <Seg
          small
          value={b.bios.fanProfile}
          options={[
            { v: 'silent', label: 'Silent' },
            { v: 'standard', label: 'Standard' },
            { v: 'performance', label: 'Perform.' },
            { v: 'full', label: 'Full' },
          ]}
          onChange={(v) => actions.fanProfile(v)}
        />
      </div>
      <h4>Boot order</h4>
      <ol className="boot">
        {b.bios.bootOrder.map((s, i) => (
          <li key={s}>
            {slotLabel(s)} {drives.includes(s) ? '' : <Badge kind="bad">not detected</Badge>} {b.osDrive === s && <Badge kind="ok">OS</Badge>}
            {i > 0 && (
              <button className="link" onClick={() => actions.bios({ bootOrder: [s, ...b.bios.bootOrder.filter((x) => x !== s)] })}>
                move to top
              </button>
            )}
          </li>
        ))}
      </ol>
      <h4>Install operating system (USB installer)</h4>
      {drives.length ? (
        <div className="row wrap">
          {drives.map((d) => (
            <button key={d} onClick={() => installOs(d)}>
              Install to {slotLabel(d)}
            </button>
          ))}
        </div>
      ) : (
        <p className="warn-text tiny">No drives detected. Check SATA data / power cables or install an M.2 drive.</p>
      )}
      <div className="row">
        <button className="primary" onClick={saveAndExit}>
          Save & Exit (reboot)
        </button>
        <button onClick={powerButton}>Power off</button>
      </div>
    </div>
  );
}
