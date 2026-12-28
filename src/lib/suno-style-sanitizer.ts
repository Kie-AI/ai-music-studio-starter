/**
 * Sonic Style Guard & Upstream False-Positive Disambiguator
 *
 * Helps developers avoid common upstream artist-name / producer-tag rejections:
 * 1. Silently disambiguates musical rhythm/vocal terms & number spellings that collide
 *    with obscure band names or registered producer tags (e.g. "skank", "soprano", "ninetythree").
 * 2. Suggests (or optionally rewrites) named recording artists into descriptive sonic equivalents.
 */

export interface SanitizeResult {
  safe: boolean;
  sanitizedStyle: string;
  sanitizedLyrics: string;
  appliedSilentFixes: Array<{ field: 'style' | 'lyrics'; from: string; to: string; reason: string }>;
  artistSuggestions: Array<{ artist: string; suggestedSonicStyle: string }>;
}

const SILENT_STYLE_DISAMBIGUATIONS: Record<string, { to: string; reason: string }> = {
  skank: { to: 'ska offbeat upstroke guitar', reason: 'Musical rhythm term collides with band name' },
  soprano: { to: 'operatic high female vocal', reason: 'Vocal range term collides with artist name' },
  'club hats': { to: 'club hi-hats', reason: 'Drum term collides with producer tag' },
  motorsport: { to: 'high-octane racing electronic', reason: 'Theme noun collides with producer tag' },
};

const SILENT_LYRIC_PRODUCER_TAG_FIXES: Record<string, { to: string; reason: string }> = {
  ninetythree: { to: '93', reason: 'Spelled-out number collides with producer tag; numeral sings identically' },
  'ocho de la manana': { to: '8 de la mañana', reason: 'Time phrase collides with producer tag' },
  'club hats': { to: 'club hi-hats', reason: 'Drum phrase collides with producer tag' },
  'let the band play': { to: 'let the music play on', reason: 'Phrase collides with producer tag' },
};

const ARTIST_TO_SONIC_STYLE: Record<string, string> = {
  'ed sheeran': 'intimate acoustic pop ballad, warm conversational male vocal, percussive fingerstyle guitar',
  'taylor swift': 'storytelling modern pop anthem, expressive clear female vocal, acoustic-to-synth build',
  adele: 'emotional soul piano ballad, rich powerhouse mezzo-soprano vocal, sweeping strings',
  'celine dion': 'dramatic cinematic power ballad, soaring emotional female vocal, grand piano & orchestra',
  shakira: 'energetic Latin pop female vocal, vibrant rhythmic percussion, acoustic & Andean fusion',
  'bob marley': 'laid-back roots reggae, warm soulful male vocal, offbeat bassline and organ groove',
  'depeche mode': '80s dark synthpop & new wave, moody baritone male vocal, analog arpeggiated synths',
  'linkin park': '2000s alternative nu-metal rock, melodic emotional chorus with driving rap-rock verses',
  'dolly parton': 'classic country storytelling, bright warm female vocal with gentle vibrato, acoustic guitar & fiddle',
  'bruno mars': 'retro uptempo funk-pop & R&B, charismatic bright male tenor, live brass section',
};

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function inspectAndSanitizeMusicInput(
  input: { style?: string; lyrics?: string },
  options: { autoRewriteArtists?: boolean } = {}
): SanitizeResult {
  let sanitizedStyle = input.style ?? '';
  let sanitizedLyrics = input.lyrics ?? '';
  const appliedSilentFixes: SanitizeResult['appliedSilentFixes'] = [];
  const artistSuggestions: SanitizeResult['artistSuggestions'] = [];

  for (const [term, meta] of Object.entries(SILENT_STYLE_DISAMBIGUATIONS)) {
    const pattern =
      term === 'soprano'
        ? `\\bsoprano(?:\\s+vocal)?\\b`
        : `\\b${escapeRegex(term)}\\b`;
    const re = new RegExp(pattern, 'gi');
    if (re.test(sanitizedStyle)) {
      sanitizedStyle = sanitizedStyle.replace(re, meta.to);
      appliedSilentFixes.push({ field: 'style', from: term, to: meta.to, reason: meta.reason });
    }
  }

  for (const [term, meta] of Object.entries(SILENT_LYRIC_PRODUCER_TAG_FIXES)) {
    const re = new RegExp(`\\b${escapeRegex(term)}\\b`, 'gi');
    if (re.test(sanitizedLyrics)) {
      sanitizedLyrics = sanitizedLyrics.replace(re, meta.to);
      appliedSilentFixes.push({ field: 'lyrics', from: term, to: meta.to, reason: meta.reason });
    }
  }

  for (const [artist, sonic] of Object.entries(ARTIST_TO_SONIC_STYLE)) {
    const re = new RegExp(`(?:in the style of\\s+)?\\b${escapeRegex(artist)}\\b`, 'gi');
    if (re.test(sanitizedStyle)) {
      artistSuggestions.push({ artist, suggestedSonicStyle: sonic });
      if (options.autoRewriteArtists) {
        sanitizedStyle = sanitizedStyle.replace(re, sonic);
      }
    }
  }

  return {
    safe: artistSuggestions.length === 0 || Boolean(options.autoRewriteArtists),
    sanitizedStyle,
    sanitizedLyrics,
    appliedSilentFixes,
    artistSuggestions,
  };
}
