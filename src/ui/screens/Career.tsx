import { useState } from 'react';
import { actions, available, level, useGame } from '../../state/store';
import { catalog, formatPrice } from '../../data/catalog';
import { describeRequirement } from '../../game/evaluate';
import { UPGRADES, xpForLevel } from '../../game/career';
import { THEMES } from '../../engine/environment';
import { Badge, Bar, Empty, Seg, Stars, Thumb } from '../common/ui';
import { CATEGORY_LABEL } from '../../types/hardware';
import { Icon } from '../common/Icon';

type Tab = 'orders' | 'inventory' | 'upgrades' | 'history';

export function CareerScreen() {
  const c = useGame((s) => s.profile.career);
  const xp = useGame((s) => s.profile.xp);
  const mode = useGame((s) => s.mode);
  const [tab, setTab] = useState<Tab>('orders');
  if (!c || mode !== 'career') {
    return (
      <div className="page">
        <header className="page-head">
          <button className="icon-btn" onClick={() => actions.go('menu')}>
            <Icon name="back" />
          </button>
          <h2>Career</h2>
        </header>
        <Empty>
          <button
            className="primary big"
            onClick={() => {
              actions.setMode('career');
            }}
          >
            {c ? 'Continue career' : 'Start career'}
          </button>
        </Empty>
      </div>
    );
  }
  const lvl = level();
  const active = c.orders.find((o) => o.id === c.activeOrderId);
  const open = c.orders.filter((o) => o.status === 'open');
  const inv = Object.entries(c.inventory).filter(([, n]) => n > 0);
  return (
    <div className="page career">
      <header className="page-head">
        <button className="icon-btn" onClick={() => actions.go('menu')} aria-label="Menu">
          <Icon name="back" />
        </button>
        <h2>PC Shop · Day {c.day}</h2>
        <div className="grow" />
        <button onClick={() => actions.go('store')}><Icon name="cart" /> Store</button>
        <button className="primary" onClick={() => actions.go('workshop')}>
          <Icon name="wrench" /> Workbench
        </button>
      </header>
      <div className="stats-row">
        <div className="stat">
          <small>Balance</small>
          <b className={c.money < 0 ? 'bad-text' : ''}>{formatPrice(c.money)}</b>
        </div>
        <div className="stat">
          <small>Reputation</small>
          <b>{Math.round(c.reputation)}/100</b>
          <Bar value={c.reputation} />
        </div>
        <div className="stat">
          <small>Level {lvl}</small>
          <b>{xp} XP</b>
          <Bar value={xp - xpForLevel(lvl)} max={xpForLevel(lvl + 1) - xpForLevel(lvl)} />
        </div>
        <div className="stat">
          <small>Orders</small>
          <b>
            {c.completed} done · {c.failed} failed
          </b>
        </div>
        <button className="stat action" onClick={() => actions.dialog({ kind: 'confirm', title: 'End the day?', text: `Rent of ${formatPrice(40 + c.upgrades.length * 10)} is due. The store restocks, new customers arrive and open orders past their deadline expire.`, yes: 'End day', onYes: actions.endDay })}>
          <Icon name="moon" /> End day
        </button>
      </div>
      <Seg<Tab>
        value={tab}
        options={[
          { v: 'orders', label: `Orders (${open.length})` },
          { v: 'inventory', label: `Inventory (${inv.length})` },
          { v: 'upgrades', label: 'Upgrades' },
          { v: 'history', label: 'History' },
        ]}
        onChange={setTab}
      />
      {tab === 'orders' && (
        <div className="orders">
          {active && (
            <div className="order active">
              <div className="row between">
                <h3>
                  <i className="avatar" style={{ background: active.avatar }} /> {active.customer} – {active.title}
                </h3>
                <Badge kind={c.day > active.deadline ? 'bad' : 'info'}>due day {active.deadline}</Badge>
              </div>
              <p>{active.brief}</p>
              <ul className="reqs">
                {active.requirements.map((r, i) => (
                  <li key={i}>{describeRequirement(r)}</li>
                ))}
              </ul>
              <div className="row wrap">
                <span>
                  Budget <b>{formatPrice(active.budget)}</b> · labour fee <b>{formatPrice(active.fee)}</b>
                </span>
                <div className="grow" />
                <button onClick={() => actions.go('workshop')}>Go to workbench</button>
                <button className="primary" onClick={actions.deliver}>
                  <Icon name="box" /> Deliver
                </button>
                <button className="danger" onClick={() => actions.dialog({ kind: 'confirm', title: 'Abandon order?', text: 'You lose 4 reputation. Parts stay in your inventory.', yes: 'Abandon', onYes: actions.abandonOrder })}>
                  Abandon
                </button>
              </div>
            </div>
          )}
          {!open.length && <Empty>No open orders. End the day for new customers.</Empty>}
          {open.map((o) => (
            <div key={o.id} className="order">
              <div className="row between">
                <h3>
                  <i className="avatar" style={{ background: o.avatar }} /> {o.customer} – {o.title}
                </h3>
                <Badge kind="muted">due day {o.deadline}</Badge>
              </div>
              <p>{o.brief}</p>
              <ul className="reqs">
                {o.requirements.map((r, i) => (
                  <li key={i}>{describeRequirement(r)}</li>
                ))}
              </ul>
              <div className="row wrap">
                <span>
                  Budget <b>{formatPrice(o.budget)}</b> · fee <b>{formatPrice(o.fee)}</b>
                </span>
                <div className="grow" />
                <button className="primary" disabled={!!active} onClick={() => actions.acceptOrder(o.id)}>
                  Accept
                </button>
              </div>
            </div>
          ))}
          <p className="tiny muted">Customers pay the parts (up to their budget) plus your labour fee scaled by their rating. Parts you buy are paid from your balance.</p>
        </div>
      )}
      {tab === 'inventory' && (
        <div className="inv-table">
          {!inv.length && <Empty>Your shelves are empty – buy parts in the store.</Empty>}
          {inv.map(([id, n]) => {
            const it = catalog.get(id);
            if (!it) return null;
            const free = available(id);
            return (
              <div key={id} className="inv-row">
                <Thumb item={it} size={44} />
                <div className="grow">
                  <b>{it.name}</b>
                  <div className="tiny muted">
                    {CATEGORY_LABEL[it.category]} · owned {n} · {Number.isFinite(free) ? `${Math.min(n, free)} spare` : ''}
                  </div>
                </div>
                <button disabled={free <= 0} onClick={() => actions.sell(id)}>
                  Sell {formatPrice(Math.round(it.price * 0.6))}
                </button>
              </div>
            );
          })}
        </div>
      )}
      {tab === 'upgrades' && (
        <div className="upgrades">
          {UPGRADES.map((u) => {
            const owned = c.upgrades.includes(u.id);
            return (
              <div key={u.id} className={`upgrade ${owned ? 'owned' : ''}`}>
                <div className="grow">
                  <b>{u.name}</b>
                  <p className="muted">{u.description}</p>
                </div>
                {owned ? (
                  <Badge kind="ok">Owned</Badge>
                ) : (
                  <button className="primary" disabled={lvl < u.level || c.money < u.price} onClick={() => actions.buyUpgrade(u.id)}>
                    {lvl < u.level ? `Level ${u.level}` : formatPrice(u.price)}
                  </button>
                )}
              </div>
            );
          })}
          <h4>Workshop themes</h4>
          <p className="tiny muted">Themes unlock with your player level and are chosen in Settings.</p>
          <div className="row wrap">
            {THEMES.map((t) => (
              <Badge key={t.id} kind={lvl >= t.unlockLevel || (t.id === 'luxury' && c.upgrades.includes('showroom')) ? 'ok' : 'muted'}>
                {t.name} · Lv {t.unlockLevel}
              </Badge>
            ))}
          </div>
        </div>
      )}
      {tab === 'history' && (
        <div className="history">
          {!c.history.length && <Empty>No deliveries yet.</Empty>}
          <ul>
            {c.history.map((h, i) => (
              <li key={i}>
                Day {h.day}: <b>{h.title}</b> for {h.customer} · <Stars n={h.rating} /> · <span className={h.profit >= 0 ? 'ok-text' : 'bad-text'}>{formatPrice(h.profit)}</span>
              </li>
            ))}
          </ul>
          <button className="danger" onClick={() => actions.dialog({ kind: 'confirm', title: 'Start a new career?', text: 'Your current shop, money, inventory and reputation are reset. XP and achievements are kept.', yes: 'Start over', onYes: actions.newCareer })}>
            Start a new career
          </button>
        </div>
      )}
    </div>
  );
}
