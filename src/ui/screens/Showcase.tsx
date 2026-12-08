import { useEffect, useState } from 'react';
import { actions, toast, unlock, useGame } from '../../state/store';
import { STUDIOS, type StudioId } from '../../engine/environment';
import type { CameraPreset } from '../../engine/camera';
import { powerButton } from '../../state/sim';
import { Seg, Toggle } from '../common/ui';
import { audio } from '../../audio/audio';
import type { RgbMode } from '../../core/build';
import { Icon } from '../common/Icon';

export function Showcase() {
  const engine = useGame((s) => s.engine);
  const studio = useGame((s) => s.showcaseStudio);
  const power = useGame((s) => s.power);
  const build = useGame((s) => s.build);
  const mode = useGame((s) => s.mode);
  const upgrades = useGame((s) => s.profile.career?.upgrades);
  const [dof, setDof] = useState(false);
  const [hideUi, setHideUi] = useState(false);
  const [spin, setSpin] = useState(false);
  const [shot, setShot] = useState<string | null>(null);
  const [scale, setScale] = useState(2);

  useEffect(() => {
    engine?.setDof(dof);
    return () => engine?.setDof(false);
  }, [engine, dof]);
  useEffect(() => {
    engine?.cam.setMode(spin ? 'cinematic' : 'orbit');
    return () => engine?.cam.setMode('orbit');
  }, [engine, spin]);
  useEffect(() => {
    if (engine) setTimeout(() => engine.cam.preset('default', 1.2), 50);
  }, [engine]);

  const showroomLocked = mode === 'career' && !upgrades?.includes('showroom');
  const capture = () => {
    if (!engine) return;
    const url = engine.screenshot(scale);
    setShot(url);
    audio.play('shutter');
    actions.stat('screenshots');
    unlock('photographer');
  };
  const download = () => {
    if (!shot) return;
    const a = document.createElement('a');
    a.href = shot;
    a.download = `${build.name.replace(/[^\w-]+/g, '_')}-${Date.now()}.png`;
    a.click();
    toast('Screenshot saved to your downloads.', 'success');
  };
  const share = async () => {
    if (!shot) return;
    try {
      const blob = await (await fetch(shot)).blob();
      const file = new File([blob], 'pc-build.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: build.name });
      else download();
    } catch {
      /* user cancelled */
    }
  };

  if (hideUi)
    return (
      <button className="unhide" onClick={() => setHideUi(false)}>
        Show UI
      </button>
    );

  return (
    <div className="hud showcase">
      <header className="topbar">
        <button className="icon-btn" onClick={() => actions.go('workshop')} aria-label="Back">
          <Icon name="back" />
        </button>
        <h2>Showcase Studio</h2>
        <div className="grow" />
        <button onClick={() => setHideUi(true)}>Hide UI</button>
        <button className="primary" onClick={capture}>
          <Icon name="camera" /> Capture
        </button>
      </header>
      <div className="showcase-bar">
        <div className="group">
          <span className="tiny muted">Studio</span>
          <Seg<StudioId>
            small
            value={studio}
            options={STUDIOS.map((s) => ({ v: s.id, label: s.name, disabled: s.id === 'showroom' && showroomLocked, title: s.id === 'showroom' && showroomLocked ? 'Career upgrade: Luxury showroom' : undefined }))}
            onChange={(v) => useGame.setState({ showcaseStudio: v })}
          />
        </div>
        <div className="group">
          <span className="tiny muted">Camera</span>
          <div className="row wrap">
            {(['default', 'front', 'side', 'top', 'interior', 'closeup', 'rear'] as CameraPreset[]).map((p) => (
              <button key={p} onClick={() => (setSpin(false), engine?.cam.preset(p, 1.2))}>
                {p}
              </button>
            ))}
          </div>
        </div>
        <div className="group">
          <Toggle label="Cinematic orbit" value={spin} onChange={setSpin} />
          <Toggle label="Depth of field" value={dof} onChange={setDof} />
          <Toggle label="PC powered (RGB on)" value={power !== 'off'} onChange={() => powerButton()} />
        </div>
        <div className="group">
          <span className="tiny muted">RGB</span>
          <Seg<RgbMode>
            small
            value={build.rgb.mode}
            options={(['static', 'rainbow', 'breathing', 'wave', 'gradient', 'music'] as RgbMode[]).map((m) => ({ v: m, label: m }))}
            onChange={(v) => actions.rgb({ mode: v })}
          />
        </div>
        <div className="group">
          <span className="tiny muted">Resolution</span>
          <Seg
            small
            value={scale}
            options={[
              { v: 1, label: '1×' },
              { v: 2, label: '2×' },
              { v: 3, label: '3×' },
            ]}
            onChange={setScale}
          />
        </div>
      </div>
      {shot && (
        <div className="shot">
          <img src={shot} alt="Screenshot" />
          <div className="row">
            <button className="primary" onClick={download}>
              Download PNG
            </button>
            {'share' in navigator && <button onClick={share}>Share…</button>}
            <button onClick={() => setShot(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
