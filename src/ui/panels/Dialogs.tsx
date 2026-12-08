import { actions, useGame } from '../../state/store';
import { formatPrice } from '../../data/catalog';
import { Modal, Stars } from '../common/ui';
import { Icon } from '../common/Icon';

export function Dialogs() {
  const d = useGame((s) => s.dialog);
  if (!d) return null;
  const close = () => actions.dialog(null);
  switch (d.kind) {
    case 'confirm':
      return (
        <Modal
          title={d.title}
          onClose={close}
          actions={
            <>
              <button onClick={close}>Cancel</button>
              <button
                className="danger"
                onClick={() => {
                  close();
                  d.onYes();
                }}
              >
                {d.yes}
              </button>
            </>
          }
        >
          <p>{d.text}</p>
        </Modal>
      );
    case 'delivery': {
      const r = d.result;
      return (
        <Modal title={r.blocked ? 'Delivery refused' : `Delivered to ${d.order.customer}`} onClose={close} actions={<button className="primary" onClick={close}>OK</button>}>
          {r.blocked ? (
            <p className="bad-text">{r.blocked}</p>
          ) : (
            <>
              <div className="center">
                <Stars n={r.rating} />
                <div className="muted">{r.rating.toFixed(1)} / 5</div>
              </div>
              <div className="kv">
                <span>Customer paid</span>
                <b>{formatPrice(r.payment)}</b>
                <span>Parts used</span>
                <b>{formatPrice(r.partsValue)}</b>
                <span>Profit</span>
                <b className={r.profit >= 0 ? 'ok-text' : 'bad-text'}>{formatPrice(r.profit)}</b>
                <span>Reputation</span>
                <b>{r.repDelta >= 0 ? '+' : ''}{r.repDelta.toFixed(0)}</b>
                <span>XP</span>
                <b>+{r.xp}</b>
              </div>
            </>
          )}
          <h4>Requirements</h4>
          <ul className="checklist">
            {r.lines.map((l) => (
              <li key={l.label} className={l.ok ? 'ok' : 'fail'}>
                <span>{l.ok ? <Icon name="check" size={14} /> : <Icon name="close" size={14} />}</span> {l.label} <small className="muted">({l.value})</small>
              </li>
            ))}
          </ul>
          {r.notes.length > 0 && (
            <ul className="notes">
              {r.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </Modal>
      );
    }
    case 'challenge': {
      const r = d.result;
      return (
        <Modal title={`${d.title} – ${r.passed ? 'passed!' : 'not yet'}`} onClose={close} actions={<button className="primary" onClick={close}>OK</button>}>
          {r.passed && (
            <div className="center">
              <Stars n={r.stars} of={3} />
              <div className="muted">Score {r.score.toLocaleString()}</div>
              {d.daily && <div className="ok-text">Daily challenge complete – bonus XP awarded.</div>}
            </div>
          )}
          {r.blocked && <p className="bad-text">{r.blocked}</p>}
          <ul className="checklist">
            {r.lines.map((l) => (
              <li key={l.label} className={l.ok ? 'ok' : 'fail'}>
                <span>{l.ok ? <Icon name="check" size={14} /> : <Icon name="close" size={14} />}</span> {l.label} <small className="muted">({l.value})</small>
              </li>
            ))}
          </ul>
        </Modal>
      );
    }
    default:
      return null;
  }
}
