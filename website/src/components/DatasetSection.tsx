'use client';

import React from 'react';
import { DATASET_STATS } from '@/lib/data';
import { IconDatabase } from './Icons';

const BODIES = [
  { id: 'fastback', label: 'Fastback' },
  { id: 'notchback', label: 'Notchback' },
  { id: 'estateback', label: 'Estateback' },
] as const;

export function DatasetSection() {
  return (
    <section id="dataset" className="py-10 border-t border-borderSubtle" aria-labelledby="dataset-heading">
      <div className="mb-6">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-accent mb-1">
          <IconDatabase size={14} />
          <span>Dataset &amp; licensing</span>
        </div>
        <h2 id="dataset-heading" className="text-xl font-semibold text-textPrimary tracking-tight">
          DrivAerNet++ (MIT, NeurIPS 2024)
        </h2>
        <p className="text-sm text-textSecondary mt-1">
          The usable merged set is 4,051 designs with measured Cd, Cl, and frontal area.
          The full dataset holds 8,150 designs; the rest lack a complete parameter record.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-surface border border-borderSubtle rounded-md p-5">
          <h3 className="text-xs font-mono uppercase text-textMuted mb-2">Merged tabular set</h3>
          <div className="font-mono text-xl font-semibold text-textPrimary">4,051 designs</div>
          <p className="text-xs text-textSecondary mt-2">
            23 geometric parameters across fastback, notchback, and estateback. Splits:
            train 2,937, validation 555, test 559.
          </p>
        </div>

        <div className="bg-surface border border-borderSubtle rounded-md p-5">
          <h3 className="text-xs font-mono uppercase text-textMuted mb-2">Dataset licence</h3>
          <div className="font-mono text-xl font-semibold text-textPrimary">CC BY-NC 4.0</div>
          <p className="text-xs text-textSecondary mt-2">
            DrivAerNet++ is published by MIT under Creative Commons Attribution-NonCommercial
            4.0 International. Non-commercial research use with attribution.
          </p>
        </div>

        <div className="bg-surface border border-borderSubtle rounded-md p-5">
          <h3 className="text-xs font-mono uppercase text-textMuted mb-2">Source code licence</h3>
          <div className="font-mono text-xl font-semibold text-textPrimary">MIT licence</div>
          <p className="text-xs text-textSecondary mt-2">
            AeroSurrogate training pipelines, FastAPI endpoints, ONNX export scripts, and this
            website UI are licensed under the MIT licence.
          </p>
        </div>
      </div>

      <div className="mt-4 bg-surface border border-borderSubtle rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-inset border-b border-borderSubtle font-mono text-xs uppercase text-textSecondary">
              <th scope="col" className="py-3 px-4 font-medium">Body type</th>
              <th scope="col" className="py-3 px-4 font-medium text-right">Designs</th>
              <th scope="col" className="py-3 px-4 font-medium text-right">Mean Cd</th>
              <th scope="col" className="py-3 px-4 font-medium text-right">Cd R² (LightGBM)</th>
              <th scope="col" className="py-3 px-4 font-medium text-right">Share of val error</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borderSubtle">
            {BODIES.map((b) => (
              <tr key={b.id} className="hover:bg-inset/60">
                <td className="py-3 px-4 font-medium text-textPrimary">{b.label}</td>
                <td className="py-3 px-4 font-mono text-textPrimary text-right tabular-nums">
                  {DATASET_STATS.bodyCounts[b.id].toLocaleString()}
                </td>
                <td className="py-3 px-4 font-mono text-textPrimary text-right tabular-nums">
                  {DATASET_STATS.meanCdByBody[b.id].toFixed(3)}
                </td>
                <td className="py-3 px-4 font-mono text-textPrimary text-right tabular-nums">
                  {DATASET_STATS.cdR2ByBody[b.id].toFixed(2)}
                </td>
                <td className="py-3 px-4 font-mono text-textPrimary text-right tabular-nums">
                  {DATASET_STATS.valErrorShare[b.id].toFixed(1)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-textMuted">
        Estateback holds 38.7% of the validation cars but 62.2% of the squared error. That is
        why the estateback fix is the next build step.
      </p>
    </section>
  );
}
