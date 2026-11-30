'use client';

import React, { useState } from 'react';
import { requestOptimization } from '@/lib/api';
import type { OptimizationResult } from '@/lib/optimize';
import { SLIDERS } from '@/lib/data';
import { IconPlay, IconTarget, IconCheck } from './Icons';

interface OptimizerSectionProps {
  startGeometry: Record<string, number>;
  onApplyGeometry: (geometry: Record<string, number>) => void;
  apiBaseUrl: string;
}

/**
 * Inverse design. Searches all 23 parameters inside the engineering bounds
 * from src/optimize/inverse.py, minimizing Cd plus the three soft penalties
 * (diffuser stall, lift, cabin envelope), judged by the same ONNX MLP.
 * The repo server version uses Optuna TPE; this page runs the same search
 * in the browser. The result is a real geometry, not a sample.
 */
export function OptimizerSection({ startGeometry, onApplyGeometry, apiBaseUrl }: OptimizerSectionProps) {
  const [result, setResult] = useState<OptimizationResult | null>(null);
  const [running, setRunning] = useState(false);
  const [engineNote, setEngineNote] = useState<string | null>(null);

  const run = async () => {
    setRunning(true);
    setResult(null);
    // Let the button paint its running state before the search blocks the thread.
    await new Promise((r) => setTimeout(r, 30));
    const { data, engineNote: note } = await requestOptimization(startGeometry, apiBaseUrl);
    setResult(data);
    setEngineNote(note);
    setRunning(false);
  };

  return (
    <div className="bg-surface border border-borderSubtle rounded-md p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-textPrimary">
          <IconTarget size={15} className="text-accent" />
          <span>Inverse design — lowest drag under constraints</span>
        </div>
        <button type="button" onClick={run} disabled={running} className="btn-primary px-3 py-1.5 text-xs font-mono inline-flex items-center gap-1.5">
          <IconPlay size={13} />
          {running ? 'Searching…' : 'Run inverse design'}
        </button>
      </div>

      <p className="mt-2 text-xs text-textSecondary leading-relaxed">
        Searches all 23 parameters inside the engineering bounds from src/optimize/inverse.py.
        Objective is Cd plus three penalties: ramp + diffuser over 22 deg (diffuser stall),
        Cl over 0.05 (lift), roof height under -30 mm (cabin envelope). The repo target is
        under 1.5 s for the full search.
      </p>

      {result && (
        <div className="mt-4 border-t border-borderSubtle pt-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
            <div className="bg-inset border border-borderSubtle rounded-sm p-2.5">
              <div className="text-textMuted">Best Cd</div>
              <div className="text-lg font-semibold text-textPrimary mt-0.5 tabular-nums">
                {result.bestCd.toFixed(4)}
              </div>
              <div className="text-textMuted mt-0.5">from {result.baselineCd.toFixed(4)}</div>
            </div>
            <div className="bg-inset border border-borderSubtle rounded-sm p-2.5">
              <div className="text-textMuted">Cd change</div>
              <div className={`text-lg font-semibold mt-0.5 tabular-nums ${result.cdDelta < 0 ? 'text-statusMet' : 'text-statusMiss'}`}>
                {result.cdDelta >= 0 ? '+' : ''}{result.cdDelta.toFixed(4)}
              </div>
              <div className="text-textMuted mt-0.5">vs current geometry</div>
            </div>
            <div className="bg-inset border border-borderSubtle rounded-sm p-2.5">
              <div className="text-textMuted">Range gain</div>
              <div className={`text-lg font-semibold mt-0.5 tabular-nums ${result.rangeGainKm >= 0 ? 'text-statusMet' : 'text-statusMiss'}`}>
                {result.rangeGainKm >= 0 ? '+' : ''}{result.rangeGainKm.toFixed(1)} km
              </div>
              <div className="text-textMuted mt-0.5">75 kWh EV, 110 km/h</div>
            </div>
            <div className="bg-inset border border-borderSubtle rounded-sm p-2.5">
              <div className="text-textMuted">Search</div>
              <div className="text-lg font-semibold text-textPrimary mt-0.5 tabular-nums">
                {result.trials} trials
              </div>
              <div className="text-textMuted mt-0.5">{result.elapsedMs.toFixed(0)} ms</div>
            </div>
          </div>

          <div className="mt-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-textMuted mb-1.5">
              Optimum geometry (the six console parameters)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono">
              {SLIDERS.map((s) => (
                <div key={s.key} className="bg-inset border border-borderSubtle rounded-sm px-2.5 py-2">
                  <div className="text-textMuted">{s.label}</div>
                  <div className="text-textPrimary font-semibold mt-0.5 tabular-nums">
                    {result.bestGeometry[s.key] >= 0 ? '+' : ''}
                    {result.bestGeometry[s.key].toFixed(s.step < 0.1 ? 2 : 1)} {s.unit}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {result.penaltiesApplied.length > 0 && (
            <p className="mt-3 text-xs text-statusWarn">
              Penalties active at the optimum: {result.penaltiesApplied.join('; ')}.
            </p>
          )}
          <p className="mt-3 text-xs text-textSecondary">
            Optimum frontal area {result.bestFrontalAreaM2.toFixed(2)} m², drag area Cd·A{' '}
            {(result.bestCd * result.bestFrontalAreaM2).toFixed(3)} m². The search minimizes Cd,
            not Cd·A, so check the area before trusting the range gain.
          </p>
          {(result.bestCd < 0.2 || result.bestCd > 0.32) && (
            <p className="mt-2 text-xs text-statusWarn">
              Extrapolation warning: the optimum Cd {result.bestCd.toFixed(4)} sits outside the
              Cd range the model was trained on (0.200 to 0.320). Treat it as a direction to
              explore, and verify with CFD before trusting it.
            </p>
          )}
          {!result.improved && (
            <p className="mt-3 text-xs text-statusWarn">
              The search did not beat the current geometry. The current design is already at or below the best Cd this search found.
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onApplyGeometry(result.bestGeometry)}
              className="btn-primary px-3 py-1.5 text-xs font-mono inline-flex items-center gap-1.5"
            >
              <IconCheck size={13} />
              Apply this geometry to the console
            </button>
            {engineNote && <span className="text-[11px] font-mono text-textMuted">{engineNote}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
