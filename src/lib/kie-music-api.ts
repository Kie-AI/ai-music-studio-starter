/**
 * Zero-dependency TypeScript client for Kie.ai Music Studio & Virtual Vocalist MV APIs.
 *
 * Uses the unified Kie.ai task endpoints (`POST /api/v1/jobs/createTask` and
 * `GET /api/v1/jobs/recordInfo`) with a single `KIE_API_KEY`.
 *
 * Official API Reference: https://docs.kie.ai/suno-api/generate-music
 */

import { buildLrcAndSections, type AlignedWord, type SongSectionWindow } from './lrc-parser.ts';

const DEFAULT_BASE_URL = process.env.KIE_API_BASE_URL || 'https://api.kie.ai';

export type SunoModelVersion = 'V6' | 'V6_MINI' | 'V6_WILD' | 'V6_1' | 'V6_1_WILD';
export type StemSeparationMode = 'separate_vocal' | 'split_stem' | 'split_stem_advanced';

export interface KieEnvelope<T> {
  code: number;
  msg: string;
  data: T;
}

export interface CreateTaskResponse {
  taskId: string;
}

export interface MusicTrackItem {
  id: string;
  title?: string;
  tags?: string;
  duration?: number;
  stream_audio_url?: string;
  streamAudioUrl?: string;
  audio_url?: string;
  audioUrl?: string;
  image_url?: string;
  imageUrl?: string;
}

export interface TaskRecordData {
  taskId: string;
  model: string;
  state: 'waiting' | 'queuing' | 'generating' | 'success' | 'fail';
  resultJson?: string | null;
  failCode?: string | null;
  failMsg?: string | null;
  response?: {
    data?: MusicTrackItem[];
    sunoData?: MusicTrackItem[];
  };
}

async function kieFetch<T>(
  path: string,
  apiKey: string,
  init?: RequestInit,
  baseUrl = DEFAULT_BASE_URL
): Promise<KieEnvelope<T>> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    throw new Error(`Kie.ai HTTP ${res.status}: ${await res.text()}`);
  }

  const body = (await res.json()) as KieEnvelope<T>;
  if (typeof body.code === 'number' && body.code !== 200) {
    throw new Error(`Kie.ai API error (${body.code}): ${body.msg || 'Request failed'}`);
  }
  return body;
}

/**
 * 1. Generate an original song track (`ai-music-api/generate`).
 *    Docs: https://docs.kie.ai/suno-api/generate-music
 */
export function buildCreateMusicPayload(params: {
  title: string;
  style: string;
  lyrics: string;
  model?: SunoModelVersion;
  instrumental?: boolean;
  negativeTags?: string;
  vocalGender?: 'm' | 'f';
  callBackUrl?: string;
}) {
  return {
    model: 'ai-music-api/generate',
    ...(params.callBackUrl ? { callBackUrl: params.callBackUrl } : {}),
    input: {
      custom_mode: true,
      instrumental: Boolean(params.instrumental),
      model: params.model || 'V6',
      title: params.title.slice(0, 80),
      style: params.style,
      lyrics: params.lyrics,
      ...(params.negativeTags ? { negative_tags: params.negativeTags } : {}),
      ...(params.vocalGender ? { vocal_gender: params.vocalGender } : {}),
    },
  };
}

export async function createMusicTrack(
  apiKey: string,
  params: Parameters<typeof buildCreateMusicPayload>[0]
): Promise<KieEnvelope<CreateTaskResponse>> {
  return kieFetch<CreateTaskResponse>('/api/v1/jobs/createTask', apiKey, {
    method: 'POST',
    body: JSON.stringify(buildCreateMusicPayload(params)),
  });
}

/**
 * 2. Query any unified task status (`GET /api/v1/jobs/recordInfo?taskId=...`).
 *    Docs: https://docs.kie.ai/market/common/get-task-detail
 */
export async function getTaskRecord(
  apiKey: string,
  taskId: string
): Promise<KieEnvelope<TaskRecordData>> {
  return kieFetch<TaskRecordData>(
    `/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`,
    apiKey
  );
}

export function extractMusicTracks(record: TaskRecordData): MusicTrackItem[] {
  const fromResponse = record.response?.data || record.response?.sunoData;
  if (Array.isArray(fromResponse) && fromResponse.length > 0) {
    return fromResponse;
  }
  if (record.resultJson) {
    try {
      const parsed = JSON.parse(record.resultJson);
      if (Array.isArray(parsed?.data)) return parsed.data;
      if (Array.isArray(parsed?.sunoData)) return parsed.sunoData;
    } catch {
      // Ignore malformed intermediate JSON
    }
  }
  return [];
}

