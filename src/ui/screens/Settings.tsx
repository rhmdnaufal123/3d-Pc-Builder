import { useEffect, useMemo, useRef, useState } from 'react';
import { actions, level, toast, useGame, type LayoutMode } from '../../state/store';
import { GRAPHICS, PRESET_LABEL, detectDevice, measureRefresh, type GraphicsPreset } from '../../platform/device';
import { THEMES, type ThemeId } from '../../engine/environment';
import { downloadJson, parseSaveFile } from '../../save/local';
import { resetProfileData, saveNow } from '../../state/sim';
import { sanitizeProfile, type Profile } from '../../state/store';
import { Badge, Seg, Slider, Toggle } from '../common/ui';
import { catalog } from '../../data/catalog';
import { Icon } from '../common/Icon';

type Tab = 'graphics' | 'audio' | 'workshop' | 'hardware' | 'data';

const ACCENTS = ['#6c5cff', '#2fa8ff', '#00c2a8', '#51cf66', '#fcc419', '#ff922b', '#ff2bd6', '#e6b85c'];

const IMPORT_EXAMPLE = `[
  {
    "id": "my-custom-fan-120",
    "brand": "Example",
    "name": "Example 120 PWM",
    "model": "EX-120",
    "category": "fan",
    "releaseYear": 2024,
    "price": 15,
    "tier": 1,
    "source": "approximate",
    "visual": { "color": "#222222", "rgb": true },
    "specs": { "size": 120, "airflowCfm": 60, "pressure": 2.1, "maxRpm": 1800, "noiseDb": 28 }
  }
]`;

