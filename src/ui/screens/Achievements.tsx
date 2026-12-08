import { actions, level, useGame } from '../../state/store';
import { ACHIEVEMENTS } from '../../game/achievements';
import { xpForLevel } from '../../game/career';
import { Bar } from '../common/ui';
import { ACH_ICON, Icon } from '../common/Icon';

export function AchievementsScreen() {
  const p = useGame((s) => s.profile);
  const lvl = level();
  const hrs = Math.floor(p.stats.playSeconds / 3600);
  const mins = Math.floor((p.stats.playSeconds % 3600) / 60);
  return (
    <div className="page">
      <header className="page-head">
        <button className="icon-btn" onClick={() => actions.go('menu')} aria-label="Menu">
          <Icon name="back" />
        </button>
        <h2>Progress & achievements</h2>
      </header>
      <div className="stats-row">
        <div className="stat">
          <small>Level</small>
          <b>{lvl}</b>
          <Bar value={p.xp - xpForLevel(lvl)} max={xpForLevel(lvl + 1) - xpForLevel(lvl)} />
          <small className="muted">
            {p.xp} XP · next level at {xpForLevel(lvl + 1)}
          </small>
        </div>
        <div className="stat">
          <small>Components installed</small>
          <b>{p.stats.installs}</b>
        </div>
        <div className="stat">
          <small>POST / boots</small>
          <b>
            {p.stats.posts} / {p.stats.boots}
          </b>
        </div>
        <div className="stat">
          <small>Benchmarks</small>
          <b>{p.stats.benches}</b>
        </div>
        <div className="stat">
          <small>Screenshots</small>
          <b>{p.stats.screenshots}</b>
        </div>
        <div className="stat">
          <small>Play time</small>
          <b>
            {hrs}h {mins}m
          </b>
        </div>
      </div>
      <h3>
        Achievements {p.achievements.length}/{ACHIEVEMENTS.length}
      </h3>
      <div className="ach-grid">
        {ACHIEVEMENTS.map((a) => {
          const got = p.achievements.includes(a.id);
          return (
            <div key={a.id} className={`ach ${got ? 'got' : ''}`}>
              <span className="icon"><Icon name={got ? (ACH_ICON[a.id] ?? 'trophy') : 'lock'} size={26} /></span>
              <div>
                <b>{a.title}</b>
                <p className="tiny muted">{a.description}</p>
                <small>+{a.xp} XP</small>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
