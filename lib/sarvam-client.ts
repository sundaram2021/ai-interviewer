const apiKey = process.env.SARVAM_API_KEY;

async function speech(
  endpoint: string,
  body: FormData | string,
  signal: AbortSignal
) {
  if (!apiKey) throw new Error('Missing SARVAM_API_KEY');
  const response = await fetch('https://api.sarvam.ai/' + endpoint, {
    method: 'POST',
    signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    redirect: 'error',
    cache: 'no-store',
    headers: {
      'api-subscription-key': apiKey,
      ...(typeof body === 'string' && { 'Content-Type': 'application/json' }),
    },
    body,
  });
  if (!response.ok) throw new Error('Speech service unavailable');
  return response;
}

export async function transcribeAudio(file: File, signal: AbortSignal) {
  const formData = new FormData();
  formData.set('file', file, file.name);
  formData.set('model', 'saaras:v4');
  formData.set('mode', 'transcribe');
  formData.set('language_code', 'en-IN');
  const result = await speech('speech-to-text', formData, signal);
  const data = await result.json();
  const text = data.transcript ?? data.text;
  if (typeof text !== 'string') throw new Error('Missing transcript');
  return text.trim();
}

export async function synthesizeSpeech(text: string, signal: AbortSignal) {
  const response = await speech(
    'text-to-speech/stream',
    JSON.stringify({
      text,
      model: 'bulbul:v4-flash',
      speaker: 'simran_en_customer',
      language_code: 'en-IN',
      speech_sample_rate: 24000,
      output_audio_codec: 'linear16',
    }),
    signal
  );
  if (
    !response.body ||
    !/^audio\/pcm\b|^application\/octet-stream\b/i.test(
      response.headers.get('content-type') ?? ''
    )
  ) {
    throw new Error('Missing speech stream');
  }
  return new Response(response.body, {
    headers: {
      'Content-Type': 'audio/pcm;rate=24000',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
