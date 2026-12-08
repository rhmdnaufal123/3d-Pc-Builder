import { useEffect, useMemo, useRef, useState } from 'react';
import { actions, available, level, toast, useGame } from '../../state/store';
import { catalog, formatPrice } from '../../data/catalog';
import { CATEGORIES, CATEGORY_LABEL, type Category, type HardwareItem } from '../../types/hardware';
import { itemFitsBuild } from '../../core/compatibility';
import { itemPerfScore } from '../../core/performance';
import { ProductPreview } from '../../engine/preview';
import { Badge, Modal, Thumb, useLayout } from '../common/ui';
import { ItemSpecs, specRows } from '../panels/Detail';
import { maxTier } from '../../game/career';
import { Icon } from '../common/Icon';

type Sort = 'price-asc' | 'price-desc' | 'perf' | 'newest' | 'name';

function Preview3D({ item }: { item: HardwareItem }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pv = useRef<ProductPreview | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    try {
      pv.current = new ProductPreview(ref.current);
    } catch {
      pv.current = null;
    }
    return () => {
      pv.current?.dispose();
      pv.current = null;
    };
  }, []);
  useEffect(() => {
    pv.current?.show(item);
  }, [item]);
  return <canvas ref={ref} className="preview3d" aria-label={`3D preview of ${item.name}`} />;
}

function ProductDetail({ item, onClose }: { item: HardwareItem; onClose: () => void }) {
  const mode = useGame((s) => s.mode);
  const build = useGame((s) => s.build);
  const compare = useGame((s) => s.compare);
  const desk = useGame((s) => s.profile.desk);
  useGame((s) => s.profile.career);
  const price = actions.price(item.id);
  const deal = actions.deals()[item.id];
  const stock = actions.stock(item.id);
  const lock = actions.locked(item);
  const fit = itemFitsBuild(build, item);
  const deskItem = item.category === 'monitor' || item.category === 'peripheral';
  const owned = mode === 'career' ? (useGame.getState().profile.career?.inventory[item.id] ?? 0) : Infinity;
  const onDesk = desk.includes(item.id);
  const toggleDesk = () => {
    if (onDesk) return actions.setDesk(desk.filter((d) => d !== item.id));
    if (owned <= 0) return toast('Buy it first to put it on your desk.', 'warn');
    const sameKind = (d: string) => {
      const x = catalog.get(d);
      if (!x) return false;
      if (item.category === 'monitor') return x.category === 'monitor';
      return x.category === 'peripheral' && item.category === 'peripheral' && x.specs.kind === item.specs.kind;
    };
    actions.setDesk([...desk.filter((d) => !sameKind(d)), item.id]);
  };
  return (
    <Modal title={item.name} onClose={onClose} wide>
      <div className="product">
        <div className="product-media">
          <Preview3D item={item} />
          <p className="tiny muted center">Drag to rotate · pinch / scroll to zoom</p>
        </div>
        <div className="product-info">
          <div className="price-line">
            <span className="price">{formatPrice(price)}</span>
            {deal && <Badge kind="warn">−{Math.round(deal * 100)}% deal</Badge>}
            {mode === 'career' && <Badge kind={stock > 0 ? 'ok' : 'bad'}>{stock > 0 ? `${stock} in stock` : 'Out of stock'}</Badge>}
            {mode === 'career' && owned > 0 && <Badge kind="info">You own {owned}</Badge>}
          </div>
          {!deskItem && <div>{fit.ok ? <Badge kind="ok">Fits your current build</Badge> : <Badge kind="bad">{fit.reason}</Badge>}</div>}
          {lock && <p className="warn-text">{lock}</p>}
          <div className="row wrap">
            <button className="primary" disabled={!!lock || stock <= 0} onClick={() => actions.addToCart(item.id)}>
              Add to cart
            </button>
            <button onClick={() => actions.toggleCompare(item.id)}>{compare.includes(item.id) ? 'Remove from compare' : 'Compare'}</button>
            {deskItem && <button onClick={toggleDesk}>{onDesk ? 'Remove from desk' : 'Put on desk'}</button>}
            {mode === 'career' && owned > 0 && available(item.id) > 0 && <button onClick={() => actions.sell(item.id)}>Sell one (60%)</button>}
          </div>
          <ItemSpecs item={item} />
        </div>
      </div>
    </Modal>
  );
}

