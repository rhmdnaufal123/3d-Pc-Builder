import { useEffect, useState, type ReactNode } from 'react';
import { actions, toast, useGame, type AssistMode } from '../../state/store';
import { autoAssemble, finishAssembly, isAssembling, powerButton } from '../../state/sim';
import { buildCost, itemInSlot, resolve, slotLabel } from '../../core/build';
import { checkBuild, compatStatus } from '../../core/compatibility';
import { cableState, requiredCables } from '../../core/cables';
import { catalog, formatPrice } from '../../data/catalog';
import { CHALLENGES } from '../../game/challenges';
import { PRESET_BUILDS } from '../../data/presets';
import type { GestureEvent } from '../../engine/Engine';
import type { CameraMode, CameraPreset } from '../../engine/camera';
import { InventoryPanel } from '../panels/Inventory';
import { DetailPanel } from '../panels/Detail';
import { BiosPanel, CablesPanel, ChecklistPanel, RgbPanel, StatusPanel } from '../panels/BuildPanels';
import { Badge, Modal, Seg, tempColor, useLayout } from '../common/ui';
import { setUi, useUi, type PanelTab } from '../common/uiState';
import { audio } from '../../audio/audio';
import { Icon, type IconName } from '../common/Icon';

const TABS: { id: PanelTab; label: string; icon: IconName }[] = [
  { id: 'parts', label: 'Parts', icon: 'parts' },
  { id: 'details', label: 'Details', icon: 'info' },
  { id: 'check', label: 'Check', icon: 'list' },
  { id: 'cables', label: 'Cables', icon: 'plug' },
  { id: 'rgb', label: 'RGB', icon: 'light' },
  { id: 'status', label: 'Thermals', icon: 'thermo' },
  { id: 'bios', label: 'Power', icon: 'power' },
];

function PanelBody({ tab }: { tab: PanelTab }) {
  switch (tab) {
    case 'parts':
      return <InventoryPanel compact />;
    case 'details':
      return <DetailPanel />;
    case 'check':
      return <ChecklistPanel />;
    case 'cables':
      return <CablesPanel />;
    case 'rgb':
      return <RgbPanel />;
    case 'status':
      return <StatusPanel />;
    case 'bios':
      return <BiosPanel />;
  }
}

/** Handles taps / double taps / long presses on the 3D view. */
function useGestures() {
  const engine = useGame((s) => s.engine);
  const { layout } = useLayout();
  useEffect(() => {
    if (!engine) return;
    const off = engine.onGesture((e: GestureEvent) => {
      const s = useGame.getState();
      const ui = useUi.getState();
      setUi({ menu: null });
      const pick = e.pick;
      if (e.type === 'longpress') {
        if (pick) {
          audio.play('click');
          setUi({ menu: { x: e.x, y: e.y, pick } });
          if (navigator.vibrate) navigator.vibrate(15);
        }
        return;
      }
      if (e.type === 'doubletap') {
        if (pick?.kind === 'part') engine.focusSlot(pick.slot);
        else if (!pick) engine.cam.preset('default');
        return;
      }
      if (!pick) {
        if (s.selection) actions.select(null);
        engine.clearMarkers();
        return;
      }
      switch (pick.kind) {
        case 'part':
          actions.select({ kind: 'slot', slot: pick.slot });
          engine.clearMarkers();
          if (layout !== 'desktop' || ui.tab === 'parts') setUi({ tab: 'details' });
          break;
        case 'screw':
          actions.screw(pick.slot);
          break;
        case 'marker':
          if (s.selection?.kind === 'item') {
            const slot = actions.installItem(s.selection.itemId, pick.slot);
            if (slot) engine.clearMarkers();
          }
          break;
        case 'port': {
          const cables = requiredCables(s.build).filter((c) => (c.from === pick.anchor || c.to === pick.anchor) && !cableState(s.build, c.id).connected);
          const c = cables.find((x) => x.id === ui.activeCable) ?? cables[0];
          if (c) {
            actions.connect(c.id);
            setUi({ activeCable: null });
            toast(`Connected: ${c.label}`, 'success');
          }
          break;
        }
        case 'cable':
          setUi({ tab: 'cables', activeCable: pick.id });
          break;
        case 'panel':
          actions.panel(!s.build.panelOn);
          break;
        case 'power':
          powerButton();
          break;
      }
    });
    return () => {
      off();
    };
  }, [engine, layout]);
}

