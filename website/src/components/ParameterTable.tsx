'use client';

import React from 'react';
import { RAW_GEOMETRY_COLUMNS } from '@/lib/features';
import { PINNED_PARAM_LABELS, SLIDERS } from '@/lib/data';
import { IconChevronDown } from './Icons';

const SLIDER_LABELS: Record<string, string> = Object.fromEntries(
  SLIDERS.map((s) => [s.key, s.label]),
);

/**
 * All 23 geometry parameters, live. The six console sliders are marked
 * "console", the other 17 stay pinned to the sample design and are marked
 * "pinned". Values are the deltas the model actually eats, in the units the
 * dataset uses (degrees for angles, mm for lengths).
 */
export function ParameterTable({ geometry }: { geometry: Record<string, number> }) {
  return (
    <section id="parameters" className="py-10 border-t border-borderSubtle" aria-labelledby="parameters-heading">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-accent mb-1">
              Full geometry
            </div>
            <h2 id="parameters-heading" className="text-xl font-semibold text-textPrimary tracking-tight">
              All 23 parameters, live
            </h2>
            <p className="text-sm text-textSecondary mt-1">
              Six are on the console. Seventeen are pinned to the sample design. Every value
              below is the delta the model eats, in dataset units.
            </p>
          </div>
          <span className="btn-secondary p-2 shrink-0 transition-transform group-open:rotate-180">
            <IconChevronDown size={16} />
          </span>
        </summary>

        <div className="mt-6 bg-surface border border-borderSubtle rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-inset border-b border-borderSubtle font-mono text-xs uppercase text-textSecondary">
                <th scope="col" className="py-3 px-4 font-medium">Parameter</th>
                <th scope="col" className="py-3 px-4 font-medium">Code name</th>
                <th scope="col" className="py-3 px-4 font-medium text-right">Delta value</th>
                <th scope="col" className="py-3 px-4 font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderSubtle">
              {RAW_GEOMETRY_COLUMNS.map((key) => {
                const isSlider = key in SLIDER_LABELS;
                const label = isSlider ? SLIDER_LABELS[key] : PINNED_PARAM_LABELS[key] ?? key;
                return (
                  <tr key={key} className="hover:bg-inset/60">
                    <td className="py-2.5 px-4 font-medium text-textPrimary">{label}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-textSecondary">{key}</td>
                    <td className="py-2.5 px-4 font-mono text-textPrimary text-right tabular-nums">
                      {geometry[key] >= 0 ? '+' : ''}
                      {geometry[key].toFixed(2)}
                    </td>
                    <td className="py-2.5 px-4">
                      {isSlider ? (
                        <span className="inline-flex items-center px-2 py-0.5 text-xs font-mono rounded-sm bg-statusMetBg text-statusMet border border-[var(--status-met-border)]">
                          CONSOLE
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 text-xs font-mono rounded-sm bg-inset text-textSecondary border border-borderStrong">
                          PINNED
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
