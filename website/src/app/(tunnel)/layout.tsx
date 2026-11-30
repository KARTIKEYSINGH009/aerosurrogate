import type { Metadata } from 'next';
import '../../neon/neon.css';

export const metadata: Metadata = {
  title: 'AeroSurrogate — 3D Wind Tunnel',
  description:
    'Fly through a 3D wind tunnel: the AeroSurrogate ML surrogate predicts drag, lift and EV highway range from car geometry in milliseconds. DrivAerNet++ geometry, live ONNX model in your browser.',
};

export default function TunnelLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <>{children}</>;
}
