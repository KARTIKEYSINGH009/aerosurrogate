'use client';

import React from 'react';
import { AnimatedNumber } from './MotionPrimitives';
import type { PredictionResult } from '@/lib/data';
import { DATASET_STATS, SAMPLE_DESIGN_MEASURED } from '@/lib/data';

const GAUGE_MIN = 0.2;
const GAUGE_MAX = 0.32;

/**
 * Horizontal Cd gauge. The bar is the dataset Cd range (0.200 to 0.320).
 * The green band is the calibrated 95% conformal interval around the live
 * prediction; the tick marks the dataset mean Cd (0.2541) and, on the
 * default car, the measured Cd of the real design (0.2667).
 */
export function CdGauge({ prediction }: { prediction: PredictionResult }) {
  const pct = (v: number) => `${Math.min(100, Math.max(0, ((v - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN)) * 100))}%`;
  const ciLowPct = pct(prediction.cdCiLow);
  const ciHighPct = pct(prediction.cdCiHigh);
  const cdPct = pct(prediction.cd);
  const meanPct = pct(DATASET_STATS.cdMean);

  return (
    <div className="bg-surface border border-borderSubtle rounded-md p-4">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-xs font-mono uppercase tracking-wider text-textMuted">
          Drag coefficient (Cd)
        </div>
        <div className="text-xs font-mono text-textMuted">
          95% CI [{prediction.cdCiLow.toFixed(3)}, {prediction.cdCiHigh.toFixed(3)}]
        </div>
      </div>

      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-3xl font-semibold text-textPrimary tabular-nums">
          <AnimatedNumber value={prediction.cd} decimals={3} />
        </span>
        <span className="text-xs font-mono text-textMuted">live prediction</span>
      </div>

      <div
        className="relative mt-4 h-3 bg-inset border border-borderSubtle rounded-sm"
        role="img"
        aria-label={`Drag coefficient ${prediction.cd.toFixed(3)}, 95 percent interval ${prediction.cdCiLow.toFixed(3)} to ${prediction.cdCiHigh.toFixed(3)}`}
      >
        <div
          className="absolute top-0 bottom-0 bg-accent-surface border-x border-accent"
          style={{ left: ciLowPct, width: `calc(${ciHighPct} - ${ciLowPct})` }}
        />
        <div
          className="absolute top-[-4px] bottom-[-4px] w-[2px] bg-textPrimary"
          style={{ left: cdPct }}
        />
        <div
          className="absolute top-0 bottom-0 w-px bg-textMuted"
          style={{ left: meanPct }}
          title="Dataset mean Cd 0.2541"
        />
      </div>
      <div className="mt-1 flex justify-between text-[11px] font-mono text-textMuted">
        <span>0.200</span>
        <span>mean 0.2541</span>
        <span>0.320</span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs font-mono">
        <div className="bg-inset border border-borderSubtle rounded-sm p-2.5">
          <div className="text-textMuted">Measured, this design</div>
          <div className="text-sm font-semibold text-textPrimary mt-0.5">
            {SAMPLE_DESIGN_MEASURED.cd.toFixed(4)}
          </div>
          <div className="text-textMuted mt-0.5">F_S_WWC_WM_520, val split</div>
        </div>
        <div className="bg-inset border border-borderSubtle rounded-sm p-2.5">
          <div className="text-textMuted">Prediction error here</div>
          <div className="text-sm font-semibold text-textPrimary mt-0.5">
            {(prediction.cd - SAMPLE_DESIGN_MEASURED.cd).toFixed(4)}
          </div>
          <div className="text-textMuted mt-0.5">live minus measured</div>
        </div>
      </div>
    </div>
  );
}