/**
 * Polls a music generation task and fires `onStreamPreviewReady` as soon as a
 * progressive `stream_audio_url` appears, before resolving with the final tracks.
 */
export async function pollMusicTrackWithStreamPreview(
  apiKey: string,
  taskId: string,
  options: {
    pollIntervalMs?: number;
    timeoutMs?: number;
    onStreamPreviewReady?: (previewUrl: string, track: MusicTrackItem) => void;
  } = {}
): Promise<MusicTrackItem[]> {
  const pollIntervalMs = options.pollIntervalMs ?? 3000;
  const timeoutMs = options.timeoutMs ?? 180_000;
  const deadline = Date.now() + timeoutMs;
  let notifiedPreview = false;

  while (Date.now() < deadline) {
    const { data } = await getTaskRecord(apiKey, taskId);
    const tracks = extractMusicTracks(data);
    const first = tracks[0];
    const previewUrl = first?.stream_audio_url || first?.streamAudioUrl;

    if (!notifiedPreview && previewUrl && options.onStreamPreviewReady) {
      notifiedPreview = true;
      options.onStreamPreviewReady(previewUrl, first);
    }

    if (data.state === 'success') {
      return tracks;
    }
    if (data.state === 'fail') {
      throw new Error(`Music task ${taskId} failed (${data.failCode || 'ERR'}): ${data.failMsg || 'Unknown error'}`);
    }

    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }

  throw new Error(`Timed out waiting for music task ${taskId} after ${timeoutMs}ms`);
}

/**
 * 3. Retrieve word-level timestamped lyrics (`ai-music-api/timeStamped-lyrics`)
 *    and return ready-to-play `.lrc` text + `[Verse]` / `[Chorus]` section windows.
 *    Includes short backoff retries if word alignment is still finalizing right after song completion.
 *    Docs: https://docs.kie.ai/suno-api/get-timestamped-lyrics
 */
export interface TimestampedLyricsPayload {
  alignedWords: AlignedWord[];
  waveformData?: number[];
  hootCer?: number;
  isStreamed?: boolean;
  lrcText: string;
  sections: SongSectionWindow[];
  primaryChorus: SongSectionWindow | null;
}

export async function getTimestampedLyricsWithLrc(
  apiKey: string,
  taskId: string,
  audioId: string,
  options: { maxAttempts?: number; retryDelayMs?: number } = {}
): Promise<TimestampedLyricsPayload> {
  const maxAttempts = options.maxAttempts ?? 4;
  const retryDelayMs = options.retryDelayMs ?? 1800;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await kieFetch<{
        code: number;
        msg: string;
        data: {
          alignedWords: AlignedWord[];
          waveformData?: number[];
          hootCer?: number;
          isStreamed?: boolean;
          lrcText?: string;
          sections?: SongSectionWindow[];
        };
      }>('/api/v1/jobs/createTask', apiKey, {
        method: 'POST',
        body: JSON.stringify({
          model: 'ai-music-api/timeStamped-lyrics',
          input: { task_id: taskId, audio_id: audioId },
        }),
      });

      const inner = res.data?.data;
      if (!inner || !Array.isArray(inner.alignedWords)) {
        throw new Error(res.data?.msg || 'Lyrics alignment still processing');
      }

      const derived = buildLrcAndSections(inner.alignedWords);
      const sections = Array.isArray(inner.sections) && inner.sections.length > 0 ? inner.sections : derived.sections;
      const primaryChorus =
        sections.find((s) => s.type === 'chorus' || s.type === 'hook') ?? sections[0] ?? null;

      return {
        alignedWords: inner.alignedWords,
        waveformData: inner.waveformData,
        hootCer: inner.hootCer,
        isStreamed: inner.isStreamed,
        lrcText: inner.lrcText || derived.lrcText,
        sections,
        primaryChorus,
      };
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, retryDelayMs));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to fetch timestamped lyrics');
}

/**
 * 4. Inpaint / re-sing a specific timestamp window (`ai-music-api/replace-section`)
 *    while keeping the rest of the vocal melody and arrangement intact.
 *    Docs: https://docs.kie.ai/suno-api/replace-section
 */
export function buildReplaceSectionPayload(params: {
  taskId: string;
  audioId: string;
  title: string;
  tags: string;
  prompt: string;
  infillStartS: number;
  infillEndS: number;
  fullLyrics: string;
  sectionLyrics?: string;
  negativeTags?: string;
  callBackUrl?: string;
}) {
  return {
    model: 'ai-music-api/replace-section',
    ...(params.callBackUrl ? { callBackUrl: params.callBackUrl } : {}),
    input: {
      task_id: params.taskId,
      audio_id: params.audioId,
      title: params.title,
      tags: params.tags,
      prompt: params.prompt,
      infill_start_s: Number(params.infillStartS.toFixed(2)),
      infill_end_s: Number(params.infillEndS.toFixed(2)),
      full_lyrics: params.fullLyrics,
      ...(params.sectionLyrics ? { lyrics: params.sectionLyrics } : {}),
      ...(params.negativeTags ? { negative_tags: params.negativeTags } : {}),
    },
  };
}

