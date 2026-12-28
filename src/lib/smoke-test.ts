import assert from 'node:assert/strict';
import { inspectAndSanitizeMusicInput } from './suno-style-sanitizer.ts';
import { buildLrcAndSections } from './lrc-parser.ts';
import {
  buildCreateMusicPayload,
  buildReplaceSectionPayload,
  buildVocalistLipSyncPayload,
} from './kie-music-api.ts';

// 1. Sonic Style Guard: musical term & producer-tag disambiguation
const sanitized = inspectAndSanitizeMusicInput(
  {
    style: 'upbeat reggae skank, soprano backing harmony, in the style of Depeche Mode',
    lyrics: '[Verse 1]\nBack in ninetythree at ocho de la manana\n[Chorus]\nNeon harbor lights',
  },
  { autoRewriteArtists: false }
);

assert.equal(sanitized.safe, false, 'Named artist without autoRewriteArtists should flag suggestion');
assert.ok(sanitized.sanitizedStyle.includes('ska offbeat upstroke guitar'));
assert.ok(sanitized.sanitizedStyle.includes('operatic high female vocal'));
assert.ok(sanitized.sanitizedLyrics.includes('ninety-three'));
assert.equal(sanitized.artistSuggestions[0]?.artist, 'depeche mode');

const autoRewritten = inspectAndSanitizeMusicInput(
  { style: 'in the style of Depeche Mode', lyrics: 'Neon harbor' },
  { autoRewriteArtists: true }
);
assert.equal(autoRewritten.safe, true);
assert.ok(autoRewritten.sanitizedStyle.includes('80s dark synthpop'));

// 2. Word-aligned timestamps -> standard .lrc + [Chorus] section window
const lrcResult = buildLrcAndSections([
  { word: '[Verse 1]\nMidnight', startS: 4.1, endS: 4.6, success: true },
  { word: 'ferries', startS: 4.65, endS: 5.2, success: true },
  { word: 'leave\nDockside', startS: 5.25, endS: 6.1, success: true },
  { word: 'static', startS: 6.15, endS: 6.8, success: true },
  { word: '[Chorus]\nUnderneath', startS: 18.2, endS: 18.9, success: true },
  { word: 'neon', startS: 18.95, endS: 19.4, success: true },
  { word: 'harbor', startS: 19.45, endS: 20.3, success: true },
]);

assert.ok(lrcResult.lrcText.includes('[00:04.10] Midnight ferries leave'));
assert.ok(lrcResult.lrcText.includes('[00:18.20] Underneath neon harbor'));
assert.equal(lrcResult.sections.length, 2);
assert.equal(lrcResult.primaryChorus?.type, 'chorus');
assert.equal(lrcResult.primaryChorus?.startS, 18.2);
assert.equal(lrcResult.primaryChorus?.endS, 20.3);

// 3. Unified /api/v1/jobs/createTask payload contract checks
const createPayload = buildCreateMusicPayload({
  title: 'Neon Harbor',
  style: 'analog synthpop, female vocal, driving bassline',
  lyrics: '[Verse 1]\nMidnight ferries leave',
});
assert.equal(createPayload.model, 'ai-music-api/generate');
assert.equal(createPayload.input.model, 'V6');
assert.equal(createPayload.input.custom_mode, true);

const replacePayload = buildReplaceSectionPayload({
  taskId: 'task_demo_1',
  audioId: 'audio_demo_1',
  title: 'Neon Harbor',
  tags: 'analog synthpop',
  prompt: 'Re-sing the chorus line with clearer sustain',
  infillStartS: 18.2,
  infillEndS: 24.5,
  fullLyrics: '[Verse 1]\nMidnight ferries leave\n[Chorus]\nUnderneath neon harbor skies',
  sectionLyrics: '[Chorus]\nUnderneath neon harbor skies',
});
assert.equal(replacePayload.model, 'ai-music-api/replace-section');
assert.ok(replacePayload.input.full_lyrics.includes('Underneath neon harbor skies'));

const mvPayload = buildVocalistLipSyncPayload({
  vocalistImageUrl: 'https://example.com/vocalist.png',
  vocalAudioUrl: 'https://example.com/chorus-vocal.wav',
});
assert.equal(mvPayload.model, 'omnihuman-2-0');
assert.deepEqual(mvPayload.input.image_urls, ['https://example.com/vocalist.png']);
assert.equal(mvPayload.input.audio_url, 'https://example.com/chorus-vocal.wav');

console.log('ALL SMOKE TESTS PASSED');
