'use client';

import { LogOut, RefreshCw } from 'lucide-react';
import { usePlan } from '@/lib/chatgpt/provider';

export function PlanControls({
  disabled = false,
  accountOnly = false,
}: {
  disabled?: boolean;
  accountOnly?: boolean;
}) {
  const { account, model, choices, setModel, busy, signOut, refresh, error } =
    usePlan();
  if (accountOnly)
    return (
      <div className="account">
        <span>{account}</span>
        <button type="button" disabled={busy} onClick={signOut}>
          <LogOut size={15} />
          Sign out
        </button>
      </div>
    );
  return (
    <div>
      <label htmlFor="chat-model">ChatGPT model</label>
      <div className="flex items-center gap-2">
        <select
          id="chat-model"
          disabled={disabled || busy || !choices.length}
          value={model}
          onChange={(event) => setModel(event.target.value)}
        >
          {!model && (
            <option value="" disabled>
              {busy
                ? 'Loading models…'
                : choices.length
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
          className="square"
          type="button"
          aria-label="Refresh models"
          title="Refresh models"
          onClick={refresh}
          disabled={disabled || busy}
        >
          <RefreshCw size={17} />
        </button>
      </div>
      {error && (
        <p className="warning mt-3" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