export async function replaceTrackSection(
  apiKey: string,
  params: Parameters<typeof buildReplaceSectionPayload>[0]
): Promise<KieEnvelope<CreateTaskResponse>> {
  return kieFetch<CreateTaskResponse>('/api/v1/jobs/createTask', apiKey, {
    method: 'POST',
    body: JSON.stringify(buildReplaceSectionPayload(params)),
  });
}

/**
 * 5. Export uncompressed lossless WAV master (`ai-music-api/convert-to-wav-format`).
 *    Docs: https://docs.kie.ai/suno-api/convert-to-wav
 */
export async function convertTrackToWav(
  apiKey: string,
  taskId: string,
  audioId: string,
  callBackUrl?: string
): Promise<KieEnvelope<CreateTaskResponse>> {
  return kieFetch<CreateTaskResponse>('/api/v1/jobs/createTask', apiKey, {
    method: 'POST',
    body: JSON.stringify({
      model: 'ai-music-api/convert-to-wav-format',
      ...(callBackUrl ? { callBackUrl } : {}),
      input: { task_id: taskId, audio_id: audioId },
    }),
  });
}

/**
 * 6. Separate vocals & instrumental stems (`ai-music-api/separate-vocals`).
 *    Modes: `separate_vocal` (2 stems), `split_stem` (up to 12 stems), `split_stem_advanced`.
 *    Docs: https://docs.kie.ai/suno-api/separate-vocals
 */
export async function separateVocalStems(
  apiKey: string,
  params: {
    taskId: string;
    audioId: string;
    type?: StemSeparationMode;
    callBackUrl?: string;
  }
): Promise<KieEnvelope<CreateTaskResponse>> {
  return kieFetch<CreateTaskResponse>('/api/v1/jobs/createTask', apiKey, {
    method: 'POST',
    body: JSON.stringify({
      model: 'ai-music-api/separate-vocals',
      ...(params.callBackUrl ? { callBackUrl: params.callBackUrl } : {}),
      input: {
        task_id: params.taskId,
        audio_id: params.audioId,
        type: params.type || 'separate_vocal',
      },
    }),
  });
}

/**
 * 7. Generate a virtual vocalist stage portrait or single cover (`nano-banana-3`).
 *    Docs: https://docs.kie.ai/market/google/nano-banana-3
 */
export async function createVocalistPortrait(
  apiKey: string,
  params: {
    prompt: string;
    aspectRatio?: '1:1' | '9:16' | '16:9' | '4:3';
    resolution?: '1K' | '2K' | '4K';
    callBackUrl?: string;
  }
): Promise<KieEnvelope<CreateTaskResponse>> {
  return kieFetch<CreateTaskResponse>('/api/v1/jobs/createTask', apiKey, {
    method: 'POST',
    body: JSON.stringify({
      model: 'nano-banana-3',
      ...(params.callBackUrl ? { callBackUrl: params.callBackUrl } : {}),
      input: {
        prompt: params.prompt,
        image_input: [],
        aspect_ratio: params.aspectRatio || '9:16',
        resolution: params.resolution || '2K',
      },
    }),
  });
}

/**
 * 8. Render an audio-driven lip-sync performance clip (`omnihuman-2-0`).
 *    Docs: https://docs.kie.ai/market/omnihuman-2-0
 */
export function buildVocalistLipSyncPayload(params: {
  vocalistImageUrl: string;
  vocalAudioUrl: string;
  prompt?: string;
  callBackUrl?: string;
}) {
  return {
    model: 'omnihuman-2-0',
    ...(params.callBackUrl ? { callBackUrl: params.callBackUrl } : {}),
    input: {
      image_urls: [params.vocalistImageUrl],
      audio_url: params.vocalAudioUrl,
      ...(params.prompt ? { prompt: params.prompt } : {}),
    },
  };
}

export async function createVocalistLipSyncVideo(
  apiKey: string,
  params: Parameters<typeof buildVocalistLipSyncPayload>[0]
): Promise<KieEnvelope<CreateTaskResponse>> {
  return kieFetch<CreateTaskResponse>('/api/v1/jobs/createTask', apiKey, {
    method: 'POST',
    body: JSON.stringify(buildVocalistLipSyncPayload(params)),
  });
}
