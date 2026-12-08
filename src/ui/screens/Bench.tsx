import { useState } from 'react';
import { actions, useGame, type BenchKind } from '../../state/store';
import { cancelBench, powerButton, startBench } from '../../state/sim';
import { GAMES, type Preset, type Resolution } from '../../core/performance';
import { BiosPanel } from '../panels/BuildPanels';
import { Bar, Seg, useLayout } from '../common/ui';
import { LineChart, SERIES_1, SERIES_2 } from '../common/LineChart';
import { Icon } from '../common/Icon';

const TESTS: { id: BenchKind; name: string; desc: string }[] = [
  { id: 'gaming', name: 'Gaming', desc: 'Average FPS, 1% lows, usage, temperatures & power' },
  { id: 'cpu', name: 'CPU', desc: 'Single- and multi-core score under full load' },
  { id: 'gpu', name: 'GPU', desc: 'Synthetic graphics score' },
  { id: 'ram', name: 'Memory', desc: 'Bandwidth and latency' },
  { id: 'ssd', name: 'Storage', desc: 'Sequential and 4K random speeds' },
  { id: 'stress', name: 'Stress test', desc: 'CPU + GPU at 100% – thermals and throttling' },
  { id: 'stability', name: 'Stability', desc: 'Full load + configuration check – PASS / FAIL' },
];

export function BenchScreen() {
  const power = useGame((s) => s.power);
  const bench = useGame((s) => s.bench);
  const last = useGame((s) => s.lastBench);
  const history = useGame((s) => s.profile.benchHistory);
  const r = useGame((s) => s.readings);
  const { layout } = useLayout();
  const [kind, setKind] = useState<BenchKind>('gaming');
  const [game, setGame] = useState('frontier');
  const [res, setRes] = useState<Resolution>('1440p');
  const [preset, setPreset] = useState<Preset>('high');
  const samples = bench?.samples ?? [];
  const xs = samples.map((s) => s.t);
  return (
    <div className={`hud bench ${layout}`}>
      <header className="topbar">
        <button className="icon-btn" onClick={() => actions.go('workshop')} aria-label="Back">
          <Icon name="back" />
        </button>
        <h2>Benchmark Lab</h2>
        <span className="sim-tag">SIMULATED RESULTS</span>
        <div className="grow" />
        <button onClick={powerButton}><Icon name="power" /> {power === 'off' ? 'Power on' : 'Shut down'}</button>
      </header>
      <aside className="side left bench-controls">
        <div className="panel-pad">
          {power !== 'os' ? (
            <>
              <p className="warn-text">Benchmarks run inside the operating system. Power on the PC and boot (install an OS from the BIOS if needed).</p>
              <BiosPanel />
            </>
          ) : (
            <>
              <h4>Test</h4>
              <div className="test-list">
                {TESTS.map((t) => (
                  <button key={t.id} className={kind === t.id ? 'on' : ''} onClick={() => setKind(t.id)} disabled={!!bench}>
                    <b>{t.name}</b>
                    <small>{t.desc}</small>
                  </button>
                ))}
              </div>
              {kind === 'gaming' && (
                <>
                  <h4>Game</h4>
                  <select value={game} onChange={(e) => setGame(e.target.value)} disabled={!!bench}>
                    {GAMES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.genre})
                      </option>
                    ))}
                  </select>
                  <h4>Resolution</h4>
                  <Seg small value={res} options={(['1080p', '1440p', '4K'] as Resolution[]).map((v) => ({ v, label: v }))} onChange={setRes} />
                  <h4>Preset</h4>
                  <Seg small value={preset} options={(['low', 'medium', 'high', 'ultra'] as Preset[]).map((v) => ({ v, label: v[0].toUpperCase() + v.slice(1) }))} onChange={setPreset} />
                  <p className="tiny muted">Games are fictional workloads modelled on real genres.</p>
                </>
              )}
              <div className="row">
                {!bench ? (
                  <button className="primary big" onClick={() => startBench(kind, game, res, preset)}>
                    <Icon name="play" /> Run {TESTS.find((t) => t.id === kind)?.name}
                  </button>
                ) : (
                  <button className="danger" onClick={cancelBench}>
                    Cancel
                  </button>
                )}
              </div>
              {bench && <Bar value={bench.progress} max={1} />}
            </>
          )}
        </div>
      </aside>
      <section className="bench-main">
        {bench || samples.length ? (
          <div className="charts">
            {bench?.kind === 'gaming' && <LineChart title="Frame rate" unit="FPS" series={[{ name: 'FPS', color: SERIES_1, values: samples.map((s) => s.fps) }]} x={xs} />}
            <LineChart title="Temperature (°C)" unit="°C" min={20} max={105} series={[{ name: 'CPU', color: SERIES_1, values: samples.map((s) => s.cpuT) }, { name: 'GPU', color: SERIES_2, values: samples.map((s) => s.gpuT) }]} x={xs} />
            <LineChart title="Power (W)" unit="W" series={[{ name: 'CPU', color: SERIES_1, values: samples.map((s) => s.cpuP) }, { name: 'GPU', color: SERIES_2, values: samples.map((s) => s.gpuP) }]} x={xs} />
            <LineChart title="Usage (%)" unit="%" min={0} max={100} series={[{ name: 'CPU', color: SERIES_1, values: samples.map((s) => s.cpuU) }, { name: 'GPU', color: SERIES_2, values: samples.map((s) => s.gpuU) }]} x={xs} />
            {r && (
              <p className="tiny muted">
                Live: CPU {r.cpuTemp.toFixed(0)} °C · GPU {r.gpuTemp.toFixed(0)} °C · {r.noiseDb.toFixed(0)} dB(A){r.cpuThrottling || r.gpuThrottling ? ' · THROTTLING' : ''}
              </p>
            )}
          </div>
        ) : null}
        {last && !bench && (
          <div className="result card-flat">
            <div className="row between">
              <h3>{last.title}</h3>
              <span className="sim-tag">simulated</span>
            </div>
            <table className="specs">
              <tbody>
                {last.rows.map((row) => (
                  <tr key={row.label}>
                    <th>{row.label}</th>
                    <td>{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {last.verdict && <p className={last.verdict.startsWith('FAIL') ? 'bad-text' : 'muted'}>{last.verdict}</p>}
            <p className="tiny muted">Results come from the game's performance and thermal model of the parts' published specs. They estimate trends and are not real-world measurements.</p>
          </div>
        )}
        {!bench && history.length > 0 && (
          <div className="history card-flat">
            <h4>History</h4>
            <ul>
              {history.slice(0, 12).map((h) => (
                <li key={h.id} onClick={() => useGame.setState({ lastBench: h })}>
                  <b>{h.title}</b>
                  <span className="muted tiny">
                    {' '}
                    · {h.build} · {new Date(h.at).toLocaleString()} · {h.rows[0]?.label}: {h.rows[0]?.value}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
