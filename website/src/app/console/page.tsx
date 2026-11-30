'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  PredictionResult,
  REPO_LINKS,
  SAMPLE_GEOMETRY,
  SAMPLE_DESIGN_BODY,
} from '@/lib/data';
import type { BodyType } from '@/lib/features';
import { predictLocal, samplePrediction } from '@/lib/predict';
import { requestPrediction } from '@/lib/api';
import { CdGauge } from '@/components/CdGauge';
import { ConsolePanel } from '@/components/ConsolePanel';
import { Sensitivity } from '@/components/Sensitivity';
import { OptimizerSection } from '@/components/OptimizerSection';
import { ResultsSection } from '@/components/ResultsSection';
import { PipelineSection } from '@/components/PipelineSection';
import { DatasetSection } from '@/components/DatasetSection';
import { ParameterTable } from '@/components/ParameterTable';
import { AnimatedNumber } from '@/components/MotionPrimitives';
import { IconExternalLink, IconGitHub, IconWind } from '@/components/Icons';

const WindTunnel3D = dynamic(
  () => import('@/components/WindTunnel3D').then((m) => m.WindTunnel3D),
  {
    ssr: false,
    loading: () => (
      <div className="h-[380px] bg-inset border border-borderSubtle rounded-md flex items-center justify-center font-mono text-xs text-textMuted">
        Loading wind tunnel viewport…
      </div>
    ),
  },
);

const LOCAL_ENGINE_NOTE =
  'Live prediction from the in-browser model: the repo ONNX joint MLP running on this page. Set a FastAPI URL below to route through the backend instead.';

/**
 * Wind-Tunnel Console. The whole page is the instrument bench: the 3D car
 * and every number on it are driven by the same geometry, through the same
 * trained model, on every slider move. No decorative motion, no hero
 * brochure. The console is the product.
 */
