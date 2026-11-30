'use client';

import React, { useMemo } from 'react';
import { predictGeometry } from '@/lib/mlp';
import { SLIDERS } from '@/lib/data';

/**
 * What drives Cd, measured live. Each bar is the change in predicted Cd when
 * one parameter moves by a fixed step, holding the other 22 at their current
 * values, measured by running the model twice. This is a local sensitivity
 * probe, not SHAP: it shows what this car is sensitive to right now.
 * Green bars lower Cd, red bars raise it.
 */
export function Sensitivity({ geometry }: { geometry: Record<string, number> }) {
  const rows = useMemo(() => {
    const base = predictGeometry(geometry).cd;
    return SLIDERS.map((s) => {
      // Perturb by 5% of the parameter's dataset range.
      const delta = (s.max - s.min) * 0.05;
      const next = { ...geometry, [s.key]: Math.min(s.max, geometry[s.key] + delta) };
      const moved = predictGeometry(next).cd;
      const dCd = moved - base;
      return { label: s.label, dCd, delta, unit: s.unit };
    })
      .sort((a, b) => Math.abs(b.dCd) - Math.abs(a.dCd));
  }, [geometry]);

  const maxAbs = Math.max(...rows.map((r) => Math.abs(r.dCd)), 0.0001);

  return (
    <div className="bg-surface border border-borderSubtle rounded-md p-4">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-xs font-mono uppercase tracking-wider text-textPrimary">
          What drives Cd right now
        </div>
        <div className="text-[11px] font-mono text-textMuted">live sensitivity, +5% of range</div>
      </div>
      <p className="mt-1 text-xs text-textSecondary">
        Each bar is the change in predicted Cd when one parameter moves by 5% of its dataset range,
        all others held fixed. Measured by running the model, not estimated.
      </p>

      <div className="mt-4 space-y-3">
        {rows.map((r) => {
          const widthPct = (Math.abs(r.dCd) / maxAbs) * 100;
          const better = r.dCd < 0;
          return (
            <div key={r.label} className="grid grid-cols-[150px_1fr_74px] items-center gap-2 sm:grid-cols-[180px_1fr_80px]">
              <div className="text-xs text-textPrimary truncate" title={r.label}>
                {r.label}
              </div>
              <div className="relative h-5 bg-inset border border-borderSubtle rounded-sm overflow-hidden">
                <div className="absolute inset-y-0 left-1/2 w-px bg-borderStrong" />
                <div
                  className={`absolute inset-y-0 ${better ? 'bg-statusMet' : 'bg-statusMiss'}`}
                  style={
                    better
                      ? { right: '50%', width: `${widthPct / 2}%` }
                      : { left: '50%', width: `${widthPct / 2}%` }
                  }
                />
              </div>
              <div className={`text-xs font-mono text-right tabular-nums ${better ? 'text-statusMet' : 'text-statusMiss'}`}>
                {r.dCd >= 0 ? '+' : ''}
                {r.dCd.toFixed(4)}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex gap-4 text-[11px] font-mono text-textMuted">
        <span><span className="inline-block w-2.5 h-2.5 bg-statusMet rounded-sm align-middle mr-1" />lowers Cd</span>
        <span><span className="inline-block w-2.5 h-2.5 bg-statusMiss rounded-sm align-middle mr-1" />raises Cd</span>
      </div>
    </div>
  );
}
