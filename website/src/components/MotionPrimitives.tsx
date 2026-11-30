'use client';

import React, { useEffect, useState } from 'react';
import { useReducedMotion, useSpring, useTransform } from 'framer-motion';

/**
 * Motion Primitives (MIT pattern) — AnimatedNumber.
 * The only motion on this page: numbers interpolate when the underlying
 * data changes, so the reader sees a value move instead of jumping.
 * Snaps instantly under prefers-reduced-motion. No scroll reveals,
 * no fade-ins, no decorative animation anywhere on this site.
 */
interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

export function AnimatedNumber({
  value,
  decimals = 3,
  prefix = '',
  suffix = '',
  className,
}: AnimatedNumberProps) {
  const prefersReduced = useReducedMotion();
  const spring = useSpring(value, { stiffness: 180, damping: 28, mass: 0.6 });
  const display = useTransform(spring, (latest) => `${prefix}${latest.toFixed(decimals)}${suffix}`);
  const [rendered, setRendered] = useState(`${prefix}${value.toFixed(decimals)}${suffix}`);

  useEffect(() => {
    if (prefersReduced) {
      setRendered(`${prefix}${value.toFixed(decimals)}${suffix}`);
      return;
    }
    spring.set(value);
  }, [value, decimals, prefix, suffix, prefersReduced, spring]);

  useEffect(() => {
    if (prefersReduced) return;
    return display.on('change', (v) => setRendered(v));
  }, [display, prefersReduced]);

  return <span className={className}>{rendered}</span>;
}
