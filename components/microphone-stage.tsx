import { memo, type RefObject } from 'react';
import { StudioMicrophone } from './studio-microphone';

const Mic = memo(StudioMicrophone);

const heights = [
  4, 7, 11, 20, 10, 8, 14, 25, 40, 28, 19, 7, 16, 33, 56, 76, 47, 28, 10, 18,
  30, 49, 32, 18, 8, 12, 22, 10, 6, 4,
];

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
        <div className="bars" aria-hidden>
          {heights.map((h, i) => (
            <i key={i} style={{ height: h + '%' }} />
          ))}
        </div>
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