export function SettingsScreen() {
  const st = useGame((s) => s.settings);
  const saveStatus = useGame((s) => s.saveStatus);
  const imported = useGame((s) => s.profile.imported);
  const careerUp = useGame((s) => s.profile.career?.upgrades);
  const [tab, setTab] = useState<Tab>('graphics');
  const [refresh, setRefresh] = useState(60);
  const [json, setJson] = useState('');
  const [importMsg, setImportMsg] = useState<{ added: string[]; errors: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLInputElement>(null);
  const dev = useMemo(() => detectDevice(), []);
  const lvl = level();
  useEffect(() => {
    void measureRefresh().then(setRefresh);
  }, []);
  const set = actions.setSettings;
  const g = GRAPHICS[st.graphics];

  const runImport = (text: string) => {
    const r = actions.importHardware(text);
    setImportMsg(r);
    if (r.added.length) toast(`Imported ${r.added.length} item(s).`, 'success');
  };

  const exportSave = async () => {
    await saveNow();
    downloadJson(`pc-builder-save-${new Date().toISOString().slice(0, 10)}.json`, useGame.getState().profile);
  };
  const importSave = async (f: File) => {
    const r = parseSaveFile<Profile>(await f.text());
    if (!r.data) return toast(r.error ?? 'Invalid save file.', 'error');
    const p = sanitizeProfile(r.data);
    actions.dialog({
      kind: 'confirm',
      title: 'Replace current progress?',
      text: `The file contains level ${Math.floor(Math.sqrt(p.xp / 120)) + 1}, ${p.achievements.length} achievements${p.career ? `, career day ${p.career.day}` : ''} (saved ${new Date(p.updatedAt).toLocaleString()}). Your current progress will be overwritten.`,
      yes: 'Load save',
      onYes: () => {
        actions.replaceProfile(p);
        void saveNow();
        toast('Save loaded.', 'success');
      },
    });
  };

  return (
    <div className="page settings">
      <header className="page-head">
        <button className="icon-btn" onClick={() => actions.go('menu')} aria-label="Menu">
          <Icon name="back" />
        </button>
        <h2>Settings</h2>
      </header>
      <Seg<Tab>
        value={tab}
        options={[
          { v: 'graphics', label: 'Graphics' },
          { v: 'audio', label: 'Audio' },
          { v: 'workshop', label: 'Workshop & UI' },
          { v: 'hardware', label: 'Hardware data' },
          { v: 'data', label: 'Save data' },
        ]}
        onChange={setTab}
      />
      {tab === 'graphics' && (
        <section className="set-section">
          <h4>Quality preset</h4>
          <div className="preset-grid">
            {(Object.keys(PRESET_LABEL) as GraphicsPreset[]).map((p) => (
              <button key={p} className={st.graphics === p ? 'on' : ''} onClick={() => set({ graphics: p })}>
                <b>{PRESET_LABEL[p]}</b>
                <small>
                  {[GRAPHICS[p].shadows && 'shadows', GRAPHICS[p].ao && 'AO', GRAPHICS[p].bloom && 'bloom', GRAPHICS[p].dof && 'DOF', GRAPHICS[p].antialias !== 'none' && GRAPHICS[p].antialias.toUpperCase()].filter(Boolean).join(' · ') || 'minimal effects'}
                </small>
              </button>
            ))}
          </div>
          {dev.cls === 'phone' && (st.graphics === 'ultra' || st.graphics === 'cinematic') && <p className="warn-text tiny">Ultra / Cinematic on a phone drains the battery quickly and may get the device hot.</p>}
          <div className="kv">
            <span>Max pixel ratio</span>
            <b>{g.maxDpr}×</b>
            <span>Shadow map</span>
            <b>{g.shadows ? `${g.shadowMap}px` : 'off'}</b>
            <span>Dynamic resolution</span>
            <b>{g.dynamicResolution ? 'on' : 'off'}</b>
            <span>Airflow particles</span>
            <b>{g.particles}</b>
          </div>
          <h4>Frame-rate cap</h4>
          <Seg
            value={st.fpsCap}
            options={[
              { v: 30, label: '30' },
              { v: 45, label: '45' },
              { v: 60, label: '60' },
              { v: 90, label: '90', disabled: refresh < 85, title: refresh < 85 ? `Display refresh is ~${refresh} Hz` : undefined },
            ]}
            onChange={(v) => set({ fpsCap: v })}
          />
          <Toggle label="Show FPS counter" value={st.showFps} onChange={(v) => set({ showFps: v })} />
          <p className="tiny muted">
            Device: {dev.cls} · {dev.gpuName} · WebGL2 {dev.webgl2 ? 'yes' : 'no'} · display ~{refresh} Hz. Rendering uses WebGL2 (WebGPU is not used yet).
          </p>
        </section>
      )}
      {tab === 'audio' && (
        <section className="set-section">
          <Slider label="Master" value={st.mix.master} min={0} max={1} onChange={(v) => set({ mix: { ...st.mix, master: v } })} fmt={(v) => `${Math.round(v * 100)}%`} />
          <Slider label="Music" value={st.mix.music} min={0} max={1} onChange={(v) => set({ mix: { ...st.mix, music: v } })} fmt={(v) => `${Math.round(v * 100)}%`} />
          <Slider label="Effects" value={st.mix.sfx} min={0} max={1} onChange={(v) => set({ mix: { ...st.mix, sfx: v } })} fmt={(v) => `${Math.round(v * 100)}%`} />
          <Slider label="Ambience" value={st.mix.ambient} min={0} max={1} onChange={(v) => set({ mix: { ...st.mix, ambient: v } })} fmt={(v) => `${Math.round(v * 100)}%`} />
          <p className="tiny muted">All sounds are synthesised in real time. Fan and pump noise is positional (follows the camera).</p>
        </section>
      )}
      {tab === 'workshop' && (
        <section className="set-section">
          <h4>Workshop theme</h4>
          <div className="preset-grid">
            {THEMES.map((t) => {
              const unlocked = lvl >= t.unlockLevel || (t.id === 'luxury' && !!careerUp?.includes('showroom'));
              return (
                <button key={t.id} className={st.theme === t.id ? 'on' : ''} disabled={!unlocked} onClick={() => set({ theme: t.id as ThemeId, accent: t.accent })}>
                  <b>{t.name}</b>
                  <small>{unlocked ? 'unlocked' : <><Icon name="lock" size={12} /> level {t.unlockLevel}</>}</small>
                </button>
              );
            })}
          </div>
          <h4>Accent colour</h4>
          <div className="row wrap">
            {ACCENTS.map((a) => (
              <button key={a} className={`swatch-btn ${st.accent === a ? 'on' : ''}`} style={{ background: a }} aria-label={`Accent ${a}`} onClick={() => set({ accent: a })} />
            ))}
            <input type="color" value={st.accent} onChange={(e) => set({ accent: e.target.value })} aria-label="Custom accent" />
          </div>
          <Slider label="Desk lamp" value={st.lamp} min={0} max={2} onChange={(v) => set({ lamp: v })} fmt={(v) => `${Math.round(v * 100)}%`} />
          <h4>Interface</h4>
          <div className="field">
            <span>Layout</span>
            <Seg<LayoutMode>
              small
              value={st.layout}
              options={[
                { v: 'auto', label: 'Auto' },
                { v: 'desktop', label: 'Desktop' },
                { v: 'tablet', label: 'Tablet' },
                { v: 'phone', label: 'Phone' },
              ]}
              onChange={(v) => set({ layout: v })}
            />
          </div>
          <Slider label="UI scale" value={st.uiScale} min={0.8} max={1.4} step={0.05} onChange={(v) => set({ uiScale: v })} fmt={(v) => `${Math.round(v * 100)}%`} />
          <Toggle label="Reduce motion (faster auto-assembly, fewer animations)" value={st.reduceMotion} onChange={(v) => set({ reduceMotion: v })} />
        </section>
      )}
      {tab === 'hardware' && (
        <section className="set-section">
          <p>
            Add hardware from a JSON file (one item or an array). Items are validated against the same schema as the built-in catalog ({catalog.all().length} products) and saved with your profile.
          </p>
          <div className="row wrap">
            <button onClick={() => fileRef.current?.click()}>Choose JSON file…</button>
            <button onClick={() => setJson(IMPORT_EXAMPLE)}>Insert example</button>
            <button className="primary" disabled={!json.trim()} onClick={() => runImport(json)}>
              Import text
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) runImport(await f.text());
                e.target.value = '';
              }}
            />
          </div>
          <textarea className="json" value={json} onChange={(e) => setJson(e.target.value)} placeholder="Paste hardware JSON here…" spellCheck={false} />
          {importMsg && (
            <div>
              {importMsg.added.length > 0 && <p className="ok-text">Added: {importMsg.added.join(', ')}</p>}
              {importMsg.errors.map((e) => (
                <p key={e} className="bad-text tiny">
                  {e}
                </p>
              ))}
            </div>
          )}
          <h4>Imported items ({imported.length})</h4>
          <ul className="tiny">
            {imported.map((x) => (
              <li key={(x as { id: string }).id}>
                {(x as { id: string; name?: string }).name} <Badge kind="muted">{(x as { category?: string }).category}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tab === 'data' && (
        <section className="set-section">
          <p>
            Progress is saved automatically on this device (IndexedDB, with a backup copy and checksum). {saveStatus && <Badge kind="muted">{saveStatus}</Badge>}
          </p>
          <p className="tiny muted">To move progress to another device (PC, Mac, iPad, phone), export a save file here and import it there.</p>
          <div className="row wrap">
            <button onClick={() => void saveNow().then(() => toast('Saved.', 'success'))}>Save now</button>
            <button onClick={() => void exportSave()}>Export save file</button>
            <button onClick={() => saveRef.current?.click()}>Import save file…</button>
            <input
              ref={saveRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importSave(f);
                e.target.value = '';
              }}
            />
          </div>
          <h4>Danger zone</h4>
          <button
            className="danger"
            onClick={() =>
              actions.dialog({
                kind: 'confirm',
                title: 'Delete all progress?',
                text: 'XP, achievements, career, saved builds and imported hardware on this device will be deleted. Export a save file first if you want a backup.',
                yes: 'Delete everything',
                onYes: () => {
                  resetProfileData();
                  toast('Progress reset.', 'info');
                },
              })
            }
          >
            Reset all progress
          </button>
        </section>
      )}
    </div>
  );
}
