'use client';

import { LockKeyhole, RefreshCw } from 'lucide-react';
import { usePlan } from '@/lib/chatgpt/provider';

export function PlanControls({ disabled = false }: { disabled?: boolean }) {
  const {
    account,
    registration,
    cancel,
    model,
    choices,
    setModel,
    busy,
    signIn,
    signOut,
    refresh,
    error,
  } = usePlan();
  return (
    <div className="space-y-2 text-xs text-zinc-400">
      {account ? (
        <>
          <div className="flex items-center justify-between gap-4">
            <span className="truncate">{account}</span>
            <button
              type="button"
              disabled={disabled || busy}
              onClick={signOut}
              className="shrink-0 text-zinc-300 hover:text-white disabled:opacity-50"
            >
              Sign out
            </button>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="ChatGPT model"
              disabled={disabled || busy || !choices.length}
              value={model}
              onChange={(event) => setModel(event.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-200 focus:border-zinc-600"
            >
              {!model && (
                <option value="" disabled>
                  {choices.length
                    ? 'Choose another model'
                    : 'No models available'}
                </option>
              )}
              {choices.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.display_name}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Refresh models"
              title="Refresh models"
              onClick={refresh}
              disabled={disabled || busy}
              className="rounded-xl border border-zinc-800 p-3 hover:text-white"
            >
              <RefreshCw size={15} />
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          data-oai-siwc-button=""
          aria-describedby="chatgpt-privacy"
          onClick={signIn}
          disabled={busy}
          className="flex w-full items-center justify-center rounded-xl bg-zinc-100 py-3 text-sm font-medium text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-50"
        >
          {busy ? 'Connecting…' : 'Continue with ChatGPT'}
        </button>
      )}
      {!account && (
        <p
          id="chatgpt-privacy"
          className="flex items-start gap-2 text-left leading-5 text-zinc-300"
        >
          <LockKeyhole
            aria-hidden="true"
            className="mt-0.5 size-3.5 shrink-0 text-zinc-400"
          />
          <span>
            We don’t save your ChatGPT account details, profile or interview.
            Refreshing clears this session.
          </span>
        </p>
      )}
      {busy && !account && (
        <button
          type="button"
          className="w-full text-center underline"
          onClick={cancel}
        >
          Cancel
        </button>
      )}
      {registration && (
        <details className="text-left text-xs">
          <summary className="cursor-pointer">Local sign-in details</summary>
          <p className="mt-1 break-all">
            To reuse this registration on this computer, set{' '}
            <code>CHATGPT_LOCAL_CLIENT_ID={registration}</code> in .env.local.
          </p>
        </details>
      )}
      {error && (
        <p className="text-amber-400" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
