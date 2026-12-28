import { memo, useRef, useCallback, type RefObject } from 'react';
import { StudioMicrophone } from './studio-microphone';

const Mic = memo(StudioMicrophone);
const count = 35;

export function useWaveform() {
  const stage = useRef<HTMLDivElement>(null);
  const levels = useRef(new Float32Array(count));
  // The audio meter updates outside of React so the SVG microphones do not
  // have to re-render on every sample. Show the last ~1.4 seconds of speech.
  const meter = useCallback((volume: number) => {
    const node = stage.current;
    if (!node) return;
    const value = Math.min(1, Math.log1p(volume * 120) / 4.05);
    node.style.setProperty('--level', String(value));
    node.toggleAttribute('data-sound', value > 0.04);
    const canvas = node.querySelector('canvas');
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;
    const history = levels.current;
    history.copyWithin(0, 1);
    history[count - 1] = value;
    if (!volume && !node.querySelector('.channel.on')) history.fill(0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = getComputedStyle(canvas).color;
    ctx.lineCap = 'round';
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 7;
    for (let i = 0; i < count; i++) {
      const h = history[i] * 66;
      const x = i * 14 + 7;
      ctx.globalAlpha = 0.45 + 0.55 * history[i];
      ctx.beginPath();
      ctx.moveTo(x, 75 - h);
      ctx.lineTo(x, 75 + h + 1);
      ctx.stroke();
    }
  }, []);
  return { stage, meter };
}

export const MicrophoneStage = memo(function MicrophoneStage({
  stage,
  candidate,
  speaking,
  recording,
  status,
}: {
  stage: RefObject<HTMLDivElement | null>;
  candidate: string;
  speaking: boolean;
  recording: boolean;
  status: string;
}) {
  return (
    <div ref={stage} className="stage">
      <div className={'channel left ' + (speaking ? 'on' : '')}>
        <Mic />
        <span>
          <i />
          AI Interviewer
        </span>
      </div>
      <div className="signal">
        <canvas width={count * 14} height={150} aria-hidden />
        <p role="status">{status}</p>
      </div>
      <div className={'channel right ' + (recording ? 'on' : '')}>
        <Mic />
        <span>
          <i />
          {candidate === 'Candidate'
            ? 'You'
            : candidate.split(' ')[0] + ' (you)'}
        </span>
      </div>
    </div>
  );
});
