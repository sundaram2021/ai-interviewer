'use client';

import { useRef } from 'react';
import { StudioMicrophone } from './studio-microphone';
import {
  ArrowUpRight,
  AudioLines,
  GitFork,
  LockKeyhole,
  MessageCircleMore,
  X,
} from 'lucide-react';
import { usePlan } from '@/lib/chatgpt/provider';
import { Brand, GitHubIcon } from './brand';
import { SignIn } from './sign-in';

function HowItWorks() {
  const modal = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button onClick={() => modal.current?.showModal()}>How it works</button>
      <dialog ref={modal} aria-labelledby="how-title" className="modal">
        <button
          className="close"
          aria-label="Close"
          onClick={() => modal.current?.close()}
        >
          <X size={20} />
        </button>
        <h2 id="how-title">How it works</h2>
        <ol className="steps">
          <li>
            <strong>Sign in with ChatGPT</strong>Approve the one-time code on
            OpenAI’s site. Choose a model from your account.
          </li>
          <li>
            <strong>Choose a role</strong>Enter a job title and your public
            GitHub profile. Your projects shape the questions.
          </li>
          <li>
            <strong>Talk through your answers</strong>Allow microphone access.
            Speak naturally. Your answer is sent automatically when you stop
            talking. Sarvam handles speech.
          </li>
        </ol>
        <p>
          Model calls use your Codex allowance. Your sign-in lasts up to 10
          hours on this browser. Closing the tab clears the interview.
        </p>
      </dialog>
    </>
  );
}

const features = [
  {
    icon: GitFork,
    title: 'Your GitHub projects',
    text: 'Questions based on the code you’ve built.',
  },
  {
    icon: AudioLines,
    title: 'Voice conversations',
    text: 'Answer out loud with live captions.',
  },
  {
    icon: MessageCircleMore,
    title: 'Relevant follow-ups',
    text: 'Each answer shapes the next question.',
  },
];

function StudioArt() {
  return (
    <div className="studio-art" aria-hidden>
      <svg className="wave" viewBox="0 0 800 240" preserveAspectRatio="none">
        {Array.from({ length: 161 }, (_, i) => {
          const envelope = (center: number, width: number) =>
            Math.exp(-(((i - center) / width) ** 2));
          const level =
            12 * envelope(13, 5) +
            36 * envelope(26, 6) +
            90 * envelope(42, 8) +
            46 * envelope(56, 5) +
            19 * envelope(68, 5) +
            45 * envelope(116, 5) +
            95 * envelope(130, 7) +
            35 * envelope(143, 4) +
            14 * envelope(153, 4);
          const h = Math.round(
            1 +
              level *
                (0.22 + 0.8 * Math.abs(Math.sin(37 * i) * Math.cos(4 * i)))
          );
          return <path key={i} d={`M${5 * i} ${120 - h}v${2 * h}`} />;
        })}
      </svg>
      <StudioMicrophone />
    </div>
  );
}

export function Home() {
  const { error } = usePlan();
  return (
    <div className="home">
      <header className="site-header frame">
        <Brand />
        <nav aria-label="About">
          <HowItWorks />
          <a
            href="https://github.com/sundaram2021/ai-interviewer"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub repository"
          >
            <GitHubIcon size={18} />
            <span>GitHub</span>
            <ArrowUpRight size={15} />
          </a>
        </nav>
      </header>
      <main className="hero frame">
        <div className="hero-copy">
          <h1>
            Practice your <em>next interview.</em>
          </h1>
          <p>
            Talk through real technical questions tailored to your target role
            and GitHub projects.
          </p>
          <SignIn />
          <small id="chatgpt-privacy">
            <LockKeyhole size={14} /> Stay signed in for 10 hours. No saved
            interviews.
          </small>
          {error && (
            <p className="warning" role="alert">
              {error}
            </p>
          )}
        </div>
        <StudioArt />
      </main>
      <ul className="features frame">
        {features.map(({ icon: Icon, title, text }) => (
          <li key={title}>
            <Icon size={25} strokeWidth={1.7} aria-hidden />
            <div>
              <h2>{title}</h2>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
