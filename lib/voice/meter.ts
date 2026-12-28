export type Meter = (value: number) => void;

export function monitor(node: AudioNode, report: Meter) {
  const analyser = node.context.createAnalyser();
  analyser.fftSize = 2048;
  node.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    let energy = 0;
    for (const sample of samples) energy += sample * sample;
    report(Math.sqrt(energy / samples.length));
  }, 60);
  return () => {
    window.clearInterval(timer);
    node.disconnect(analyser);
    report(0);
  };
}
