import { useEffect } from 'react';
import { actions, level, useGame } from '../../state/store';
import { levelFromXp, xpForLevel } from '../../game/career';
import { formatPrice } from '../../data/catalog';
import { dailyChallenge } from '../../game/challenges';
import { Logo } from '../common/Icon';

export function MainMenu() {
  const profile = useGame((s) => s.profile);
  const engine = useGame((s) => s.engine);
  useEffect(() => {
    engine?.cam.setMode('cinematic');
    return () => engine?.cam.setMode('orbit');
  }, [engine]);
  const lvl = levelFromXp(profile.xp);
  const cur = xpForLevel(lvl);
  const next = xpForLevel(lvl + 1);
  const daily = dailyChallenge();
  const start = (mode: 'sandbox' | 'career') => {
    actions.setMode(mode);
    actions.go(mode === 'career' ? 'career' : 'workshop');
  };
  return (
    <div className="menu">
      <div className="menu-panel">
        <div className="brand">
          <Logo size={52} />
          <div>
            <h1>PC Builder Simulator 3D</h1>
            <p className="muted">Build, wire, boot, benchmark and show off real-world hardware.</p>
          </div>
        </div>
        <div className="profile-card">
          <div className="lvl">Lv {level()}</div>
          <div className="grow">
            <div className="xpbar">
              <div style={{ width: `${((profile.xp - cur) / (next - cur)) * 100}%` }} />
            </div>
            <small className="muted">
              {profile.xp - cur} / {next - cur} XP · {profile.achievements.length} achievements
            </small>
          </div>
        </div>
        <nav className="menu-buttons">
          <button className="primary big" onClick={() => start('sandbox')}>
            <b>Sandbox · Free Build</b>
            <small>Every part, unlimited budget, no pressure</small>
          </button>
          <button className="big" onClick={() => start('career')}>
            <b>Career</b>
            <small>{profile.career ? `Day ${profile.career.day} · ${formatPrice(profile.career.money)} · Rep ${Math.round(profile.career.reputation)}` : 'Run your own PC building shop'}</small>
          </button>
          <button className="big" onClick={() => actions.go('challenges')}>
            <b>Challenges</b>
            <small>Daily: {daily.challenge.title}{profile.dailyDone === daily.key ? ' (done)' : ''}</small>
          </button>
          <div className="menu-row">
            <button onClick={() => actions.go('store')}>Hardware Store</button>
            <button onClick={() => actions.go('achievements')}>Achievements</button>
            <button onClick={() => actions.go('settings')}>Settings</button>
          </div>
        </nav>
        <p className="tiny muted">All benchmark numbers in this game are simulated estimates, not real measurements. Product names belong to their respective owners.</p>
      </div>
    </div>
  );
}
