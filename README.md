# AI Voice Interviewer

Practice a spoken technical interview based on a target role and a public GitHub profile. Choose a model from your ChatGPT account, answer one question at a time, and switch models between answers without losing the conversation.

## Run locally

Use Node.js 22 or later and pnpm.

```sh
pnpm install --frozen-lockfile
pnpm setup:chatgpt
# Add SARVAM_API_KEY to .env.local for voice. EXA_API_KEY is optional.
pnpm dev -H 127.0.0.1
```

Allow microphone access. Use a browser with Web Speech support for live captions. Press **End interview** to clear the current profile and conversation and start fresh.

### ChatGPT sign-in

1. Run the setup script once per installation. It adds a stable host identifier, the local address and a random server secret to `.env.local`. It preserves existing entries. Keep that file private.
2. Open **http://127.0.0.1:3000**. The local OpenAI callback requires the numeric loopback host. If you change the port, update `CHATGPT_ORIGIN` as well.
3. Choose **Continue with ChatGPT**, allow the sign-in window and approve plan usage with an eligible account. To reuse an issued registration on a single-user machine, set `CHATGPT_LOCAL_CLIENT_ID` from **Local sign-in details** and restart. The app never writes account identifiers to disk.
4. Pick a model. The first visible entry in OpenAI’s account catalog is the default. The order comes from OpenAI and does not guarantee release date order. The list updates on sign-in, on return to the tab after a minute, every five minutes while visible, and on manual refresh. Models appear when OpenAI exposes them to this account through this integration.

Eligible requests consume the user's ChatGPT allowance or available credits. Each model call counts, including retries. There is no developer API key fallback. Check [ChatGPT settings](https://chatgpt.com/#settings) to manage app access and limits.

### Session and deployment

- Work stays in the current tab's memory. A browser-controlled confirmation may appear on reload or close after interaction. Browsers can suppress it, especially on mobile. Refresh, sign-out and tab closure clear work.
- The sign-in window uses authorization code flow with PKCE, state and a verified OpenID Connect ID token. The tab keeps an encrypted session ticket in memory. It also requires a separate HTTP-only browser cookie. Neither alone permits generation. Access renews during active use for up to eight hours. Sign-out attempts remote revocation. Tab closure is best effort.
- The app has no database, account store or saved conversation history. The model receives the required input on each request with `store: false` and `stream: true`. External services apply their own data policies. Keep request bodies, authorization headers, cookies and OAuth callback query strings out of logs.
- **Hosted deployment requires OpenAI approval for both website sign-in and plan usage.** [Request access](https://openai.com/form/sign-in-with-chatgpt-interest/) and register `https://your-domain/auth/callback`. Use a dedicated HTTPS origin, a unique `CHATGPT_SESSION_SECRET` shared by that app's instances, the assigned `CHATGPT_CLIENT_ID`, and the approved `CHATGPT_PLAN_SCOPE`. If your client uses `client_secret_post`, set `CHATGPT_CLIENT_SECRET` on the server. Confirm that the partner grant supports the direct bearer-token catalog and Responses API contract before release. Local dynamic registration is restricted to loopback.
- [OpenAI registration guide](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) · [Account models and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) · [Website sign-in](https://developers.openai.com/siwc/website)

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

The tests start a production server on loopback with simulated OAuth, GitHub, speech and Responses traffic. They check consent, account model selection, renewal, tab isolation, profile analysis, interview history, compaction and failure handling. Verify live sign-in, usage and actual voice quality with the intended accounts before publishing.
