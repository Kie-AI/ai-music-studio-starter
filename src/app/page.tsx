'use client';

import { useState } from 'react';

export default function StudioWorkbenchPage() {
  const [title, setTitle] = useState('Neon Harbor');
  const [style, setStyle] = useState(
    '80s analog synthpop, warm mezzo soprano vocal, arpeggiated synth bass, crisp club hats'
  );
  const [lyrics, setLyrics] = useState(
    '[Verse 1]\nSodium lamps along pier ninetythree\nStatic on the ferry radio\n\n[Chorus]\nMeet me where the harbor signal glows\nOut past the breakwater where the night tide goes'
  );
  const [preview, setPreview] = useState<string>('');

  async function runSanitizeCheck() {
    const res = await fetch('/api/studio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'sanitize', style, lyrics, autoRewriteArtists: true }),
    });
    const json = await res.json();
    setPreview(JSON.stringify(json.data, null, 2));
  }

  return (
    <main style={{ maxWidth: 880, margin: '0 auto', padding: '48px 24px' }}>
      <h1 style={{ fontSize: 28, marginBottom: 8 }}>
        Kie.ai Indie Music &amp; Virtual Vocalist Workbench
      </h1>
      <p style={{ color: '#9ca3af', marginBottom: 28 }}>
        Reference Next.js App Router starter chaining Suno V6 track generation, word-aligned LRC
        lyrics, stem separation, lossless WAV, and OmniHuman 2.0 lip-sync performance clips.
      </p>

      <div style={{ display: 'grid', gap: 16 }}>
        <label style={{ display: 'grid', gap: 6 }}>
          <span>Track Title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            style={{
              padding: 10,
              borderRadius: 8,
              border: '1px solid #272b36',
              background: '#131722',
              color: '#f3f4f6',
            }}
          />
        </label>

        <label style={{ display: 'grid', gap: 6 }}>
          <span>Sonic Style Tags</span>
          <input
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            style={{
              padding: 10,
              borderRadius: 8,
              border: '1px solid #272b36',
              background: '#131722',
              color: '#f3f4f6',
            }}
          />
        </label>

        <label style={{ display: 'grid', gap: 6 }}>
          <span>Structured Lyrics ([Verse] / [Chorus])</span>
          <textarea
            rows={7}
            value={lyrics}
            onChange={(e) => setLyrics(e.target.value)}
            style={{
              padding: 10,
              borderRadius: 8,
              border: '1px solid #272b36',
              background: '#131722',
              color: '#f3f4f6',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            }}
          />
        </label>

        <div>
          <button
            onClick={runSanitizeCheck}
            style={{
              padding: '10px 18px',
              borderRadius: 8,
              border: 'none',
              background: '#3b82f6',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Inspect Sonic Style Guard
          </button>
        </div>

        {preview ? (
          <pre
            style={{
              padding: 16,
              borderRadius: 8,
              background: '#131722',
              border: '1px solid #272b36',
              overflowX: 'auto',
              fontSize: 13,
            }}
          >
            {preview}
          </pre>
        ) : null}
      </div>
    </main>
  );
}
