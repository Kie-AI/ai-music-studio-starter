import type { ReactNode } from 'react';

export const metadata = {
  title: 'Kie.ai AI Music Studio & Virtual Vocalist Workbench',
  description:
    'Reference Next.js & TypeScript workbench for Suno V6 song generation, karaoke LRC lyrics, stem separation, lossless WAV, and OmniHuman 2.0 lip-sync music videos on Kie.ai.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
          backgroundColor: '#0b0d12',
          color: '#e5e7eb',
        }}
      >
        {children}
      </body>
    </html>
  );
}
