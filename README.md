# AI Voice Interviewer

Practice a technical interview out loud. Sign in with ChatGPT, enter your target role and public GitHub profile, then answer one question at a time. ChatGPT handles profile analysis, questions, follow-ups and conversation summaries. Sarvam handles speech.

The studio shows the full question above your live answer. The microphones are drawn in React with inline SVG. Their lights and the waveform respond to audio levels.

## Run locally

Use Node.js 22 or later and pnpm.

```sh
pnpm install --frozen-lockfile
# Add SARVAM_API_KEY to .env.local for voice. EXA_API_KEY is optional.
pnpm dev
```

Open [localhost:3000](http://localhost:3000). Use HTTPS outside localhost. The server needs `SARVAM_API_KEY` for speech and can use `EXA_API_KEY` for optional search. Keep both server-side. ChatGPT sign-in requires no developer API key.

### ChatGPT sign-in

1. Choose **Continue with ChatGPT**. Read the consent notice before requesting a code. Only connect to a deployment you trust.
2. Select **Copy**, open the approval page and paste the one-time code **only on auth.openai.com**. Never share it. Keep the app tab open. Some accounts require enabling device code login in ChatGPT security settings.
3. Enter the role and GitHub username or URL. Choose a model and press **Start interview**. The app starts with the first visible model returned for your account. The list refreshes on sign-in, when you return after a minute, every five minutes while visible, and on demand. New models appear when the provider exposes them in this catalog.

This follows [ChessGPT](https://github.com/sundaram2021/chess-gpt) and uses the third-party [OpenCore SDK](https://loginwithchatgpt.dev/docs/concepts/security) with the public Codex device flow. OpenAI may show **Codex CLI** when you approve. You authorize this server to list models and make requests using your account’s Codex allowance. This grant has no per-request spending limit. Each model call can consume quota, including retries. The app has no developer API key fallback.

This integration is separate from OpenAI’s [partner website sign-in](https://developers.openai.com/siwc/website). Availability depends on the account, workspace policies and continued compatibility with the SDK. Check provider terms and usage controls before a public rollout.

### During an interview

- Allow mic access. The interviewer speaks first. **Skip audio** opens your mic immediately. The full question stays on screen.
- After you speak, a 1.4-second pause sends your answer. **Finish answer** sends it immediately. Open **Interview settings** for a shorter 0.8-second pause, a longer 4-second pause, manual control or a different model. Settings leave the interview running.
- Live answer captions use browser speech recognition when available. Your browser may send audio to its speech service. The interview can run without live captions.
- **Retry transcription** reuses failed segments in this tab. **Record again** discards them. **Retry this turn** resends an already transcribed answer without recording it again.
- **End interview** releases the mic and clears your profile and conversation. You can set up another interview with the same account. **Sign out** clears the session.

### Session and deployment

- No OAuth client configuration, callback URL, site address or manual key is required. Use the package scripts for development and builds. A build generates a private `.chatgpt-session-key` for the server functions. Keep it out of source control and public assets. A new build ends previous sessions unless you supply a stable, random `LWC_SECRET` unique to this app.
- Serve over HTTPS with the original host and origin headers preserved. Local development also supports HTTP on localhost and loopback. The app verifies same-origin requests, including on Vercel previews.
- The current tab holds the work and an encrypted session ticket in memory. Requests also require a separate HttpOnly browser cookie. No account database, browser storage or saved history is used. The session lasts at most eight hours. Sign-out disconnects this app. Reloading or closing the tab clears the work. Browsers control the reload warning and may suppress it, especially on mobile.
- Prompts pass through the server. Model requests use `store: false`. Providers apply their own policies. Keep request bodies, codes, authorization headers and cookies out of logs. The SDK limits responses to 30 per minute per session per worker. Configure additional rate limits at the hosting layer for public deployments.

## How it works

- **Profile** — `/api/analyze` verifies the public username through GitHub. If configured, Exa retrieves supporting profile and README text in parallel. The chosen model extracts role-specific evidence.
- **Interview** — `/api/interview` sends the conversation and profile to the same account's selected model. The interviewer can request one Exa lookup for current facts. Earlier turns are summarized by that model at 85% of the configured budget, targeting 45%. Set `CONTEXT_WINDOW_TOKENS` to fit the smallest model you intend to use. For voice turns, the server requests low reasoning effort only when the selected model lists support for it.
- **Microphone** — The browser records up to six 28-second segments per answer (2 minutes 48 seconds). Each segment uploads through `/api/speech` to Saaras v4 while capture continues on the same mic track. The app joins results in recording order. Failed uploads stay in tab memory until retry, replacement or exit.
- **Playback** — After a complete model reply, the server forwards Bulbul v4 Flash audio as a stream of 24 kHz, 16-bit PCM. Web Audio schedules chunks on arrival. If playback cannot start, the browser tries its own voice. The question remains readable if audio fails. Host proxies must allow streaming without buffering. GitHub, Sarvam and Exa are separate from the ChatGPT allowance.
- **Privacy** — The selected model receives role, candidate profile and transcript. Avoid sharing confidential material. The app gathers interview evidence without making hiring decisions.

### Optional context settings

| Server variable | Default | Purpose |
| --- | --- | --- |
| `CONTEXT_WINDOW_TOKENS` | 64000 | Conversation budget |
| `COMPACT_TRIGGER_RATIO` | 0.85 | Start summarizing older turns |
| `COMPACT_TARGET_RATIO` | 0.45 | Target fraction of the budget after summarization |
| `COMPACT_MIN_RECENT_MESSAGES` | 4 | Minimum recent messages to keep |
| `COMPACT_RETRY_GAP` | 4 | Messages between summary attempts |

## Checks

```sh
pnpm exec tsc --noEmit
pnpm lint
pnpm build
pnpm test
# Use an installed Chromium binary or run pnpm exec playwright-core install chromium
CHROMIUM_PATH=/path/to/chromium pnpm test:browser
```

The tests alternate requests between two production servers with simulated device approval, GitHub, speech and Responses traffic. They check consent, account model selection, renewal, tab isolation, profile analysis, interview history, compaction and failure handling. The browser suite uses Chromium with synthetic microphone input and a delayed two-packet audio stream. It exercises sign-in, code copying, playback, silence detection, device loss, retries and a full segment rollover. Its timing diagnostic measures the end of synthetic input to the first queued audio buffer with local providers. Measure real model latency, playback quality and usage with your intended accounts before publishing.
