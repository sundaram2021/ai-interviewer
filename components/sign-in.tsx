'use client';

import { useRef } from 'react';
import { usePlan } from '@/lib/chatgpt/provider';

export function SignIn({ className }: { className: string }) {
  const { challenge, busy, signIn, cancel } = usePlan();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        aria-describedby="chatgpt-privacy"
        className={className}
        disabled={busy}
        onClick={() => dialog.current?.showModal()}
      >
        {busy ? 'Connecting…' : 'Continue with ChatGPT'}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="chatgpt-title"
        onCancel={cancel}
        className="m-auto max-h-[90dvh] w-[min(90vw,24rem)] rounded-2xl border border-white/15 bg-[#151515] p-6 text-left text-sm leading-6 text-zinc-300 backdrop:bg-black/75"
      >
        <h2
          id="chatgpt-title"
          className="mb-3 text-lg font-semibold text-white"
        >
          Connect AI Interviewer
        </h2>
        {challenge ? (
          <>
            <p>
              Enter this one-time code only on <strong>auth.openai.com</strong>.
              Never share it with anyone.
            </p>
            <p className="my-4 select-all rounded-lg bg-black/50 p-3 text-center font-mono text-xl tracking-widest text-white">
              {challenge.code}
            </p>
            <a
              href={challenge.url}
              target="_blank"
              rel="noopener noreferrer"
              className={className + ' block text-center'}
            >
              Open OpenAI to approve
            </a>
            <p role="status" className="mt-3 text-center text-xs">
              Waiting for approval… Keep this tab open.
            </p>
          </>
        ) : (
          <>
            <p>
              AI Interviewer uses the third-party OpenCore SDK to connect to
              Codex. OpenAI may show Codex CLI during approval. You are
              authorizing this site to use your Codex allowance.
            </p>
            <p className="my-3">
              This server lists models and sends your prompts to OpenAI. Your
              password stays with OpenAI. Continue only if you trust this site.
              Sign out to clear the session.
            </p>
            <button
              type="button"
              className={className}
              disabled={busy}
              onClick={async () => {
                await signIn();
                dialog.current?.close();
              }}
            >
              {busy ? 'Connecting…' : 'I agree, get a code'}
            </button>
          </>
        )}
        <button
          type="button"
          className="mt-4 w-full text-center text-zinc-300 hover:text-white"
          onClick={() => {
            cancel();
            dialog.current?.close();
          }}
        >
          Cancel
        </button>
      </dialog>
    </>
  );
}
