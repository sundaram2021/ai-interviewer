# AI Voice Interviewer

Practice a spoken technical interview based on a target role and a public GitHub profile. Choose a model from your ChatGPT account, answer one question at a time, and switch models between answers without losing the conversation.

## Run locally

Use Node.js 22 or later and pnpm.

```sh
pnpm install --frozen-lockfile
# Add SARVAM_API_KEY to .env.local for voice. EXA_API_KEY is optional.
pnpm dev
```

Allow microphone access. Use a browser with Web Speech support for live captions. Press **End interview** to clear the current profile and conversation and start fresh.

### ChatGPT sign-in

1. Choose **Continue with ChatGPT**. Read the consent notice before requesting a code. Only connect to a deployment you trust.
2. Open the approval page and enter the one-time code **only on auth.openai.com**. Never share it. Keep the app tab open. Some accounts require enabling device code login in ChatGPT security settings.
3. Choose a model. The app starts with the first visible model returned for your account. The list refreshes on sign-in, when you return after a minute, every five minutes while visible, and on demand. New models appear when the provider exposes them in this catalog.

This follows [ChessGPT](https://github.com/sundaram2021/chess-gpt) and uses the third-party [OpenCore SDK](https://loginwithchatgpt.dev/docs/concepts/security) with the public Codex device flow. OpenAI may show **Codex CLI** when you approve. You authorize this server to list models and make requests using your account’s Codex allowance. This grant has no per-request spending limit. Each model call can consume quota, including retries. The app has no developer API key fallback.

This integration is separate from OpenAI’s [partner website sign-in](https://developers.openai.com/siwc/website). Availability depends on the account, workspace policies and continued compatibility with the SDK. Check provider terms and usage controls before a public rollout.

### Session and deployment

- No OAuth client configuration, callback URL, site address or manual key is required. Use the package scripts for development and builds. A build generates a private `.chatgpt-session-key` for the server functions. Keep it out of source control and public assets. A new build ends previous sessions unless you supply a stable, random `LWC_SECRET` unique to this app.
- Serve over HTTPS with the original host and origin headers preserved. Local development also supports HTTP on localhost and loopback. The app verifies same-origin requests, including on Vercel previews.
- The current tab holds the work and an encrypted session ticket in memory. Requests also require a separate HttpOnly browser cookie. No account database, browser storage or saved history is used. The session lasts at most eight hours. Sign-out disconnects this app. Reloading or closing the tab clears the work. Browsers control the reload warning and may suppress it, especially on mobile.
- Prompts pass through the server. Model requests use `store: false`. Providers apply their own policies. Keep request bodies, codes, authorization headers and cookies out of logs. The SDK limits responses to 30 per minute per session per worker. Configure additional rate limits at the hosting layer for public deployments.

## How it works

- **Profile** — `/api/analyze` verifies the public username through GitHub. If configured, Exa retrieves supporting profile and README text in parallel. The chosen model extracts role-specific evidence.
- **Interview** — `/api/interview` sends the conversation and profile to the same account's selected model. The interviewer can request one Exa lookup for current facts. Earlier turns are summarized by that model at 85% of the configured budget, targeting 45%. Set `CONTEXT_WINDOW_TOKENS` to fit the smallest model you intend to use. See `.env.example` for tuning.
- **Voice** — `/api/speech` sends microphone segments to Sarvam for transcription and the reply to Sarvam for speech. The browser can supply captions and fallback speech. Audio, GitHub and optional Exa requests are separate services. They do not use the user's ChatGPT plan. Sarvam receives segments up to 28 seconds each, up to six per answer.
- **Privacy** — The selected model receives role, candidate profile and transcript. Avoid sharing confidential material. The app gathers interview evidence without making hiring decisions.

## Checks

```sh
pnpm exec tsc --noEmit
pnpm lint
pnpm build
pnpm test
```

The tests alternate requests between two production servers with simulated device approval, GitHub, speech and Responses traffic. They check consent, account model selection, renewal, tab isolation, profile analysis, interview history, compaction and failure handling. Verify live sign-in, usage and actual voice quality with the intended accounts before publishing.
