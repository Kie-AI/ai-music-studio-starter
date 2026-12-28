/**
 * End-to-End Virtual Band Release Pipeline ("Neon Harbor")
 *
 * Run without an API key to inspect sanitized inputs and exact JSON payloads:
 *   npm run demo:dry-run
 *
 * Run against live Kie.ai APIs:
 *   KIE_API_KEY=your_key npm run demo
 */

import { inspectAndSanitizeMusicInput } from '../src/lib/suno-style-sanitizer.ts';
import {
  buildCreateMusicPayload,
  buildVocalistLipSyncPayload,
  convertTrackToWav,
  createMusicTrack,
  getTimestampedLyricsWithLrc,
  pollMusicTrackWithStreamPreview,
  separateVocalStems,
} from '../src/lib/kie-music-api.ts';

const TRACK_DRAFT = {
  title: 'Neon Harbor',
  style: '80s analog synthpop, warm mezzo soprano vocal, arpeggiated bass, crisp club hats',
  lyrics: `[Verse 1]
Sodium lamps along pier ninetythree
Rain on the ferry glass, static on the sea

[Chorus]
Meet me where the harbor signal glows
Out past the breakwater, where the night tide goes`,
};

async function main() {
  const isDryRun = process.argv.includes('--dry-run') || !process.env.KIE_API_KEY;
  const check = inspectAndSanitizeMusicInput(
    { style: TRACK_DRAFT.style, lyrics: TRACK_DRAFT.lyrics },
    { autoRewriteArtists: true }
  );

  console.log('1. Sonic Style Guard Output:');
  console.log('   Applied disambiguations:', check.appliedSilentFixes);

  const musicPayload = buildCreateMusicPayload({
    title: TRACK_DRAFT.title,
    style: check.sanitizedStyle,
    lyrics: check.sanitizedLyrics,
    model: 'V6',
  });

  if (isDryRun) {
    console.log('\n2. [Dry-Run] POST /api/v1/jobs/createTask (ai-music-api/generate):');
    console.log(JSON.stringify(musicPayload, null, 2));
    console.log('\n3. [Dry-Run] POST /api/v1/jobs/createTask (omnihuman-2-0):');
    console.log(
      JSON.stringify(
        buildVocalistLipSyncPayload({
          vocalistImageUrl: 'https://example.com/virtual-vocalist-portrait.png',
          vocalAudioUrl: 'https://example.com/neon-harbor-chorus-vocal.wav',
          prompt: 'Indie synthpop vocalist performing on a dimly lit studio stage, subtle head motion',
        }),
        null,
        2
      )
    );
    console.log('\nSet KIE_API_KEY in your environment to run the live studio pipeline.');
    return;
  }

  const apiKey = process.env.KIE_API_KEY!;
  console.log('\n2. Submitting Suno V6 generation job...');
  const created = await createMusicTrack(apiKey, {
    title: TRACK_DRAFT.title,
    style: check.sanitizedStyle,
    lyrics: check.sanitizedLyrics,
    model: 'V6',
  });
  const taskId = created.data.taskId;
  console.log('   Task ID:', taskId);

  const tracks = await pollMusicTrackWithStreamPreview(apiKey, taskId, {
    onStreamPreviewReady: (previewUrl) => {
      console.log('   Progressive stream_audio_url ready for instant playback:', previewUrl);
    },
  });

  const primary = tracks[0];
  if (!primary) {
    throw new Error('No audio tracks returned on completed job.');
  }
  console.log('   Final master audio URL:', primary.audio_url || primary.audioUrl);

  console.log('\n3. Fetching word-aligned timestamps & building .lrc + [Chorus] window...');
  const lyricsData = await getTimestampedLyricsWithLrc(apiKey, taskId, primary.id);
  console.log('   Detected sections:', lyricsData.sections);
  console.log('   Primary Chorus window:', lyricsData.primaryChorus);
  console.log('\n--- Generated .lrc ---\n' + lyricsData.lrcText + '\n----------------------');

  console.log('\n4. Queuing lossless WAV master & 2-stem vocal separation in parallel...');
  const [wavJob, stemJob] = await Promise.all([
    convertTrackToWav(apiKey, taskId, primary.id),
    separateVocalStems(apiKey, { taskId, audioId: primary.id, type: 'separate_vocal' }),
  ]);
  console.log('   WAV conversion taskId:', wavJob.data.taskId);
  console.log('   Vocal separation taskId:', stemJob.data.taskId);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
