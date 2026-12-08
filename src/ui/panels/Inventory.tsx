import { useMemo, useRef, useState } from 'react';
import { actions, available, inventoryItems, toast, useGame } from '../../state/store';
import { CATEGORIES, CATEGORY_LABEL, type Category, type HardwareItem } from '../../types/hardware';
import { formatPrice } from '../../data/catalog';
import { candidateSlots } from '../../core/assembly';
import { canInstall, itemFitsBuild } from '../../core/compatibility';
import { Badge, Thumb } from '../common/ui';
import { audio } from '../../audio/audio';
import type { DragCandidate } from '../../engine/Engine';
import { Icon } from '../common/Icon';

const BUILD_CATS: Category[] = CATEGORIES.filter((c) => c !== 'monitor' && c !== 'peripheral');

export function dragCandidates(itemId: string): DragCandidate[] {
  const s = useGame.getState();
  const item = (inventoryItems().find((i) => i.id === itemId) ?? null) as HardwareItem | null;
  if (!item) return [];
  return candidateSlots(s.build, item).map((slot) => {
    const c = canInstall(s.build, slot, item);
    return { slot, ok: c.ok, reason: c.reason };
  });
}

/** Parts the player can install: drag onto the 3D view, or tap to select and see where it goes. */
export function InventoryPanel({ compact }: { compact?: boolean }) {
  const build = useGame((s) => s.build);
  const mode = useGame((s) => s.mode);
  const selection = useGame((s) => s.selection);
  const inv = useGame((s) => s.profile.career?.inventory);
  const catRev = useGame((s) => s.profile.imported.length);
  const engine = useGame((s) => s.engine);
  const [cat, setCat] = useState<Category | 'all'>('case');
  const [q, setQ] = useState('');
  const [onlyFits, setOnlyFits] = useState(false);
  const drag = useRef<{ id: string; sx: number; sy: number; started: boolean; pointer: number } | null>(null);

  const items = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return inventoryItems()
      .filter((i) => BUILD_CATS.includes(i.category))
      .filter((i) => cat === 'all' || i.category === cat)
      .filter((i) => !ql || `${i.brand} ${i.name} ${i.model}`.toLowerCase().includes(ql))
      .map((i) => ({ i, fit: itemFitsBuild(build, i), n: available(i.id) }))
      .filter((x) => !onlyFits || x.fit.ok)
      .sort((a, b) => Number(b.fit.ok) - Number(a.fit.ok) || a.i.price - b.i.price);
  }, [build, cat, q, onlyFits, mode, inv, catRev]);

  const onDown = (e: React.PointerEvent, id: string, handle: boolean) => {
    // mouse: drag anywhere; touch: only from the drag handle (so lists still scroll)
    if (e.pointerType !== 'mouse' && !handle) return;
    drag.current = { id, sx: e.clientX, sy: e.clientY, started: false, pointer: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (handle) e.preventDefault();
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !engine || d.pointer !== e.pointerId) return;
    if (!d.started && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 8) {
      d.started = true;
      const c = dragCandidates(d.id);
      if (!c.length) {
        drag.current = null;
        toast(itemFitsBuild(useGame.getState().build, inventoryItems().find((i) => i.id === d.id)!).reason ?? 'Nowhere to install this yet.', 'warn');
        return;
      }
      engine.dragStart(d.id, c);
      document.body.classList.add('dragging');
    }
    if (d.started) engine.dragMove(e.clientX, e.clientY);
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    document.body.classList.remove('dragging');
    if (!d || d.pointer !== e.pointerId) return;
    if (!d.started) return; // treated as click
    const snap = engine?.dragEnd();
    if (!snap) return;
    if (!snap.ok) {
      toast(snap.reason ?? 'Does not fit there.', 'warn');
      audio.play('error');
      return;
    }
    actions.installItem(d.id, snap.slot);
  };
  const onCancel = () => {
    drag.current = null;
    document.body.classList.remove('dragging');
    engine?.dragCancel();
  };

  const select = (id: string) => {
    actions.select({ kind: 'item', itemId: id });
    engine?.clearMarkers();
    const c = dragCandidates(id);
    if (c.length && useGame.getState().settings.assist !== 'manual') engine?.showSlotHighlights(id, c);
  };

  return (
    <div className={`inventory ${compact ? 'compact' : ''}`}>
      <div className="inv-head">
        <input className="search" placeholder={mode === 'career' ? 'Search inventory…' : 'Search parts…'} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="chk" title="Only show parts that fit the current build">
          <input type="checkbox" checked={onlyFits} onChange={(e) => setOnlyFits(e.target.checked)} /> fits
        </label>
      </div>
      <div className="cat-tabs" role="tablist">
        <button className={cat === 'all' ? 'on' : ''} onClick={() => setCat('all')}>
          All
        </button>
        {BUILD_CATS.map((c) => (
          <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>
            {CATEGORY_LABEL[c]}
          </button>
        ))}
      </div>
      <div className="inv-list">
        {!items.length && (
          <div className="empty">
            {mode === 'career' ? (
              <>
                No parts here. <button onClick={() => actions.go('store')}>Buy parts in the store</button>
              </>
            ) : (
              'No matching parts.'
            )}
          </div>
        )}
        {items.map(({ i, fit, n }) => (
          <div
            key={i.id}
            className={`inv-item ${selection?.kind === 'item' && selection.itemId === i.id ? 'sel' : ''} ${fit.ok ? '' : 'nofit'}`}
            onPointerDown={(e) => onDown(e, i.id, false)}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onCancel}
            onClick={() => select(i.id)}
            title={fit.ok ? 'Drag onto the PC or tap to select' : fit.reason}
          >
            <Thumb item={i} size={compact ? 44 : 52} />
            <div className="grow">
              <div className="name">{i.name}</div>
              <div className="meta">
                <span className="muted">{i.brand}</span>
                {mode !== 'career' ? <span>{formatPrice(i.price)}</span> : <span>×{n}</span>}
                {fit.ok ? <Badge kind="ok">fits</Badge> : <Badge kind="bad">{short(fit.reason)}</Badge>}
              </div>
            </div>
            <button
              className="drag-handle"
              aria-label={`Drag ${i.name}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                onDown(e, i.id, true);
              }}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onCancel}
              onClick={(e) => e.stopPropagation()}
            >
              <Icon name="grip" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function short(r?: string) {
  if (!r) return 'no fit';
  return r.length > 26 ? r.slice(0, 24) + '…' : r;
}
