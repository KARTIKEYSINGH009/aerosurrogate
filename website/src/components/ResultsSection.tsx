'use client';

import React from 'react';
import { MEASURED_RESULTS, SAMPLE_DESIGN_MEASURED } from '@/lib/data';
import { aeroPowerKw, HIGHWAY_SPEED_KMH } from '@/lib/physics';
import { IconAlertTriangle, IconCheck, IconX } from './Icons';

export function ResultsSection() {
  const samplePower = aeroPowerKw(
    SAMPLE_DESIGN_MEASURED.cd,
    SAMPLE_DESIGN_MEASURED.frontalAreaM2,
    HIGHWAY_SPEED_KMH,
  );

  return (
    <section id="results" className="py-10 border-t border-borderSubtle" aria-labelledby="results-heading">
      <div className="mb-6">
        <div className="text-xs font-mono uppercase tracking-wider text-accent mb-1">
          Validation benchmark · 22 Nov 2026
        </div>
        <h2 id="results-heading" className="text-xl font-semibold text-textPrimary tracking-tight">
          Measured results vs. engineering targets
        </h2>
        <p className="text-sm text-textSecondary mt-1">
          Evaluated on laptop CPU against the official DrivAerNet++ validation split (555 designs).
          Targets are shown alongside measured values with misses visible.
        </p>
      </div>

      <div className="bg-surface border border-borderStrong rounded-md p-4 mb-6 flex items-start gap-3">
        <IconAlertTriangle size={18} className="text-statusWarn shrink-0 mt-0.5" />
        <div className="text-sm text-textSecondary">
          <strong className="text-textPrimary font-semibold">Honest status:</strong> Inference
          latency (0.051 ms vs. &lt; 2 ms) and conformal uncertainty calibration (93.15% at 90%
          nominal, 96.76% at 95% nominal) are met. Aerodynamic accuracy targets (Cd MAE &lt; 0.005,
          Cd R² &gt; 0.96) are <strong className="text-statusMiss font-semibold">not yet met</strong>.
          Estateback drag is the weakest subgroup.
        </div>
      </div>

      <div className="bg-surface border border-borderSubtle rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-inset border-b border-borderSubtle font-mono text-xs uppercase text-textSecondary">
              <th scope="col" className="py-3 px-4 font-medium">Metric</th>
              <th scope="col" className="py-3 px-4 font-medium">Model / scope</th>
              <th scope="col" className="py-3 px-4 font-medium text-right">Measured</th>
              <th scope="col" className="py-3 px-4 font-medium text-right">Target</th>
              <th scope="col" className="py-3 px-4 font-medium">Status</th>
              <th scope="col" className="py-3 px-4 font-medium">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borderSubtle">
            {MEASURED_RESULTS.map((row) => (
              <tr key={`${row.metric}-${row.modelOrScope}`} className="hover:bg-inset/60">
                <td className="py-3 px-4 font-medium text-textPrimary whitespace-nowrap">
                  {row.metric}
                </td>
                <td className="py-3 px-4 font-mono text-xs text-textSecondary">
                  {row.modelOrScope}
                </td>
                <td className="py-3 px-4 font-mono font-semibold text-textPrimary text-right tabular-nums whitespace-nowrap">
                  {row.measured}
                </td>
                <td className="py-3 px-4 font-mono text-textSecondary text-right tabular-nums whitespace-nowrap">
                  {row.target}
                </td>
                <td className="py-3 px-4 whitespace-nowrap">
                  {row.status === 'MET' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono rounded-sm bg-statusMetBg text-statusMet border border-[var(--status-met-border)]">
                      <IconCheck size={12} />
                      MET
                    </span>
                  )}
                  {row.status === 'NOT MET' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono rounded-sm bg-statusMissBg text-statusMiss border border-[var(--status-miss-border)]">
                      <IconX size={12} />
                      NOT MET
                    </span>
                  )}
                  {row.status === 'BASELINE' && (
                    <span className="inline-flex items-center px-2 py-0.5 text-xs font-mono rounded-sm bg-inset text-textSecondary border border-borderStrong">
                      MEASURED
                    </span>
                  )}
                </td>
                <td className="py-3 px-4 text-xs text-textMuted max-w-xs">{row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 bg-inset border border-borderSubtle rounded-md p-4 flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
        <span className="text-textSecondary uppercase">Sample car (real design F_S_WWC_WM_520, val split):</span>
        <div className="flex flex-wrap gap-5 text-textPrimary">
          <span>Cd: {SAMPLE_DESIGN_MEASURED.cd.toFixed(4)}</span>
          <span>Cl: {SAMPLE_DESIGN_MEASURED.cl.toFixed(4)}</span>
          <span>Frontal area: {SAMPLE_DESIGN_MEASURED.frontalAreaM2.toFixed(2)} m²</span>
          <span>Aero power: {samplePower.toFixed(1)} kW @ 110 km/h</span>
        </div>
      </div>
    </section>
  );
}
