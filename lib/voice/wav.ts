// Browser-native resampling applies a low-pass filter before downsampling.
export async function encodeVoice(frames: Float32Array[], sampleRate: number) {
  const length = frames.reduce((total, frame) => total + frame.length, 0);
  const output = new OfflineAudioContext(
    1,
    Math.ceil((length * 16000) / sampleRate),
    16000
  );
  const input = output.createBuffer(1, length, sampleRate);
  let offset = 0;
  for (const frame of frames) {
    input.getChannelData(0).set(frame, offset);
    offset += frame.length;
  }
  const source = output.createBufferSource();
  source.buffer = input;
  source.connect(output.destination);
  source.start();
  const samples = (await output.startRendering()).getChannelData(0);
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  // Lift quiet microphones, but never amplify silence without a bound.
  const gain = Math.min(16, 0.85 / peak);
  const bytes = new ArrayBuffer(44 + 2 * samples.length);
  const data = new DataView(bytes);
  function ascii(start: number, text: string) {
    for (let i = 0; i < text.length; i++)
      data.setUint8(start + i, text.charCodeAt(i));
  }
  ascii(0, 'RIFF');
  data.setUint32(4, bytes.byteLength - 8, true);
  ascii(8, 'WAVEfmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, 16000, true);
  data.setUint32(28, 32000, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  ascii(36, 'data');
  data.setUint32(40, bytes.byteLength - 44, true);
  for (let i = 0; i < samples.length; i++) {
    data.setInt16(
      44 + 2 * i,
      Math.round(Math.max(-1, Math.min(1, samples[i] * gain)) * 32767),
      true
    );
  }
  return new Blob([bytes], { type: 'audio/wav' });
}
