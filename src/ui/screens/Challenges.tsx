import { actions, useGame } from '../../state/store';
import { CHALLENGES, dailyChallenge } from '../../game/challenges';
import { describeRequirement } from '../../game/evaluate';
import { Badge, Stars } from '../common/ui';
import { Icon } from '../common/Icon';

export function ChallengesScreen() {
  const best = useGame((s) => s.profile.challengeBest);
  const activeId = useGame((s) => s.profile.challengeId);
  const mode = useGame((s) => s.mode);
  const dailyDone = useGame((s) => s.profile.dailyDone);
  const daily = dailyChallenge();
  return (
    <div className="page">
      <header className="page-head">
        <button className="icon-btn" onClick={() => actions.go('menu')} aria-label="Menu">
          <Icon name="back" />
        </button>
        <h2>Challenges</h2>
        <div className="grow" />
        {mode === 'challenge' && activeId && (
          <button className="primary" onClick={() => actions.go('workshop')}>
            Continue current challenge
          </button>
        )}
      </header>
      <div className="daily">
        <Badge kind="warn">Daily · {daily.key}</Badge> <b>{daily.challenge.title}</b> – complete it today for +{daily.bonusXp} bonus XP {dailyDone === daily.key && <Badge kind="ok">done</Badge>}
      </div>
      <div className="challenge-grid">
        {CHALLENGES.map((c) => {
          const b = best[c.id];
          return (
            <article key={c.id} className={`challenge ${activeId === c.id && mode === 'challenge' ? 'active' : ''}`}>
              <div className="row between">
                <h3>{c.title}</h3>
                <Stars n={b?.stars ?? 0} of={3} />
              </div>
              <p>{c.description}</p>
              <ul className="reqs">
                {c.requirements.map((r, i) => (
                  <li key={i}>{describeRequirement(r)}</li>
                ))}
              </ul>
              <div className="tiny muted">
                Score: {c.scoreLabel} · ★ {c.stars.join(' / ')}
                {b ? ` · best ${b.score.toLocaleString()}` : ''}
              </div>
              <div className="row">
                <button className="primary" onClick={() => actions.startChallenge(c.id)}>
                  {activeId === c.id && mode === 'challenge' ? 'Restart' : 'Start'}
                </button>
                {daily.challenge.id === c.id && <Badge kind="warn">today's daily</Badge>}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
