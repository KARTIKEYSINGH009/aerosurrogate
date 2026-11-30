import type { Metadata } from 'next';
import { IBM_Plex_Mono, Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'AeroSurrogate — Wind-Tunnel Console',
  description:
    'A working wind-tunnel console for the AeroSurrogate ML surrogate: move the geometry, the trained ONNX model re-runs in your browser, and Cd, Cl, and EV highway range update live. DrivAerNet++ geometry, calibrated 95% conformal intervals, constrained inverse design.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${ibmPlexMono.variable}`}>
      <body className="font-sans bg-canvas text-textPrimary antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 btn-primary px-3 py-1.5 text-xs font-mono"
        >
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
