'use client';

import React from 'react';
import { PIPELINE_STEPS } from '@/lib/data';
import { IconArrowRight, IconCpu } from './Icons';

export function PipelineSection() {
  return (
    <section id="pipeline" className="py-10 border-t border-borderSubtle" aria-labelledby="pipeline-heading">
      <div className="mb-6">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-accent mb-1">
          <IconCpu size={14} />
          <span>System architecture</span>
        </div>
        <h2 id="pipeline-heading" className="text-xl font-semibold text-textPrimary tracking-tight">
          How AeroSurrogate works
        </h2>
      </div>

      <ol className="grid grid-cols-1 md:grid-cols-5 gap-3">
        {PIPELINE_STEPS.map((item, idx) => (
          <li
            key={item.step}
            className="bg-surface border border-borderSubtle rounded-md p-4 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-xs text-accent font-semibold">{item.step}</span>
                {idx < PIPELINE_STEPS.length - 1 && (
                  <IconArrowRight size={14} className="text-textMuted hidden md:block" />
                )}
              </div>
              <h3 className="text-sm font-semibold text-textPrimary mb-1.5">{item.title}</h3>
              <p className="text-xs text-textSecondary mb-2">{item.summary}</p>
            </div>
            <p className="text-xs text-textMuted border-t border-borderSubtle pt-2 mt-2">
              {item.detail}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
