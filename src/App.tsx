import { useEffect, useRef, useState } from 'react';
import { Engine } from './engine/Engine';
import { actions, useGame } from './state/store';
import { attachEngine, detachEngine, initGame } from './state/sim';
import { Toasts, useLayout } from './ui/common/ui';
import { MainMenu } from './ui/screens/MainMenu';
import { Workshop } from './ui/screens/Workshop';
import { StoreScreen } from './ui/screens/Store';
import { BenchScreen } from './ui/screens/Bench';
import { Showcase } from './ui/screens/Showcase';
import { CareerScreen } from './ui/screens/Career';
import { ChallengesScreen } from './ui/screens/Challenges';
import { SettingsScreen } from './ui/screens/Settings';
import { AchievementsScreen } from './ui/screens/Achievements';
import { Dialogs } from './ui/panels/Dialogs';
import { audio } from './audio/audio';
import { Logo } from './ui/common/Icon';

/** Screens drawn over the 3D view as full-screen pages (3D is throttled behind them). */
const FULL_PAGES = new Set(['store', 'career', 'challenges', 'settings', 'achievements']);

function Viewport() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    let e: Engine | null = null;
    try {
      e = new Engine(ref.current);
      attachEngine(e);
    } catch (x) {
      setErr((x as Error).message || 'WebGL2 is not available on this device.');
    }
    const ro = new ResizeObserver(() => e?.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      detachEngine();
      e?.dispose();
    };
  }, []);
  return (
    <>
      <canvas ref={ref} className="viewport" />
      {err && (
        <div className="fatal">
          <h2>3D could not start</h2>
          <p>{err}</p>
          <p>PC Builder Simulator 3D needs WebGL2. Update your browser or enable hardware acceleration.</p>
        </div>
      )}
    </>
  );
}

export function App() {
  const ready = useGame((s) => s.ready);
  const screen = useGame((s) => s.screen);
  const accent = useGame((s) => s.settings.accent);
  const uiScale = useGame((s) => s.settings.uiScale);
  const fpsCap = useGame((s) => s.settings.fpsCap);
  const engine = useGame((s) => s.engine);
  const { layout, portrait } = useLayout();

  useEffect(() => {
    void initGame();
  }, []);

  // throttle the 3D view while a full-screen page covers it (battery / heat on mobile)
  useEffect(() => {
    engine?.setFpsCap(FULL_PAGES.has(screen) ? 15 : fpsCap);
  }, [engine, screen, fpsCap]);

  // first user interaction unlocks Web Audio
  useEffect(() => {
    const u = () => audio.unlock();
    window.addEventListener('pointerdown', u, { once: true });
    window.addEventListener('keydown', u, { once: true });
    return () => {
      window.removeEventListener('pointerdown', u);
      window.removeEventListener('keydown', u);
    };
  }, []);

  // keyboard shortcuts (desktop)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) actions.redo();
        else actions.undo();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  return (
    <div className={`app layout-${layout} ${portrait ? 'portrait' : 'landscape'}`} style={{ ['--accent' as string]: accent, ['--ui-scale' as string]: String(uiScale) }}>
      <Viewport />
      {!ready ? (
        <div className="loading">
          <Logo size={56} spin />
          <p>Loading workshop…</p>
        </div>
      ) : (
        <>
          {screen === 'menu' && <MainMenu />}
          {screen === 'workshop' && <Workshop />}
          {screen === 'bench' && <BenchScreen />}
          {screen === 'showcase' && <Showcase />}
          {screen === 'store' && <StoreScreen />}
          {screen === 'career' && <CareerScreen />}
          {screen === 'challenges' && <ChallengesScreen />}
          {screen === 'settings' && <SettingsScreen />}
          {screen === 'achievements' && <AchievementsScreen />}
          <Dialogs />
        </>
      )}
      <Toasts />
    </div>
  );
}
