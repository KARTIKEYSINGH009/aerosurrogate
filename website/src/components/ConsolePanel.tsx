'use client';

import React from 'react';
import { SLIDERS, SAMPLE_GEOMETRY } from '@/lib/data';
import type { BodyType } from '@/lib/features';
import { IconRotateCcw, IconSliders } from './Icons';

interface ConsolePanelProps {
  geometry: Record<string, number>;
  bodyType: BodyType;
  onGeometryChange: (next: Record<string, number>) => void;
  onBodyTypeChange: (next: BodyType) => void;
  onReset: () => void;
  engineNote: string;
  isSample: boolean;
}

const BODY_TYPES: { id: BodyType; label: string; note: string }[] = [
  { id: 'fastback', label: 'Fastback', note: 'Mean Cd 0.244' },
  { id: 'notchback', label: 'Notchback', note: 'Mean Cd 0.246' },
  { id: 'estateback', label: 'Estateback', note: 'Mean Cd 0.272' },
];

/**
 * Parameter console. Six sliders move the geometry deltas the model actually
 * eats (ranges are the real dataset min/max). Body type is not a model
 * input, it reshapes the 3D car and selects the group conformal band.
 * The other 17 parameters stay pinned to the sample design and are listed
 * in the full parameter table below.
 */
export function ConsolePanel({
  geometry,
  bodyType,
  onGeometryChange,
  onBodyTypeChange,
  onReset,
  engineNote,
  isSample,
}: ConsolePanelProps) {
  const setParam = (key: string, value: number) => {
    onGeometryChange({ ...geometry, [key]: value });
  };

  return (
    <div className="bg-surface border border-borderSubtle rounded-md p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-textPrimary">
          <IconSliders size={15} className="text-accent" />
          <span>Parameter console</span>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="btn-secondary px-2 py-1 text-xs font-mono inline-flex items-center gap-1"
        >
          <IconRotateCcw size={13} />
          Reset
        </button>
      </div>

      <div className="mt-3">
        <div className="text-[11px] font-mono text-textMuted mb-1.5">Body type</div>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Body type">
          {BODY_TYPES.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onBodyTypeChange(b.id)}
              aria-pressed={bodyType === b.id}
              className={`px-2 py-2 text-xs font-mono rounded-sm border text-left transition-colors ${
                bodyType === b.id
                  ? 'bg-accent text-[var(--accent-on-solid)] border-accent'
                  : 'bg-surface text-textSecondary border-borderStrong hover:text-textPrimary hover:border-textSecondary'
              }`}
            >
              <span className="block font-semibold">{b.label}</span>
              <span className={`block text-[11px] ${bodyType === b.id ? 'opacity-80' : 'text-textMuted'}`}>
                {b.note}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] font-mono text-textMuted">
          Body type is not a model input. It reshapes the 3D car and selects the group conformal band.
        </p>
      </div>

      <div className="mt-4 space-y-4">
        {SLIDERS.map((s) => {
          const value = geometry[s.key] ?? SAMPLE_GEOMETRY[s.key];
          return (
            <div key={s.key}>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={`slider-${s.key}`} className="text-xs font-medium text-textPrimary">
                  {s.label}
                </label>
                <span className="text-xs font-mono text-textPrimary tabular-nums">
                  {value >= 0 ? '+' : ''}
                  {value.toFixed(s.step < 0.1 ? 2 : 1)} {s.unit}
                </span>
              </div>
              <input
                id={`slider-${s.key}`}
                type="range"
                className="aero-slider mt-1.5"
                min={s.min}
                max={s.max}
                step={s.step}
                value={value}
                onChange={(e) => setParam(s.key, Number(e.target.value))}
                aria-valuetext={`${value.toFixed(2)} ${s.unit}`}
              />
              <div className="mt-0.5 flex justify-between text-[11px] font-mono text-textMuted">
                <span>
                  {s.min} {s.unit}
                </span>
                <span>
                  {s.max} {s.unit}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-textMuted">{s.why}</p>
            </div>
          );
        })}
      </div>

      <div className="mt-4 border-t border-borderSubtle pt-3">
        <div className="text-[11px] font-mono uppercase tracking-wider text-textMuted mb-1">
          Engine
        </div>
        <p className="text-xs text-textSecondary leading-relaxed">{engineNote}</p>
        {isSample && (
          <p className="mt-2 inline-block bg-statusWarnBg text-statusWarn border border-[var(--status-warn-border)] rounded-sm px-2 py-1 text-[11px] font-mono">
            SAMPLE DATA — the model did not run
          </p>
        )}
      </div>
    </div>
  );
}