function CompareModal({ onClose }: { onClose: () => void }) {
  const ids = useGame((s) => s.compare);
  const items = ids.map((i) => catalog.get(i)!).filter(Boolean);
  const keys = [...new Set(items.flatMap((i) => specRows(i).map(([k]) => k)))];
  const row = (i: HardwareItem, k: string) => specRows(i).find(([x]) => x === k)?.[1] ?? '—';
  return (
    <Modal title="Compare" onClose={onClose} wide actions={<button onClick={() => (useGame.setState({ compare: [] }), onClose())}>Clear</button>}>
      <div className="table-wrap">
        <table className="compare">
          <thead>
            <tr>
              <th />
              {items.map((i) => (
                <th key={i.id}>
                  <Thumb item={i} size={48} />
                  <div>{i.name}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>Price</th>
              {items.map((i) => (
                <td key={i.id}>{formatPrice(actions.price(i.id))}</td>
              ))}
            </tr>
            <tr>
              <th>Perf. index (sim.)</th>
              {items.map((i) => (
                <td key={i.id}>{itemPerfScore(i).toFixed(0) || '—'}</td>
              ))}
            </tr>
            {keys.map((k) => (
              <tr key={k}>
                <th>{k}</th>
                {items.map((i) => (
                  <td key={i.id}>{row(i, k)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

function Cart({ onClose }: { onClose: () => void }) {
  const cart = useGame((s) => s.cart);
  const mode = useGame((s) => s.mode);
  const money = useGame((s) => s.profile.career?.money ?? 0);
  const entries = Object.entries(cart);
  const total = actions.cartTotal();
  return (
    <Modal
      title="Cart"
      onClose={onClose}
      actions={
        <>
          <span className="grow">
            Total <b>{formatPrice(total)}</b>
            {mode === 'career' && <small className={total > money ? 'bad-text' : 'muted'}> · balance {formatPrice(money)}</small>}
          </span>
          <button
            className="primary"
            disabled={!entries.length}
            onClick={() => {
              actions.checkout();
              onClose();
            }}
          >
            {mode === 'career' ? 'Buy' : 'Install into build'}
          </button>
        </>
      }
    >
      {mode !== 'career' && <p className="tiny muted">Sandbox & challenges: parts are free. "Install into build" places every cart item into the first compatible slot.</p>}
      {!entries.length && <p className="muted">Your cart is empty.</p>}
      <ul className="cart">
        {entries.map(([id, n]) => {
          const it = catalog.get(id)!;
          return (
            <li key={id}>
              <Thumb item={it} size={40} />
              <span className="grow">{it.name}</span>
              <div className="qty">
                <button onClick={() => actions.setCartQty(id, n - 1)} aria-label="Less"><Icon name="minus" size={14} /></button>
                <b>{n}</b>
                <button onClick={() => actions.setCartQty(id, n + 1)} aria-label="More"><Icon name="plus" size={14} /></button>
              </div>
              <span className="price">{formatPrice(actions.price(id) * n)}</span>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

export function StoreScreen() {
  const mode = useGame((s) => s.mode);
  const build = useGame((s) => s.build);
  const cart = useGame((s) => s.cart);
  const compare = useGame((s) => s.compare);
  const career = useGame((s) => s.profile.career);
  const imported = useGame((s) => s.profile.imported.length);
  const { layout } = useLayout();
  const [cat, setCat] = useState<Category | 'all' | 'deals'>('all');
  const [q, setQ] = useState('');
  const [brand, setBrand] = useState('');
  const [maxPrice, setMaxPrice] = useState(0);
  const [fitsOnly, setFitsOnly] = useState(false);
  const [stockOnly, setStockOnly] = useState(false);
  const [sort, setSort] = useState<Sort>('price-asc');
  const [detail, setDetail] = useState<HardwareItem | null>(null);
  const [showCart, setShowCart] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(layout === 'desktop');
  const deals = actions.deals();
  const tier = mode === 'career' ? maxTier(level()) : 5;

  const items = useMemo(() => {
    const ql = q.trim().toLowerCase();
    let list = catalog.all();
    if (cat === 'deals') list = list.filter((i) => deals[i.id]);
    else if (cat !== 'all') list = list.filter((i) => i.category === cat);
    if (ql) list = list.filter((i) => `${i.brand} ${i.name} ${i.model} ${i.category}`.toLowerCase().includes(ql));
    if (brand) list = list.filter((i) => i.brand === brand);
    if (maxPrice > 0) list = list.filter((i) => actions.price(i.id) <= maxPrice);
    if (fitsOnly) list = list.filter((i) => itemFitsBuild(build, i).ok);
    if (stockOnly) list = list.filter((i) => actions.stock(i.id) > 0);
    const s = [...list];
    s.sort((a, b) => {
      switch (sort) {
        case 'price-asc':
          return actions.price(a.id) - actions.price(b.id);
        case 'price-desc':
          return actions.price(b.id) - actions.price(a.id);
        case 'perf':
          return itemPerfScore(b) - itemPerfScore(a);
        case 'newest':
          return b.releaseYear - a.releaseYear;
        case 'name':
          return a.name.localeCompare(b.name);
      }
    });
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, q, brand, maxPrice, fitsOnly, stockOnly, sort, build, mode, career?.day, career?.stock, imported]);

  const cartCount = Object.values(cart).reduce((a, b) => a + b, 0);
  return (
    <div className="page store">
      <header className="page-head">
        <button className="icon-btn" onClick={() => actions.go('workshop')} aria-label="Back to workshop">
          <Icon name="back" />
        </button>
        <h2>Hardware Store</h2>
        {mode === 'career' && career && (
          <span className="money">
            <Icon name="wallet" size={15} /> {formatPrice(career.money)} · Day {career.day} · tier ≤ {tier}
          </span>
        )}
        <div className="grow" />
        <button disabled={compare.length < 2} onClick={() => setShowCompare(true)}>
          Compare ({compare.length})
        </button>
        <button className="primary" onClick={() => setShowCart(true)}>
          <Icon name="cart" /> {cartCount}
        </button>
      </header>
      <div className="store-search">
        <input className="search" placeholder="Search 170+ products…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button onClick={() => setFiltersOpen(!filtersOpen)}>{filtersOpen ? 'Hide filters' : 'Filters'}</button>
      </div>
      <div className="cat-tabs scroll">
        <button className={cat === 'all' ? 'on' : ''} onClick={() => setCat('all')}>
          All
        </button>
        <button className={cat === 'deals' ? 'on' : ''} onClick={() => setCat('deals')}>
          <Icon name="tag" size={14} /> Deals
        </button>
        {CATEGORIES.map((c) => (
          <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>
            {CATEGORY_LABEL[c]}
          </button>
        ))}
      </div>
      {filtersOpen && (
        <div className="filters">
          <label>
            Brand
            <select value={brand} onChange={(e) => setBrand(e.target.value)}>
              <option value="">All brands</option>
              {catalog.brands(cat === 'all' || cat === 'deals' ? undefined : cat).map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
          <label>
            Max price
            <select value={maxPrice} onChange={(e) => setMaxPrice(Number(e.target.value))}>
              <option value={0}>Any</option>
              {[50, 100, 200, 300, 500, 800, 1200, 2000].map((p) => (
                <option key={p} value={p}>
                  ≤ ${p}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sort
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="price-asc">Price: low to high</option>
              <option value="price-desc">Price: high to low</option>
              <option value="perf">Performance</option>
              <option value="newest">Newest</option>
              <option value="name">Name</option>
            </select>
          </label>
          <label className="chk">
            <input type="checkbox" checked={fitsOnly} onChange={(e) => setFitsOnly(e.target.checked)} /> Fits my build
          </label>
          {mode === 'career' && (
            <label className="chk">
              <input type="checkbox" checked={stockOnly} onChange={(e) => setStockOnly(e.target.checked)} /> In stock
            </label>
          )}
        </div>
      )}
      <div className="grid">
        {!items.length && <p className="muted">No products match these filters.</p>}
        {items.map((i) => {
          const deal = deals[i.id];
          const stock = actions.stock(i.id);
          const locked = i.tier > tier;
          const fit = itemFitsBuild(build, i);
          return (
            <article key={i.id} className={`card ${locked ? 'locked' : ''}`} onClick={() => setDetail(i)}>
              <Thumb item={i} size={layout === 'phone' ? 64 : 96} />
              <div className="card-body">
                <div className="tiny muted">
                  {CATEGORY_LABEL[i.category]} · {i.brand}
                </div>
                <h3>{i.name}</h3>
                <div className="row between">
                  <span className="price">{formatPrice(actions.price(i.id))}</span>
                  {deal && <Badge kind="warn">−{Math.round(deal * 100)}%</Badge>}
                </div>
                <div className="row wrap tiny">
                  {mode === 'career' && <Badge kind={stock > 0 ? 'muted' : 'bad'}>{stock > 0 ? `${stock} left` : 'sold out'}</Badge>}
                  {locked && <Badge kind="bad"><Icon name="lock" size={11} /> Lv {(i.tier - 1) * 2 + 1}</Badge>}
                  {!['monitor', 'peripheral'].includes(i.category) && !fit.ok && <Badge kind="bad">no fit</Badge>}
                </div>
              </div>
              <button
                className="add"
                disabled={locked || stock <= 0}
                aria-label={`Add ${i.name} to cart`}
                onClick={(e) => {
                  e.stopPropagation();
                  actions.addToCart(i.id);
                }}
              >
                <Icon name="plus" />
              </button>
            </article>
          );
        })}
      </div>
      {detail && <ProductDetail item={detail} onClose={() => setDetail(null)} />}
      {showCart && <Cart onClose={() => setShowCart(false)} />}
      {showCompare && <CompareModal onClose={() => setShowCompare(false)} />}
    </div>
  );
}
