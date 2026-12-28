import { useLayoutEffect, useRef } from 'react';
import { AudioLines, UserRound } from 'lucide-react';

type Props = {
  turn: number;
  question: string;
  answer: string;
  listening: boolean;
};

export function InterviewCaptions({
  turn,
  question,
  answer,
  listening,
}: Props) {
  return (
    <section className="captions" aria-label="Interview captions">
      <div className="prompt">
        <div className="caption-label">
          <AudioLines size={17} aria-hidden />
          {turn ? `Question ${String(turn).padStart(2, '0')}` : 'Interviewer'}
        </div>
        <h1 aria-live="polite" aria-atomic="true">
          {question}
        </h1>
      </div>
      <div className="reply">
        <div className="caption-label">
          <UserRound size={16} aria-hidden />
          Your answer
          {answer && listening && <span className="caption-live">Live</span>}
        </div>
        <Transcript key={turn} text={answer} live={listening} />
      </div>
    </section>
  );
}

function Transcript({ text, live }: { text: string; live: boolean }) {
  const viewport = useRef<HTMLDivElement>(null);

  // Keep the last line in view unless the candidate scrolls up to reread.
  // ResizeObserver handles font loading, reflow and phone rotation.
  useLayoutEffect(() => {
    const pane = viewport.current!;
    let bottom = 0;
    function onScroll() {
      pane.toggleAttribute('data-older', pane.scrollTop > 2);
      pane.toggleAttribute('data-newer', bottom - pane.scrollTop > 2);
    }
    const resize = new ResizeObserver(() => {
      // Compare against the old bottom. The new layout can arrive
      // before the last scroll event from the previous viewport.
      const following = bottom - pane.scrollTop <= 2;
      bottom = pane.scrollHeight - pane.clientHeight;
      if (following) pane.scrollTop = bottom;
      onScroll();
    });
    resize.observe(pane);
    resize.observe(pane.firstElementChild!);
    pane.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      resize.disconnect();
      pane.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <div
      className="transcript"
      ref={viewport}
      tabIndex={text ? 0 : undefined}
      role="region"
      aria-label="Your answer transcript"
      dir="auto"
    >
      <p className={text && live ? 'interim' : undefined}>
        {text || (
          <span className="caption-hint">
            {live
              ? 'Speak when you’re ready.'
              : 'Your transcript will appear here.'}
          </span>
        )}
      </p>
    </div>
  );
}
