'use client';

import { useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  LoaderCircle,
} from 'lucide-react';
import { usePlan } from '@/lib/chatgpt/provider';
import { OpenAIIcon } from './brand';

function DeviceCode({ code }: { code: string }) {
  const value = useRef<HTMLElement>(null);
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus('copied');
    } catch {
      if (value.current)
        window.getSelection()?.selectAllChildren(value.current);
      setStatus('manual');
    }
  }
  return (
    <>
      <div className="device-code">
        <code ref={value}>{code}</code>
        <button type="button" onClick={copy} aria-label="Copy code">
          {status === 'copied' ? <Check size={16} /> : <Copy size={16} />}
          <span role="status">{status === 'copied' ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      {status === 'manual' && (
        <p role="status">
          Copy the selected code using your keyboard or device menu.
        </p>
      )}
    </>
  );
}

export function SignIn() {
  const { challenge, busy, signIn, cancel } = usePlan();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        aria-describedby="chatgpt-privacy"
        className="primary connect"
        disabled={busy}
        onClick={() => dialog.current?.showModal()}
      >
        <OpenAIIcon size={23} />
        {busy ? 'Connecting…' : 'Continue with ChatGPT'}{' '}
        <ArrowRight size={19} />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="chatgpt-title"
        onCancel={cancel}
        className="modal"
      >
        <OpenAIIcon size={32} />
        <h2 id="chatgpt-title">
          {challenge ? 'Enter your code' : 'Connect to ChatGPT'}
        </h2>
        {challenge ? (
          <>
            <p>
              Enter this one-time code only on <strong>auth.openai.com</strong>.
              Never share it with anyone.
            </p>
            <DeviceCode key={challenge.code} code={challenge.code} />
            <a
              href={challenge.url}
              target="_blank"
              rel="noopener noreferrer"
              className="primary"
            >
              Open OpenAI to approve <ArrowUpRight size={18} />
            </a>
            <p role="status" className="waiting">
              <LoaderCircle className="animate-spin" size={15} /> Waiting for
              approval… Keep this tab open.
            </p>
          </>
        ) : (
          <>
            <p>
              AI Interviewer uses the third-party OpenCore SDK to connect to
              Codex. OpenAI may show <strong>Codex CLI</strong> during approval.
            </p>
            <p>
              This server can list models and send prompts using your ChatGPT
              plan’s Codex allowance. Your password stays with OpenAI. Continue
              only if you trust this site. This browser remembers your login for
              up to 10 hours. Sign out on shared devices.
            </p>
            <button
              type="button"
              className="primary"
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
          className="cancel"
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
