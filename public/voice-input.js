// Keep capture on the audio rendering thread. Never route mic input to speakers.
class VoiceInput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(Math.round(sampleRate / 25));
    this.used = 0;
  }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      this.frame[this.used++] = input[i];
      if (this.used === this.frame.length) {
        this.port.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Float32Array(Math.round(sampleRate / 25));
        this.used = 0;
      }
    }
    return true;
  }
}
registerProcessor('voice-input', VoiceInput);
