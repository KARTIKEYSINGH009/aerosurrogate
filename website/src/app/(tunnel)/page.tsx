'use client';

import dynamic from 'next/dynamic';

const WindTunnelApp = dynamic(() => import('@/neon/WindTunnelApp'), {
  ssr: false,
  loading: () => (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: '#1B1D1F',
        color: '#F3F4F2',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'IBM Plex Mono, monospace',
        fontSize: 13,
      }}
    >
      Starting wind tunnel…
    </div>
  ),
});

export default function TunnelPage() {
  return <WindTunnelApp />;
}