export default function HomePage() {
  const [geometry, setGeometry] = useState<Record<string, number>>({ ...SAMPLE_GEOMETRY });
  const [bodyType, setBodyType] = useState<BodyType>(SAMPLE_DESIGN_BODY);
  const [prediction, setPrediction] = useState<PredictionResult>(() => samplePrediction());
  const [engineNote, setEngineNote] = useState<string>(LOCAL_ENGINE_NOTE);
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(process.env.NEXT_PUBLIC_API_URL || '');
  const [modelReady, setModelReady] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The local model runs synchronously in the browser; use it for every
  // slider move so the console stays instant.
  const runLocal = useCallback((nextGeometry: Record<string, number>) => {
    try {
      const result = predictLocal(nextGeometry);
      setPrediction(result);
      setEngineNote(LOCAL_ENGINE_NOTE);
      setModelReady(true);
    } catch {
      setPrediction(samplePrediction());
      setEngineNote('Sample data: measured values for validation-split design F_S_WWC_WM_520. The model did not run.');
      setModelReady(false);
    }
  }, []);

  // Initial prediction on mount (client-only, avoids a hydration mismatch).
  useEffect(() => {
    runLocal(SAMPLE_GEOMETRY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When a FastAPI URL is configured, try it (debounced); the local model
  // stays the fallback and keeps the console live either way.
  useEffect(() => {
    if (!apiBaseUrl) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const { data, engineNote: note } = await requestPrediction(geometry, apiBaseUrl);
      setPrediction(data);
      setEngineNote(note);
      setModelReady(data.isLive);
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [geometry, apiBaseUrl]);

  const handleGeometryChange = (next: Record<string, number>) => {
    setGeometry(next);
    if (!apiBaseUrl) runLocal(next);
  };

  const handleReset = () => {
    setGeometry({ ...SAMPLE_GEOMETRY });
    setBodyType(SAMPLE_DESIGN_BODY);
    runLocal(SAMPLE_GEOMETRY);
  };

  const handleApplyOptimized = (bestGeometry: Record<string, number>) => {
    setGeometry(bestGeometry);
    runLocal(bestGeometry);
    document.getElementById('console')?.scrollIntoView({ behavior: 'smooth' });
  };

  const connectBackend = async () => {
    const { data, engineNote: note } = await requestPrediction(geometry, apiBaseUrl);
    setPrediction(data);
    setEngineNote(note);
    setModelReady(data.isLive);
  };

  const telemetry: { label: string; value: number; decimals: number; suffix: string }[] = [
    { label: 'Lift (Cl)', value: prediction.cl, decimals: 3, suffix: '' },
    { label: 'Frontal area', value: prediction.frontalAreaM2, decimals: 2, suffix: ' m²' },
    { label: 'Drag area (Cd·A)', value: prediction.cdaM2, decimals: 3, suffix: ' m²' },
    { label: 'Aero power @ 110 km/h', value: prediction.aeroPowerKw, decimals: 1, suffix: ' kW' },
    { label: 'Highway range (75 kWh)', value: prediction.cruisingRangeKm, decimals: 0, suffix: ' km' },
    { label: 'Range vs Cd 0.285 ref', value: prediction.rangeDeltaKm, decimals: 1, suffix: ' km' },
    { label: 'Consumption', value: prediction.consumptionWhPerKm, decimals: 1, suffix: ' Wh/km' },
    { label: 'Model latency (this run)', value: prediction.latencyMs, decimals: 2, suffix: ' ms' },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-40 bg-canvas border-b border-borderSubtle">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-2 text-textPrimary font-semibold text-sm">
            <IconWind size={18} className="text-accent" />
            <span>AeroSurrogate</span>
            <span className="hidden sm:inline text-xs font-mono font-normal text-textMuted">
              wind-tunnel console
            </span>
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-5 text-xs font-mono text-textSecondary">
            <a href="#console" className="hover:text-textPrimary transition-colors">Console</a>
            <a href="#optimizer" className="hover:text-textPrimary transition-colors">Inverse design</a>
            <a href="#results" className="hover:text-textPrimary transition-colors">Measured results</a>
            <a href="#dataset" className="hover:text-textPrimary transition-colors">Dataset</a>
            <a href="#pipeline" className="hover:text-textPrimary transition-colors">Pipeline</a>
          </nav>

          <div className="flex items-center gap-2">
            <span
              className={`hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-mono rounded-sm border ${
                prediction.isLive
                  ? 'bg-statusMetBg text-statusMet border-[var(--status-met-border)]'
                  : 'bg-statusWarnBg text-statusWarn border-[var(--status-warn-border)]'
              }`}
            >
              {prediction.isLive ? 'LIVE · ONNX IN BROWSER' : 'SAMPLE DATA'}
            </span>
            <a
              href={REPO_LINKS.github}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary px-2.5 py-1.5 text-xs font-mono inline-flex items-center gap-1.5"
            >
              <IconGitHub size={14} />
              <span>GitHub</span>
            </a>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6">
        {/* Console intro: a bench label, not a hero headline. */}
        <section id="top" className="pt-6 pb-4">
          <div className="text-xs font-mono uppercase tracking-wider text-accent mb-1.5">
            DrivAerNet++ · Physics-informed ML surrogate
          </div>
          <h1 className="text-2xl font-semibold text-textPrimary tracking-tight">
            Car drag in milliseconds, not hours of CFD.
          </h1>
          <p className="text-sm text-textSecondary mt-1.5 max-w-3xl">
            Move a slider and the model re-runs: the 3D car reshapes, Cd, Cl, and EV range
            update, and the streamlines react. The prediction below is the repo&apos;s own
            trained joint MLP, running in your browser. The default car is real design{' '}
            <span className="font-mono">F_S_WWC_WM_520</span> from the validation split.
          </p>
        </section>

        {/* The console */}
        <section id="console" className="pb-4" aria-label="Wind tunnel console">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-8 space-y-4">
              <WindTunnel3D
                cd={prediction.cd}
                bodyType={bodyType}
                geometry={geometry}
                windSpeedKmh={110}
              />
              <CdGauge prediction={prediction} />

              <div className="bg-surface border border-borderSubtle rounded-md p-4">
                <div className="text-xs font-mono uppercase tracking-wider text-textMuted mb-3">
                  Telemetry · 110 km/h · 75 kWh reference EV
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {telemetry.map((t) => (
                    <div key={t.label} className="bg-inset border border-borderSubtle rounded-sm p-2.5">
                      <div className="text-[11px] font-mono text-textMuted">{t.label}</div>
                      <div className="text-sm font-semibold text-textPrimary mt-0.5 tabular-nums">
                        <AnimatedNumber value={t.value} decimals={t.decimals} suffix={t.suffix} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 pt-3 border-t border-borderSubtle">
                  <label htmlFor="api-base-url" className="block text-[11px] font-mono text-textMuted mb-1">
                    FastAPI backend URL (optional — the repo endpoints are currently stubs, so the in-browser model is the live engine)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="api-base-url"
                      type="url"
                      placeholder="https://your-fastapi-host"
                      value={apiBaseUrl}
                      onChange={(e) => setApiBaseUrl(e.target.value)}
                      className="aero-input flex-1 text-xs font-mono"
                    />
                    <button type="button" onClick={connectBackend} className="btn-secondary px-2.5 text-xs font-mono">
                      Connect
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-4">
              <ConsolePanel
                geometry={geometry}
                bodyType={bodyType}
                onGeometryChange={handleGeometryChange}
                onBodyTypeChange={setBodyType}
                onReset={handleReset}
                engineNote={engineNote}
                isSample={!modelReady}
              />
            </div>
          </div>
        </section>

        {/* Live sensitivity */}
        <section className="py-4" aria-label="What drives Cd">
          <Sensitivity geometry={geometry} />
        </section>

        {/* Inverse design */}
        <section id="optimizer" className="py-4" aria-label="Inverse design">
          <OptimizerSection
            startGeometry={geometry}
            onApplyGeometry={handleApplyOptimized}
            apiBaseUrl={apiBaseUrl}
          />
        </section>

        <ResultsSection />
        <DatasetSection />
        <PipelineSection />
        <ParameterTable geometry={geometry} />
      </main>

      <footer className="border-t border-borderSubtle bg-surface mt-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs font-mono text-textMuted">
          <div>
            AeroSurrogate · Code MIT · Dataset DrivAerNet++ (MIT, CC BY-NC 4.0) · Built by Kartikey Singh
          </div>
          <div className="flex items-center gap-5">
            <a
              href={REPO_LINKS.github}
              target="_blank"
              rel="noreferrer"
              className="text-textSecondary hover:text-textPrimary inline-flex items-center gap-1"
            >
              <IconGitHub size={14} />
              <span>github.com/KARTIKEYSINGH009/aerosurrogate</span>
            </a>
            <a
              href={REPO_LINKS.live}
              target="_blank"
              rel="noreferrer"
              className="text-textSecondary hover:text-textPrimary inline-flex items-center gap-1"
            >
              <IconExternalLink size={14} />
              <span>aerosurrogate.vercel.app</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
