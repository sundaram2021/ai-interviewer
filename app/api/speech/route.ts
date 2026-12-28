import { NextRequest, NextResponse } from 'next/server';
import { readSession } from '@/lib/chatgpt/session';
import { planFailure } from '@/lib/chatgpt/errors';
import { transcribeAudio, synthesizeSpeech } from '@/lib/sarvam-client';

export async function POST(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get('mode');

    if (mode === 'stt') {
      const formData = await req.formData();
      await readSession(String(formData.get('ticket') || ''));
      const file = formData.get('file') as File | null;
      if (
        !(file instanceof File) ||
        !file.type.startsWith('audio/') ||
        file.size === 0 ||
        file.size > 4_000_000
      ) {
        return NextResponse.json(
          { error: 'Provide an audio segment up to 4 MB.' },
          { status: 400 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const transcript = await transcribeAudio(
        buffer,
        file.type || 'audio/webm',
        file.name || 'audio.webm',
        req.signal
      );
      return NextResponse.json({ transcript });
    }

    if (mode === 'tts') {
      const { text, ticket } = await req.json();
      await readSession(ticket);
      if (typeof text !== 'string' || !text.trim() || text.length > 2000) {
        return NextResponse.json(
          { error: 'Missing text content' },
          { status: 400 }
        );
      }

      const audioBase64 = await synthesizeSpeech(text, req.signal);
      return NextResponse.json({ audio: audioBase64 });
    }

    return NextResponse.json(
      { error: "Invalid mode. Use 'stt' or 'tts'." },
      { status: 400 }
    );
  } catch (error: unknown) {
    return planFailure(error);
  }
}
