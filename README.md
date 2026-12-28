# AI Music Studio & Virtual Vocalist MV Starter (TypeScript / Next.js)

Reference TypeScript and Next.js App Router toolkit for building **AI music creation apps, karaoke `.lrc` lyric players, stem mastering workflows, and virtual vocalist lip-sync music videos** on [Kie.ai](https://kie.ai/music-api) using one unified `KIE_API_KEY`.

Built for **indie music tools, virtual band / VTuber channels, lyric video editors, and DAW companion apps**.

- **Music API Playground & Overview**: [kie.ai/music-api](https://kie.ai/music-api)
- **OpenAPI Reference**: [docs.kie.ai/suno-api/generate-music](https://docs.kie.ai/suno-api/generate-music)
- **Live Pricing**: [kie.ai/pricing](https://kie.ai/pricing)

---

## End-to-End Multimodal Studio Pipeline

Every stage in this repository talks to Kie.ai's unified task endpoints (`POST https://api.kie.ai/api/v1/jobs/createTask` and `GET https://api.kie.ai/api/v1/jobs/recordInfo`) with zero third-party SDK dependencies:

| Stage | Capability | `model` Identifier | Source File | Official Docs |
|---|---|---|---|---|
| **1. Input Guard** | Disambiguate musical rhythm/vocal terms (`skank`, `soprano`, `club hats`) & lyric number spellings (`ninetythree`) before submission | Local `<1ms` helper | [`src/lib/suno-style-sanitizer.ts`](./src/lib/suno-style-sanitizer.ts) | — |
| **2. Song Synthesis** | Custom-mode vocal or instrumental generation (`V6`, `V6_MINI`, `V6_WILD`, `V6_1`, `V6_1_WILD`) with progressive `stream_audio_url` playback | `ai-music-api/generate` | [`src/lib/kie-music-api.ts`](./src/lib/kie-music-api.ts) | [Generate Music](https://docs.kie.ai/suno-api/generate-music) |
| **3. Karaoke `.lrc` & Chorus Window** | Fetch word-level aligned timestamps and derive standard `[mm:ss.xx]` `.lrc` lyrics + `[Verse]` / `[Chorus]` section boundaries | `ai-music-api/timeStamped-lyrics` | [`src/lib/lrc-parser.ts`](./src/lib/lrc-parser.ts) | [Get Timestamped Lyrics](https://docs.kie.ai/suno-api/get-timestamped-lyrics) |
| **4. Section Inpainting** | Re-sing a specific timestamp range (`infill_start_s` to `infill_end_s`) while keeping the surrounding melody intact | `ai-music-api/replace-section` | [`src/lib/kie-music-api.ts`](./src/lib/kie-music-api.ts) | [Replace Music Section](https://docs.kie.ai/suno-api/replace-section) |
| **5. Lossless WAV & Stem Split** | Export uncompressed `.wav` masters and isolate 2-stem vocals (`separate_vocal`) or up to 12 instrument stems (`split_stem`) | `ai-music-api/convert-to-wav-format`<br>`ai-music-api/separate-vocals` | [`src/lib/kie-music-api.ts`](./src/lib/kie-music-api.ts) | [Convert to WAV](https://docs.kie.ai/suno-api/convert-to-wav)<br>[Stem Separation](https://docs.kie.ai/suno-api/separate-vocals) |
| **6. Virtual Vocalist MV** | Generate a stage portrait (`nano-banana-3`) and animate audio-driven singing lip sync (`omnihuman-2-0`) from the isolated vocal stem | `nano-banana-3`<br>`omnihuman-2-0` | [`src/lib/kie-music-api.ts`](./src/lib/kie-music-api.ts) | [Nano Banana 3](https://docs.kie.ai/market/google/nano-banana-3)<br>[OmniHuman 2.0](https://docs.kie.ai/market/omnihuman-2-0) |

---

## Quick Start

Requires **Node.js 22+** (uses native TypeScript stripping for zero-build CLI scripts).

```bash
git clone https://github.com/Kie-AI/ai-music-studio-starter.git
cd ai-music-studio-starter

# 1. Run offline unit & payload contract tests (no API key needed)
npm test

# 2. Preview sanitized inputs and exact JSON payloads in dry-run mode
npm run demo:dry-run

# 3. Run the live virtual band studio pipeline ("Neon Harbor")
cp .env.example .env
# Add KIE_API_KEY from https://kie.ai/api-key
KIE_API_KEY=your_kie_api_key npm run demo
```

To launch the local Next.js App Router workbench:

```bash
npm install
npm run dev
```

---

## Code Examples

### 1. Progressive Stream Preview + Final Master (`ai-music-api/generate`)

During generation, `stream_audio_url` becomes playable before the final mastered `audio_url` finishes rendering. Wiring `onStreamPreviewReady` lets web and mobile players start audio playback early and swap to the final file once `state === 'success'`:

```ts
import { inspectAndSanitizeMusicInput } from './src/lib/suno-style-sanitizer.ts';
import { createMusicTrack, pollMusicTrackWithStreamPreview } from './src/lib/kie-music-api.ts';

const apiKey = process.env.KIE_API_KEY!;

const clean = inspectAndSanitizeMusicInput({
  style: '80s analog synthpop, warm soprano vocal, arpeggiated bass, crisp club hats',
  lyrics: '[Verse 1]\nSodium lamps along pier ninetythree\n\n[Chorus]\nMeet me where the harbor signal glows',
});

const { data } = await createMusicTrack(apiKey, {
  title: 'Neon Harbor',
  style: clean.sanitizedStyle,
  lyrics: clean.sanitizedLyrics,
  model: 'V6',
});

const tracks = await pollMusicTrackWithStreamPreview(apiKey, data.taskId, {
  onStreamPreviewReady: (streamUrl) => {
    console.log('Start progressive player:', streamUrl);
  },
});

console.log('Mastered track:', tracks[0].id, tracks[0].audio_url);
```

### 2. Word-Aligned Karaoke `.lrc` & Automatic `[Chorus]` Timestamp Detection

`getTimestampedLyricsWithLrc` calls `ai-music-api/timeStamped-lyrics` (with automatic short backoff retries if word alignment is still finalizing right after song completion), strips structural headers (`[Verse 1]`, `[Chorus]`) glued onto leading word tokens, and outputs both a standard `.lrc` string and section time ranges:

```ts
import { getTimestampedLyricsWithLrc } from './src/lib/kie-music-api.ts';

const lyrics = await getTimestampedLyricsWithLrc(apiKey, taskId, tracks[0].id);

console.log(lyrics.lrcText);
// [00:04.10] Sodium lamps along pier ninety-three
// [00:18.20] Meet me where the harbor signal glows

if (lyrics.primaryChorus) {
  console.log(
    `Chorus hook runs from ${lyrics.primaryChorus.startS}s to ${lyrics.primaryChorus.endS}s`
  );
}
```

### 3. Section Inpainting (`ai-music-api/replace-section`)

Fix pronunciation or rewrite a single bar without regenerating the whole arrangement. Pass both `full_lyrics` (the merged lyrics of the full track) and `infill_start_s` / `infill_end_s`:

```ts
import { replaceTrackSection } from './src/lib/kie-music-api.ts';

const inpaintJob = await replaceTrackSection(apiKey, {
  taskId,
  audioId: tracks[0].id,
  title: 'Neon Harbor',
  tags: '80s analog synthpop, warm operatic high female vocal',
  prompt: 'Sing the chorus opening with brighter sustain',
  infillStartS: 18.2,
  infillEndS: 26.5,
  fullLyrics: '[Verse 1]\nSodium lamps along pier ninety-three\n[Chorus]\nMeet me where the northern beacon glows',
  sectionLyrics: '[Chorus]\nMeet me where the northern beacon glows',
});
```

### 4. Vocal Stem Separation + Virtual Vocalist Lip-Sync Video (`omnihuman-2-0`)

Isolate a clean vocal stem (`separate_vocal`) so drum transients and synth bass do not interfere with mouth-shape tracking, then pair a portrait from `nano-banana-3` with `omnihuman-2-0`:

```ts
import {
  separateVocalStems,
  createVocalistPortrait,
  createVocalistLipSyncVideo,
} from './src/lib/kie-music-api.ts';

// 1. Split clean vocal + instrumental stems (or use 'split_stem' for up to 12 stems)
const stemTask = await separateVocalStems(apiKey, {
  taskId,
  audioId: tracks[0].id,
  type: 'separate_vocal',
});

// 2. Generate a 9:16 virtual vocalist stage portrait
const portraitTask = await createVocalistPortrait(apiKey, {
  prompt: 'Indie synthpop lead vocalist in a moody analog synth studio, 35mm editorial portrait, rim lighting',
  aspectRatio: '9:16',
  resolution: '2K',
});

// 3. Once both tasks reach state === 'success', animate the chorus vocal clip (4-300s WAV/MP3)
const mvTask = await createVocalistLipSyncVideo(apiKey, {
  vocalistImageUrl: resolvedPortraitUrl,
  vocalAudioUrl: trimmedChorusVocalStemUrl,
  prompt: 'Expressive studio vocal performance, natural breathing and subtle microphone movement',
});
```

---

## Production Integration Notes

- **Use Webhooks in Production**: Pass an HTTPS `callBackUrl` on `POST /api/v1/jobs/createTask` rather than tight client polling loops. See [Async Tasks, Polling & Webhooks](https://docs.kie.ai/common-api/async-tasks-and-webhooks) and [Webhook Signature Verification](https://docs.kie.ai/common-api/webhook-verification).
- **Disambiguating Musical Style Tags**: Terms like `skank` (reggae/ska upstroke guitar), `soprano` (vocal range), `club hats` (hi-hat pattern), or un-hyphenated lyric numbers (`ninetythree`) can collide with obscure band names or registered producer tags in upstream filters. [`src/lib/suno-style-sanitizer.ts`](./src/lib/suno-style-sanitizer.ts) rewrites them into clean musical descriptors while keeping sonic intent intact, and optionally maps named artist references into descriptive genre/instrumentation tags (`autoRewriteArtists: true`).
- **Stem Separation Caching**: `ai-music-api/separate-vocals` bills per job without server-side deduplication; persist returned stem URLs in your own database or object storage once `state === 'success'`.

---

## Related Kie.ai Developer Repositories

- [`Kie-AI/ai-sdk-js`](https://github.com/Kie-AI/ai-sdk-js) — Official `@kie-ai/sdk` & Vercel AI SDK provider (`@kie-ai/ai-sdk-provider`)
- [`Kie-AI/mcp-server`](https://github.com/Kie-AI/mcp-server) — Official MCP Server for Claude Code, Cursor, Windsurf, and MCP clients
- [`Kie-AI/agent-skills`](https://github.com/Kie-AI/agent-skills) — Reusable multimodal agent skill definitions for Kie.ai APIs

## License

MIT — see [LICENSE](./LICENSE).
