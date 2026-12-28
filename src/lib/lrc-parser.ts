/**
 * Converts Kie.ai `/api/v1/generate/get-timestamped-lyrics` word-level `alignedWords`
 * into:
 *   1. Standard line-level `.lrc` karaoke text (`[mm:ss.xx] Lyric line`)
 *   2. Structural section time windows (`[Verse]`, `[Chorus]`, `[Bridge]`) so downstream
 *      audio/video tools (e.g. virtual singer lip-sync clips) can slice the exact chorus hook.
 */

export interface AlignedWord {
  word: string;
  startS?: number;
  endS?: number;
  success?: boolean;
}

export interface SongSectionWindow {
  type: string;
  tag: string;
  startS: number;
  endS: number;
  lineCount: number;
}

export function formatLrcTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds || 0);
  const mins = Math.floor(safe / 60);
  const secs = (safe % 60).toFixed(2).padStart(5, '0');
  return `[${String(mins).padStart(2, '0')}:${secs}]`;
}

export function buildLrcAndSections(alignedWords: AlignedWord[]): {
  lrcText: string;
  sections: SongSectionWindow[];
  primaryChorus: SongSectionWindow | null;
} {
  const lines: string[] = [];
  const sections: SongSectionWindow[] = [];
  let currentTokens: string[] = [];
  let currentLineStart: number | null = null;
  let currentSection: SongSectionWindow | null = null;

  const flushLine = () => {
    if (currentTokens.length > 0) {
      lines.push(`${formatLrcTimestamp(currentLineStart ?? 0)} ${currentTokens.join(' ')}`);
      if (currentSection) currentSection.lineCount += 1;
      currentTokens = [];
      currentLineStart = null;
    }
  };

  for (const item of alignedWords || []) {
    const raw = String(item.word ?? '');
    const startS = Number(item.startS ?? 0);
    const endS = Number(item.endS ?? startS);
    const segments = raw.split('\n');

    for (let i = 0; i < segments.length; i++) {
      if (i > 0) flushLine();
      const token = segments[i].trim();
      if (!token) continue;

      if (/^\[(intro|verse|pre-chorus|chorus|hook|bridge|outro)/i.test(token)) {
        flushLine();
        const type = token.replace(/[\[\]]/g, '').trim().toLowerCase().split(/[\s-]+/)[0];
        currentSection = { type, tag: token, startS, endS, lineCount: 0 };
        sections.push(currentSection);
        continue;
      }

      if (currentLineStart === null) currentLineStart = startS;
      currentTokens.push(token);
      if (currentSection) currentSection.endS = Math.max(currentSection.endS, endS);
    }
  }
  flushLine();

  const primaryChorus =
    sections.find((s) => s.type === 'chorus' || s.type === 'hook') ?? sections[0] ?? null;

  return {
    lrcText: lines.join('\n'),
    sections,
    primaryChorus,
  };
}
