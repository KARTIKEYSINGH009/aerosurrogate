import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'AeroSurrogate — Wind-Tunnel Console',
  description:
    'A working wind-tunnel console for the AeroSurrogate ML surrogate: move the geometry, the trained ONNX model re-runs in your browser, and Cd, Cl, and EV highway range update live. DrivAerNet++ geometry, calibrated 95% conformal intervals, constrained inverse design.',
};

export default function ConsoleLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <>{children}</>;
}