function ContextMenu() {
  const menu = useUi((s) => s.menu);
  const build = useGame((s) => s.build);
  const engine = useGame((s) => s.engine);
  if (!menu) return null;
  const close = () => setUi({ menu: null });
  const items: { label: string; on: () => void; danger?: boolean }[] = [];
  const p = menu.pick;
  if (p.kind === 'part' || p.kind === 'screw') {
    const slot = p.slot;
    const item = catalog.get(itemInSlot(build, slot));
    items.push({ label: 'Details', on: () => (actions.select({ kind: 'slot', slot }), setUi({ tab: 'details' })) });
    items.push({ label: 'Zoom to part', on: () => engine?.focusSlot(slot) });
    items.push({ label: 'Drive screws', on: () => actions.screw(slot, true) });
    if (slot === 'cpu') items.push({ label: 'Apply paste (pea)', on: () => actions.paste('pea') });
    if (slot === 'motherboard') items.push({ label: 'BIOS Flashback', on: () => actions.flashBios() });
    if (slot.startsWith('fan-')) {
      const d = build.fans[slot]?.direction;
      items.push({ label: `Flip to ${d === 'intake' ? 'exhaust' : 'intake'}`, on: () => actions.fanDirection(slot, d === 'intake' ? 'exhaust' : 'intake') });
    }
    items.push({ label: `Remove ${item?.name ?? slotLabel(slot)}`, on: () => actions.removeSlot(slot), danger: true });
  } else if (p.kind === 'panel') {
    items.push({ label: build.panelOn ? 'Remove side panel' : 'Close side panel', on: () => actions.panel(!build.panelOn) });
  } else if (p.kind === 'power') {
    items.push({ label: 'Press power button', on: powerButton });
  } else if (p.kind === 'cable') {
    const id = p.id;
    const st = cableState(build, id);
    items.push({ label: st.routed ? 'Unroute (main chamber)' : 'Route behind tray', on: () => actions.cable(id, { routed: !st.routed }) });
    items.push({ label: st.tied ? 'Remove cable ties' : 'Add cable ties', on: () => actions.cable(id, { tied: !st.tied }) });
    items.push({ label: 'Unplug', on: () => actions.cable(id, { connected: false }), danger: true });
  } else if (p.kind === 'port') {
    items.push({ label: 'Show cables for this port', on: () => setUi({ tab: 'cables' }) });
  }
  const x = Math.min(menu.x, window.innerWidth - 220);
  const y = Math.min(menu.y, window.innerHeight - items.length * 44 - 20);
  return (
    <div className="ctx-back" onPointerDown={close}>
      <div className="ctx" style={{ left: x, top: y }} onPointerDown={(e) => e.stopPropagation()}>
        {items.map((i) => (
          <button
            key={i.label}
            className={i.danger ? 'danger' : ''}
            onClick={() => {
              close();
              i.on();
            }}
          >
            {i.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function TopBar({ compact }: { compact: boolean }) {
  const b = useGame((s) => s.build);
  const mode = useGame((s) => s.mode);
  const career = useGame((s) => s.profile.career);
  const challengeId = useGame((s) => s.profile.challengeId);
  const r = useGame((s) => s.readings);
  const power = useGame((s) => s.power);
  const showFps = useGame((s) => s.settings.showFps);
  const engine = useGame((s) => s.engine);
  const status = compatStatus(checkBuild(b));
  const cost = buildCost(b);
  const order = career?.orders.find((o) => o.id === career.activeOrderId);
  const [fps, setFps] = useState(0);
  useEffect(() => {
    if (!showFps) return;
    const t = setInterval(() => setFps(engine?.measuredFps ?? 0), 500);
    return () => clearInterval(t);
  }, [showFps, engine]);
  return (
    <header className="topbar">
      <button className="icon-btn" onClick={() => actions.go('menu')} aria-label="Main menu">
        <Icon name="menu" />
      </button>
      <input className="build-name" value={b.name} onChange={(e) => actions.rename(e.target.value)} aria-label="Build name" />
      {!compact && <Badge kind="info">{mode === 'sandbox' ? 'Sandbox' : mode === 'career' ? `Career · Day ${career?.day}` : `Challenge · ${CHALLENGES.find((c) => c.id === challengeId)?.title ?? ''}`}</Badge>}
{!b.caseId ? (
        <Badge kind="muted">empty</Badge>
      ) : (
        <Badge kind={status === 'compatible' ? 'ok' : status === 'warning' ? 'warn' : 'bad'}>{status === 'compatible' ? <Icon name="check" size={12} /> : status === 'warning' ? '!' : <Icon name="close" size={12} />}{compact ? '' : ` ${status}`}</Badge>
      )}
      <span className={`cost ${order && cost > order.budget ? 'bad-text' : ''}`}>
        {formatPrice(cost)}
        {order ? ` / ${formatPrice(order.budget)}` : ''}
      </span>
      {mode === 'career' && career && <span className="money"><Icon name="wallet" size={15} /> {formatPrice(career.money)}</span>}
      {r && power !== 'off' && (
        <span className="temps">
          <b style={{ color: tempColor(r.cpuTemp) }}>CPU {r.cpuTemp.toFixed(0)}°</b> <b style={{ color: tempColor(r.gpuTemp) }}>GPU {r.gpuTemp.toFixed(0)}°</b>
        </span>
      )}
      {showFps && <span className="fps">{fps.toFixed(0)} fps</span>}
      <div className="grow" />
      <nav className="topnav">
        <button onClick={() => actions.go('store')}><Icon name="cart" />{compact ? '' : ' Store'}</button>
        <button onClick={() => actions.go('bench')}><Icon name="chart" />{compact ? '' : ' Benchmark'}</button>
        <button onClick={() => actions.go('showcase')}><Icon name="image" />{compact ? '' : ' Showcase'}</button>
        {mode === 'career' && <button onClick={() => actions.go('career')}><Icon name="briefcase" />{compact ? '' : ' Career'}</button>}
      </nav>
    </header>
  );
}

function ToolButton({ icon, label, onClick, active, disabled, title, compact }: { icon: IconName; label: string; onClick: () => void; active?: boolean; disabled?: boolean; title?: string; compact?: boolean }) {
  return (
    <button className={`tool ${active ? 'on' : ''}`} onClick={onClick} disabled={disabled} title={title ?? label} aria-label={label}>
      <span className="ti"><Icon name={icon} size={20} /></span>
      {!compact && <span className="tl">{label}</span>}
    </button>
  );
}

function Toolbar({ compact }: { compact: boolean }) {
  const b = useGame((s) => s.build);
  const power = useGame((s) => s.power);
  const assist = useGame((s) => s.settings.assist);
  const mode = useGame((s) => s.mode);
  const career = useGame((s) => s.profile.career);
  const engine = useGame((s) => s.engine);
  const airflow = useGame((s) => s.airflowViz);
  const past = useGame((s) => s.past.length);
  const future = useGame((s) => s.future.length);
  const [camOpen, setCamOpen] = useState(false);
  const [camMode, setCamMode] = useState<CameraMode>('orbit');
  const preset = (p: CameraPreset) => {
    engine?.cam.preset(p);
    setCamOpen(false);
  };
  const setMode = (m: CameraMode) => {
    engine?.cam.setMode(m);
    setCamMode(m);
    setCamOpen(false);
    if (m === 'free' || m === 'firstperson') toast(matchMedia('(pointer: coarse)').matches ? 'Drag to look around, pinch to move.' : 'WASD / arrow keys to move, Q/E up/down, drag to look.', 'info');
  };
  return (
    <div className="toolbar">
      <ToolButton compact={compact} icon="power" label={power === 'off' ? 'Power on' : 'Power off'} active={power !== 'off'} onClick={powerButton} />
      <ToolButton compact={compact} icon="panel" label={b.panelOn ? 'Open panel' : 'Close panel'} disabled={!b.caseId} onClick={() => actions.panel(!b.panelOn)} />
      <ToolButton compact={compact} icon="undo" label="Undo" disabled={!past} onClick={actions.undo} />
      <ToolButton compact={compact} icon="redo" label="Redo" disabled={!future} onClick={actions.redo} />
      <div className="tool-wrap">
        <ToolButton compact={compact} icon="video" label="Camera" active={camOpen} onClick={() => setCamOpen(!camOpen)} />
        {camOpen && (
          <div className="popover">
            <div className="pop-title">Views</div>
            {(['default', 'front', 'side', 'rear', 'top', 'interior', 'closeup'] as CameraPreset[]).map((p) => (
              <button key={p} onClick={() => preset(p)}>
                {p[0].toUpperCase() + p.slice(1)}
              </button>
            ))}
            <div className="pop-title">Mode</div>
            {(['orbit', 'free', 'firstperson', 'cinematic'] as CameraMode[]).map((m) => (
              <button key={m} className={camMode === m ? 'on' : ''} onClick={() => setMode(m)}>
                {m === 'firstperson' ? 'First person' : m[0].toUpperCase() + m.slice(1)}
              </button>
            ))}
            <button onClick={() => (engine?.focusMonitor(), setCamOpen(false))}>Look at monitor</button>
          </div>
        )}
      </div>
      <ToolButton compact={compact} icon="wind" label="Airflow" active={airflow} onClick={actions.toggleAirflow} />
      <div className="assist">
        <Seg<AssistMode>
          small
          value={assist}
          options={[
            { v: 'manual', label: compact ? 'M' : 'Manual', title: 'Manual: no snapping hints, screws and cables one at a time' },
            { v: 'assisted', label: compact ? 'A' : 'Assisted', title: 'Assisted: slot highlights, snapping, bulk cable actions' },
            { v: 'auto', label: compact ? 'Au' : 'Auto', title: 'Auto: screws driven automatically, one-click finishing' },
          ]}
          onChange={(v) => actions.setSettings({ assist: v })}
        />
      </div>
      {assist === 'auto' && <ToolButton compact={compact} icon="cog" label="Finish build" disabled={isAssembling() || !b.caseId} title="Paste, screws, cables, BIOS update and panel" onClick={finishAssembly} />}
      {mode === 'sandbox' && <ToolButton compact={compact} icon="bolt" label="Quick build" onClick={() => setUi({ quickBuild: true })} />}
      {mode === 'sandbox' && <ToolButton compact={compact} icon="folder" label="Builds" onClick={() => setUi({ savedBuilds: true })} />}
      {mode === 'career' && career?.activeOrderId && <ToolButton compact={compact} icon="box" label="Deliver" onClick={actions.deliver} />}
      {mode === 'challenge' && <ToolButton compact={compact} icon="flag" label="Submit" onClick={actions.submitChallenge} />}
    </div>
  );
}

function QuickBuild() {
  const open = useUi((s) => s.quickBuild);
  const b = useGame((s) => s.build);
  if (!open) return null;
  const close = () => setUi({ quickBuild: false });
  return (
    <Modal title="Quick build (auto-assembly)" onClose={close}>
      <p className="muted">Watch a reference parts list assemble itself step by step. {b.caseId ? 'Your current build will be replaced.' : ''}</p>
      <div className="preset-list">
        {PRESET_BUILDS.map((p) => (
          <button
            key={p.id}
            className="preset"
            onClick={() => {
              close();
              actions.newBuild();
              actions.rename(p.name);
              autoAssemble(p.parts, () => toast(`${p.name} assembled. Press Power to turn it on.`, 'success'));
            }}
          >
            <b>{p.name}</b>
            <span className="muted">{p.description}</span>
            <span className="tiny">{formatPrice(p.parts.reduce((a, id) => a + (catalog.get(id)?.price ?? 0), 0))}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function SavedBuilds() {
  const open = useUi((s) => s.savedBuilds);
  const saved = useGame((s) => s.profile.savedBuilds);
  if (!open) return null;
  const close = () => setUi({ savedBuilds: false });
  return (
    <Modal
      title="Build library"
      onClose={close}
      actions={
        <>
          <button onClick={() => actions.saveBuildCopy()}>Save current build</button>
          <button
            onClick={() => {
              actions.newBuild();
              close();
            }}
          >
            New empty build
          </button>
        </>
      }
    >
      {!saved.length && <p className="muted">No saved builds yet.</p>}
      <ul className="saved">
        {saved.map((sb) => {
          const p = resolve(sb);
          return (
            <li key={sb.id}>
              <div className="grow">
                <b>{sb.name}</b>
                <div className="tiny muted">
                  {[p.cpu?.name, p.gpu?.name].filter(Boolean).join(' · ') || 'empty'} · {formatPrice(buildCost(sb))} · {new Date(sb.updatedAt).toLocaleDateString()}
                </div>
              </div>
              <button
                onClick={() => {
                  actions.loadBuild(sb.id);
                  close();
                }}
              >
                Load
              </button>
              <button className="danger" onClick={() => actions.deleteSavedBuild(sb.id)}>
                Delete
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

function OrderBanner() {
  const career = useGame((s) => s.profile.career);
  const mode = useGame((s) => s.mode);
  if (mode !== 'career' || !career) return null;
  const o = career.orders.find((x) => x.id === career.activeOrderId);
  if (!o) return null;
  return (
    <div className="order-banner">
      <b>{o.customer}</b>: {o.title} · due day {o.deadline}
    </div>
  );
}

function SidePanel({ tabs, children }: { tabs: PanelTab[]; children?: ReactNode }) {
  const tab = useUi((s) => s.tab);
  const cur = tabs.includes(tab) ? tab : tabs[0];
  return (
    <aside className="side right">
      <div className="tabs">
        {TABS.filter((t) => tabs.includes(t.id)).map((t) => (
          <button key={t.id} className={cur === t.id ? 'on' : ''} onClick={() => setUi({ tab: t.id })} title={t.label}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="side-body">
        <PanelBody tab={cur} />
      </div>
      {children}
    </aside>
  );
}

function BottomSheet() {
  const tab = useUi((s) => s.tab);
  const sheet = useUi((s) => s.sheet);
  const cycle = () => setUi({ sheet: sheet === 'min' ? 'half' : sheet === 'half' ? 'full' : 'min' });
  return (
    <section className={`sheet ${sheet}`}>
      <button className="grabber" onClick={cycle} aria-label="Resize panel">
        <i />
      </button>
      <div className="tabs icons">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? 'on' : ''}
            onClick={() => setUi({ tab: t.id, sheet: sheet === 'min' ? 'half' : sheet })}
            aria-label={t.label}
          >
            <Icon name={t.icon} size={20} />
            <small>{t.label}</small>
          </button>
        ))}
      </div>
      {sheet !== 'min' && (
        <div className="sheet-body">
          <PanelBody tab={tab} />
        </div>
      )}
    </section>
  );
}

export function Workshop() {
  const { layout, portrait } = useLayout();
  const power = useGame((s) => s.power);
  useGestures();
  const sel = useGame((s) => s.selection);
  // auto-open the power/BIOS tab when booting
  useEffect(() => {
    if (power === 'bios' || power === 'noboot' || power === 'error') setUi({ tab: 'bios' });
  }, [power]);
  useEffect(() => {
    if (sel && layout !== 'desktop' && useUi.getState().tab === 'parts' && sel.kind === 'slot') setUi({ tab: 'details' });
  }, [sel, layout]);
  const sheet = layout === 'phone' || (layout === 'tablet' && portrait);
  const compact = layout === 'phone';
  return (
    <div className="hud workshop">
      <TopBar compact={compact} />
      <OrderBanner />
      {!sheet && (
        <aside className="side left">
          <InventoryPanel />
        </aside>
      )}
      {!sheet && <SidePanel tabs={['details', 'check', 'cables', 'rgb', 'status', 'bios']} />}
      <Toolbar compact={compact || layout === 'tablet'} />
      {sheet && <BottomSheet />}
      <ContextMenu />
      <QuickBuild />
      <SavedBuilds />
    </div>
  );
}
