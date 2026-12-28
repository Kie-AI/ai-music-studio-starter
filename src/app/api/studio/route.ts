import { NextResponse } from 'next/server';
import { inspectAndSanitizeMusicInput } from '../../lib/suno-style-sanitizer';
import {
  createMusicTrack,
  getTaskRecord,
  getTimestampedLyricsWithLrc,
} from '../../lib/kie-music-api';

export async function POST(req: Request) {
  const apiKey = process.env.KIE_API_KEY;
  const body = await req.json();

  if (body.action === 'sanitize') {
    const result = inspectAndSanitizeMusicInput(
      { style: body.style, lyrics: body.lyrics },
      { autoRewriteArtists: Boolean(body.autoRewriteArtists) }
    );
    return NextResponse.json({ code: 200, data: result });
  }

  if (!apiKey) {
    return NextResponse.json(
      { code: 401, msg: 'Set KIE_API_KEY in .env to submit live studio tasks.' },
      { status: 401 }
    );
  }

  try {
    if (body.action === 'generate') {
      const sanitized = inspectAndSanitizeMusicInput(
        { style: body.style, lyrics: body.lyrics },
        { autoRewriteArtists: Boolean(body.autoRewriteArtists) }
      );
      const created = await createMusicTrack(apiKey, {
        title: body.title || 'Untitled Studio Demo',
        style: sanitized.sanitizedStyle,
        lyrics: sanitized.sanitizedLyrics,
        model: body.model || 'V6',
      });
      return NextResponse.json({ code: 200, data: { ...created.data, sanitized } });
    }

    if (body.action === 'lyrics') {
      const data = await getTimestampedLyricsWithLrc(apiKey, body.taskId, body.audioId);
      return NextResponse.json({ code: 200, data });
    }

    if (body.action === 'status') {
      const status = await getTaskRecord(apiKey, body.taskId);
      return NextResponse.json(status);
    }

    return NextResponse.json({ code: 400, msg: 'Unsupported studio action' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Studio request failed';
    return NextResponse.json({ code: 500, msg: message }, { status: 500 });
  }
}
