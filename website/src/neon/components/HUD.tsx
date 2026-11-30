import React from 'react';
import {
  AIR_DENSITY_RHO,
  BEAT_NAMES,
  computeAeroPowerKw,
  computeDragForceN,
  computeEvRangeKm,
  computeLiveSensitivities,
  DATASET_STATS,
  DESIGN_SLIDERS,
  DesignParamKey,
  DesignParams,
  MEASURED_RESULTS,
  OPTIMIZER_RESULT,
  REFERENCE_EV,
  SAMPLE_DESIGN,
} from '../data/constants';
import { StagnationScreenPos } from '../scene/WindTunnelEngine';
import {
  AlertTriangleIcon,
  OptimizeIcon,
  PauseIcon,
  PlayIcon,
  ResetIcon,
  WindIcon,
} from './Icons';

interface HUDProps {
  activeBeat: number;
  scrollProgress: number;
  windSpeedKmh: number;
  onWindSpeedChange: (v: number) => void;
  pressureMode: boolean;
  onTogglePressureMode: () => void;
  effectiveCd: number;
  effectiveCl: number;
  effectiveArea: number;
  wakeCdOverride: number | null;
  onWakeCdChange: (v: number) => void;
  designParams: DesignParams;
  onDesignParamChange: (key: DesignParamKey, val: number) => void;
  onResetDesign: () => void;
  isOptimizing: boolean;
  optimizerDone: boolean;
  onRunOptimizer: () => void;
  onJumpToBeat: (beatIdx: number) => void;
  stagnationPos: StagnationScreenPos;
  prefersReducedMotion: boolean;
  motionPaused: boolean;
  onToggleMotion: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  activeBeat,
  scrollProgress,
  windSpeedKmh,
  onWindSpeedChange,
  pressureMode,
  onTogglePressureMode,
  effectiveCd,
  effectiveCl,
  effectiveArea,
  wakeCdOverride,
  onWakeCdChange,
  designParams,
  onDesignParamChange,
  onResetDesign,
  isOptimizing,
  optimizerDone,
  onRunOptimizer,
  onJumpToBeat,
  stagnationPos,
  prefersReducedMotion,
  motionPaused,
  onToggleMotion,
}) => {
  const velocityMs = windSpeedKmh / 3.6;
  const dragForceN = computeDragForceN(effectiveCd, effectiveArea, windSpeedKmh);
  const aeroPowerKw = computeAeroPowerKw(effectiveCd, effectiveArea, windSpeedKmh);
  const evRangeKm = computeEvRangeKm(effectiveCd, effectiveArea);
  const refRangeKm = computeEvRangeKm(REFERENCE_EV.referenceCd, SAMPLE_DESIGN.predicted.frontalArea);
  const rangeVsRefKm = evRangeKm - refRangeKm;

  const sensitivities = React.useMemo(
    () => computeLiveSensitivities(designParams),
    [designParams],
  );

  const showHeroCaption = scrollProgress < 0.45;
  const showStagnationMarker =
    scrollProgress >= 0.55 && scrollProgress <= 1.65 && stagnationPos.visible;

  return (
    <>
      {/* Persistent top chrome: telemetry + section flight bar.
          On phones the two stack inside one fixed column (see .hud-top). */}
      <div className="hud-top">
      <header className="instrument-bar" aria-label="Live aerodynamic telemetry">
        <div className="instrument-cell">
          <span className="label-mono">Cd</span>
          <span className="instrument-value">{effectiveCd.toFixed(4)}</span>
        </div>
        <div className="instrument-cell">
          <span className="label-mono">Cl</span>
          <span className="instrument-value">
            {effectiveCl >= 0 ? `+${effectiveCl.toFixed(4)}` : effectiveCl.toFixed(4)}
          </span>
        </div>
        <div className="instrument-cell">
          <span className="label-mono">Frontal Area</span>
          <span className="instrument-value">
            {effectiveArea.toFixed(4)}
            <span className="instrument-unit">m²</span>
          </span>
        </div>
        <div className="instrument-cell">
          <span className="label-mono">Aero Power</span>
          <span className="instrument-value">
            {aeroPowerKw.toFixed(2)}
            <span className="instrument-unit">kW</span>
          </span>
        </div>
        <div className="instrument-cell">
          <span className="label-mono">EV Range</span>
          <span className="instrument-value">
            {evRangeKm.toFixed(1)}
            <span className="instrument-unit">km</span>
          </span>
        </div>
      </header>

      {/* Top-Right Keyboard-Navigable Section Flight Bar */}
      <nav className="beat-nav" aria-label="Wind tunnel sections">
        {BEAT_NAMES.map((name, idx) => (
          <button
            key={name}
            type="button"
            className="beat-nav-btn"
            aria-current={activeBeat === idx ? 'step' : undefined}
            aria-label={`Fly camera to ${name}`}
            onClick={() => onJumpToBeat(idx)}
          >
            0{idx + 1} {name}
          </button>
        ))}
      </nav>
      </div>

      {/* Short bottom-centre line in Hero Test Section (no giant headline) */}
      <div
        className="hero-caption"
        style={{ opacity: showHeroCaption ? 1 : 0 }}
        aria-hidden={!showHeroCaption}
      >
        Car drag in milliseconds, not hours of CFD.
      </div>

      {/* Screen-locked Stagnation Point marker during Beat 2 (Nose) */}
      {showStagnationMarker && (
        <div
          className="stagnation-marker"
          style={{
            left: `${Math.round(stagnationPos.x)}px`,
            top: `${Math.round(stagnationPos.y)}px`,
          }}
        >
          <span className="stagnation-dot" aria-hidden="true" />
          <span className="stagnation-label">Stagnation point · V = 0.0 m/s</span>
        </div>
      )}

      {/* Reduced-motion static-frame Run control */}
      {prefersReducedMotion && (
        <div className="reduced-motion-bar" role="region" aria-label="Motion preference control">
          <span>Reduced motion active</span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onToggleMotion}
            aria-label={motionPaused ? 'Run wind tunnel airflow animation' : 'Pause wind tunnel animation'}
          >
            {motionPaused ? <PlayIcon /> : <PauseIcon />}
            {motionPaused ? 'Run' : 'Pause'}
          </button>
        </div>
      )}

      {/* Persistent Bottom-Left Wind Speed & Pressure-Colour Controls */}
      <aside className="wind-control-bar" aria-label="Tunnel wind speed and airflow mode">
        <div className="wind-control-header">
          <label htmlFor="wind-speed-slider" className="label-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <WindIcon size={13} /> Wind Speed
          </label>
          <span className="slider-val">
            {windSpeedKmh} km/h ({velocityMs.toFixed(1)} m/s)
          </span>
        </div>
        <input
          id="wind-speed-slider"
          className="range-input"
          type="range"
          min={40}
          max={160}
          step={1}
          value={windSpeedKmh}
          aria-label="Tunnel wind speed in kilometres per hour"
          onChange={(e) => onWindSpeedChange(Number(e.target.value))}
        />
        <div className="wind-control-actions">
          <button
            type="button"
            className="toggle-btn"
            aria-pressed={pressureMode}
            aria-label="Toggle airflow pressure colour mode"
            onClick={onTogglePressureMode}
          >
            <span className="toggle-track" aria-hidden="true">
              <span className="toggle-thumb" />
            </span>
            <span>Pressure colour</span>
          </button>
          <span className="mono" style={{ fontSize: 11, color: '#5F645F' }}>
            D = {dragForceN.toFixed(0)} N
          </span>
        </div>

        {pressureMode && (
          <div className="pressure-legend" aria-label="Airflow pressure colour key">
            <span>
              <span className="legend-swatch" style={{ background: '#2563EB' }} />
              Stagnation
            </span>
            <span>
              <span className="legend-swatch" style={{ background: '#166B45' }} />
              Fast roof
            </span>
            <span>
              <span className="legend-swatch" style={{ background: '#D9822B' }} />
              Slow wake
            </span>
          </div>
        )}
      </aside>

      {/* Scroll Narrative Beats (6 Sections) */}
      <main className="scroll-track">
        {/* SECTION 1: TEST SECTION (HERO) */}
        <section
          id="beat-0"
          className="beat-section beat-section--hero"
          aria-label="Test section"
        />

        {/* SECTION 2: NOSE & DRAG EQUATION */}
        <section id="beat-1" className="beat-section" aria-label="Nose and drag equation">
          <div className="panel beat-card">
            <span className="label-mono">02 / Nose &amp; Stagnation</span>
            <h2 className="panel-heading">Aerodynamic Drag Force</h2>
            <p className="panel-subheading">
              Air slows to zero velocity at the nose stagnation point before accelerating over the
              bonnet. Drag scales with the square of wind speed.
            </p>

            <div className="equation-box" aria-live="polite">
              <div>D = 1/2 · ρ · Cd · A · V²</div>
              <div style={{ marginTop: 6, color: '#4C5150', fontSize: 12 }}>
                D = 0.5 · {AIR_DENSITY_RHO.toFixed(3)} · {effectiveCd.toFixed(4)} ·{' '}
                {effectiveArea.toFixed(4)} · {velocityMs.toFixed(2)}²
              </div>
              <div style={{ marginTop: 6, fontWeight: 600, fontSize: 15, color: '#166B45' }}>
                D = {dragForceN.toFixed(1)} N
              </div>
            </div>

            <div className="equation-grid">
              <div className="equation-term">
                <div className="label-mono">Air Density ρ</div>
                <div className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                  {AIR_DENSITY_RHO.toFixed(3)} kg/m³
                </div>
              </div>
              <div className="equation-term">
                <div className="label-mono">Flow Speed V</div>
                <div className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                  {velocityMs.toFixed(2)} m/s
                </div>
              </div>
              <div className="equation-term">
                <div className="label-mono">Drag Coeff Cd</div>
                <div className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                  {effectiveCd.toFixed(4)}
                </div>
              </div>
              <div className="equation-term">
                <div className="label-mono">Frontal Area A</div>
                <div className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                  {effectiveArea.toFixed(4)} m²
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: ROOF AND WAKE */}
        <section id="beat-2" className="beat-section" aria-label="Roof and wake">
          <div className="panel beat-card">
            <span className="label-mono">03 / Roof &amp; Wake</span>
            <h2 className="panel-heading">Flow Separation &amp; Wake</h2>
            <p className="panel-subheading">
              Attached streamlines follow the fastback roof before separating at the rear glass into
              a low-pressure turbulent wake. Drag the Cd control to inspect wake growth.
            </p>

            <div className="slider-row" style={{ marginTop: 12 }}>
              <div className="slider-row-head">
                <label htmlFor="wake-cd-slider" className="label-mono">
                  Drag Coefficient Cd
                </label>
                <span className="slider-val">
                  {(wakeCdOverride ?? effectiveCd).toFixed(4)}
                </span>
              </div>
              <input
                id="wake-cd-slider"
                className="range-input"
                type="range"
                min={0.19}
                max={0.35}
                step={0.0025}
                value={wakeCdOverride ?? effectiveCd}
                aria-label="Adjust drag coefficient Cd to resize wake"
                onChange={(e) => onWakeCdChange(Number(e.target.value))}
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 11,
                  color: '#5F645F',
                }}
                className="mono"
              >
                <span>0.190 Calm</span>
                <span>Dataset 0.200–0.320</span>
                <span>0.350 Wild</span>
              </div>
            </div>

            <div className="stat-row" style={{ marginTop: 8 }}>
              <span style={{ color: '#4C5150' }}>Range vs 0.285 ref EV</span>
              <span className="mono" style={{ fontWeight: 600 }}>
                {rangeVsRefKm >= 0 ? `+${rangeVsRefKm.toFixed(1)}` : rangeVsRefKm.toFixed(1)} km
              </span>
            </div>
            <div className="stat-row">
              <span style={{ color: '#4C5150' }}>Aero power @ {windSpeedKmh} km/h</span>
              <span className="mono" style={{ fontWeight: 600 }}>
                {aeroPowerKw.toFixed(2)} kW
              </span>
            </div>
          </div>
        </section>

        {/* SECTION 4: DESIGN LAB */}
        <section id="beat-3" className="beat-section" aria-label="Design Lab">
          <div className="panel beat-card beat-card--lab">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="label-mono">04 / Design Lab · Procedural Fastback</span>
              <button
                type="button"
                className="btn"
                style={{ padding: '4px 8px', fontSize: 12 }}
                onClick={onResetDesign}
                aria-label="Reset geometry parameters to sample design"
              >
                <ResetIcon size={12} /> Reset
              </button>
            </div>
            <h2 className="panel-heading" style={{ marginTop: 4 }}>
              Parametric Geometry
            </h2>
            <p className="panel-subheading">
              Six active DrivAerNet++ geometry parameters, predicted live by the repo
              ONNX joint MLP running in your browser. Drag to morph the mesh live.
            </p>

            {DESIGN_SLIDERS.map((spec) => {
              const val = designParams[spec.key];
              const formatted =
                spec.unit === 'mm'
                  ? `${val >= 0 ? '+' : ''}${val.toFixed(1)} ${spec.unit}`
                  : `${val >= 0 ? '+' : ''}${val.toFixed(2)} ${spec.unit}`;

              return (
                <div key={spec.key} className="slider-row">
                  <div className="slider-row-head">
                    <label htmlFor={`param-${spec.key}`} className="label-mono">
                      {spec.label}
                    </label>
                    <span className="slider-val">{formatted}</span>
                  </div>
                  <input
                    id={`param-${spec.key}`}
                    className="range-input"
                    type="range"
                    min={spec.min}
                    max={spec.max}
                    step={spec.step}
                    value={val}
                    disabled={isOptimizing}
                    aria-label={`${spec.label} in ${spec.unit}`}
                    onChange={(e) => onDesignParamChange(spec.key, Number(e.target.value))}
                  />
                </div>
              );
            })}

            <div className="sensitivity-box" aria-label="Local Cd sensitivity ranking">
              <div className="label-mono">Highest Cd Sensitivity Now</div>
              <ul className="sensitivity-list">
                {sensitivities.slice(0, 3).map((item) => (
                  <li key={item.key} className="sensitivity-item">
                    <span>{item.label}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <span className="mono" style={{ fontSize: 11, color: '#17191B' }}>
                        Δ{(item.impact * 1000).toFixed(1)} cts
                      </span>
                      <span className="sensitivity-bar-wrap" aria-hidden="true">
                        <span
                          className="sensitivity-bar-fill"
                          style={{ width: `${Math.round(item.share * 100)}%` }}
                        />
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* SECTION 5: OPTIMIZER */}
        <section id="beat-4" className="beat-section" aria-label="Inverse design optimizer">
          <div className="panel beat-card">
            <span className="label-mono">05 / Inverse Design</span>
            <h2 className="panel-heading">Surrogate Optimization</h2>
            <p className="panel-subheading">
              Search the 23-parameter DrivAerNet++ design space starting from sample design{' '}
              <span className="mono">{SAMPLE_DESIGN.id}</span> ({OPTIMIZER_RESULT.trials} trials in{' '}
              {OPTIMIZER_RESULT.elapsedMs} ms).
            </p>

            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onRunOptimizer}
                disabled={isOptimizing}
                aria-label="Run inverse design optimization"
                style={{ flex: 1 }}
              >
                <OptimizeIcon />
                {isOptimizing ? 'Morphing shape...' : 'Run inverse design'}
              </button>
              {optimizerDone && (
                <button
                  type="button"
                  className="btn"
                  onClick={onResetDesign}
                  aria-label="Restore baseline sample design"
                >
                  <ResetIcon />
                </button>
              )}
            </div>

            {optimizerDone && (
              <div style={{ marginTop: 14 }} aria-live="polite">
                <div className="equation-grid">
                  <div className="equation-term">
                    <div className="label-mono">Optimized Cd</div>
                    <div className="mono" style={{ fontSize: 16, fontWeight: 600, color: '#166B45' }}>
                      {OPTIMIZER_RESULT.cd.toFixed(4)}
                    </div>
                  </div>
                  <div className="equation-term">
                    <div className="label-mono">Range Gain</div>
                    <div className="mono" style={{ fontSize: 16, fontWeight: 600, color: '#166B45' }}>
                      +{OPTIMIZER_RESULT.rangeDeltaKm.toFixed(1)} km
                    </div>
                  </div>
                </div>

                <div className="stat-row" style={{ marginTop: 8 }}>
                  <span style={{ color: '#4C5150' }}>Search budget</span>
                  <span className="mono">
                    {OPTIMIZER_RESULT.trials} trials · {OPTIMIZER_RESULT.elapsedMs} ms
                  </span>
                </div>

                <div className="warning-box" role="alert">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontWeight: 600,
                      marginBottom: 4,
                    }}
                  >
                    <AlertTriangleIcon size={14} /> Extrapolation warning
                  </div>
                  Optimized Cd ({OPTIMIZER_RESULT.cd.toFixed(4)}) is below the DrivAerNet++ training
                  range ({OPTIMIZER_RESULT.trainingMinCd.toFixed(3)}–
                  {OPTIMIZER_RESULT.trainingMaxCd.toFixed(3)}). Treat this shape as extrapolation
                  requiring CFD validation.
                </div>
              </div>
            )}
          </div>
        </section>

        {/* SECTION 6: RESULTS AND DATASET (floating over dimmed live tunnel) */}
        <section
          id="beat-5"
          className="beat-section beat-section--results"
          aria-label="Measured results and dataset"
        >
          <div className="results-grid">
            {/* Measured Results Table */}
            <div className="panel results-panel">
              <span className="label-mono">06 / Validation</span>
              <h2 className="panel-heading">Measured Surrogate Results</h2>
              <p className="panel-subheading">
                Honest benchmark against project targets. Accuracy targets on Cd and Cl are not yet
                met; CPU latency and conformal coverage are met.
              </p>

              <table className="data-table">
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th>Measured</th>
                    <th>Target</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {MEASURED_RESULTS.map((row) => (
                    <tr key={row.metric}>
                      <td>{row.metric}</td>
                      <td className="mono" style={{ fontWeight: 500 }}>
                        {row.measured}
                      </td>
                      <td className="mono" style={{ color: '#4C5150' }}>
                        {row.target}
                      </td>
                      <td>
                        {row.status === 'NOT MET' && (
                          <span className="status-not-met">NOT MET</span>
                        )}
                        {row.status === 'MET' && <span className="status-met">MET</span>}
                        {row.status === 'INFO' && (
                          <span className="mono" style={{ fontSize: 11, color: '#5F645F' }}>
                            REPORTED
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Sample Design Comparison */}
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #D3D6D1' }}>
                <div className="label-mono">
                  Sample Design {SAMPLE_DESIGN.id} ({SAMPLE_DESIGN.bodyType})
                </div>
                <table className="data-table" style={{ marginTop: 6 }}>
                  <thead>
                    <tr>
                      <th>Quantity</th>
                      <th>Predicted</th>
                      <th>Measured CFD</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Cd</td>
                      <td className="mono">{SAMPLE_DESIGN.predicted.cd.toFixed(4)}</td>
                      <td className="mono">{SAMPLE_DESIGN.measured.cd.toFixed(4)}</td>
                    </tr>
                    <tr>
                      <td>Cl</td>
                      <td className="mono">{SAMPLE_DESIGN.predicted.cl.toFixed(4)}</td>
                      <td className="mono">{SAMPLE_DESIGN.measured.cl.toFixed(4)}</td>
                    </tr>
                    <tr>
                      <td>Frontal Area</td>
                      <td className="mono">{SAMPLE_DESIGN.predicted.frontalArea.toFixed(4)} m²</td>
                      <td className="mono">{SAMPLE_DESIGN.measured.frontalArea.toFixed(2)} m²</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Dataset & Reference EV Panel */}
            <div className="panel results-panel">
              <span className="label-mono">Dataset &amp; Reference EV</span>
              <h2 className="panel-heading">DrivAerNet++ (MIT)</h2>
              <p className="panel-subheading">
                Parametric vehicle aerodynamics corpus across three body styles. Every
                number on this page comes from the repo ONNX joint MLP running live in
                your browser.
              </p>

              <div className="stat-row">
                <span style={{ color: '#4C5150' }}>Usable designs</span>
                <span className="mono" style={{ fontWeight: 600 }}>
                  {DATASET_STATS.usableDesigns.toLocaleString()}
                </span>
              </div>
              <div className="stat-row">
                <span style={{ color: '#4C5150' }}>Dataset mean Cd</span>
                <span className="mono" style={{ fontWeight: 600 }}>
                  {DATASET_STATS.cdMean.toFixed(4)}
                </span>
              </div>
              <div className="stat-row">
                <span style={{ color: '#4C5150' }}>Training Cd range</span>
                <span className="mono" style={{ fontWeight: 600 }}>
                  {DATASET_STATS.cdMin.toFixed(3)} – {DATASET_STATS.cdMax.toFixed(3)}
                </span>
              </div>

              <div style={{ marginTop: 14 }}>
                <div className="label-mono" style={{ marginBottom: 6 }}>
                  Body Types (Mean Cd)
                </div>
                {DATASET_STATS.bodyTypes.map((bt) => (
                  <div key={bt.name} className="stat-row">
                    <span>{bt.name}</span>
                    <span className="mono" style={{ fontWeight: 600 }}>
                      {bt.meanCd.toFixed(3)}
                    </span>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #D3D6D1' }}>
                <div className="label-mono" style={{ marginBottom: 6 }}>
                  Reference EV Range Basis
                </div>
                <div className="stat-row">
                  <span style={{ color: '#4C5150' }}>Battery pack</span>
                  <span className="mono">{REFERENCE_EV.batteryKwh} kWh</span>
                </div>
                <div className="stat-row">
                  <span style={{ color: '#4C5150' }}>Highway cruise</span>
                  <span className="mono">{REFERENCE_EV.cruiseSpeedKmh} km/h</span>
                </div>
                <div className="stat-row">
                  <span style={{ color: '#4C5150' }}>Reference Cd for range delta</span>
                  <span className="mono">{REFERENCE_EV.referenceCd.toFixed(3)}</span>
                </div>
              </div>
            </div>

            {/* Required Footer */}
            <footer className="panel results-footer">
              <span>
                AeroSurrogate. Code MIT. Dataset DrivAerNet++ (MIT, CC BY-NC 4.0). 3D car
                model:{' '}
                <a
                  href="https://sketchfab.com/3d-models/ferrari-f40-52a66c41cfcd4f999fb1b1c49bf24d70"
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: '#166B45', textDecoration: 'underline' }}
                >
                  Ferrari F40 by Black Snow (Sketchfab, CC-BY-4.0)
                </a>
                . Built by Kartikey Singh.
              </span>
            </footer>
          </div>
        </section>
      </main>
    </>
  );
};
