<p align="center">
  <img src="app/icon.svg" alt="" width="56" height="56">
</p>

<h1 align="center">AI Interviewer</h1>

<p align="center">
  Practice technical interviews out loud with questions about your GitHub projects.
</p>

<p align="center">
  <strong><a href="https://ai-interviewer-flame-theta.vercel.app">Start an interview</a></strong>
  &nbsp; · &nbsp; <a href="#run-locally">Run locally</a>
  &nbsp; · &nbsp; <a href="#architecture">Architecture</a>
  &nbsp; · &nbsp; <a href="#privacy-and-access">Privacy</a>
</p>

<p align="center">
  <a href="https://ai-interviewer-flame-theta.vercel.app">
    <img src="docs/interview.gif" width="100%" alt="An interviewer asks about payment retries. As Alex answers, the mic and waveform react, captions appear, and the interviewer asks about concurrent requests.">
  </a>
  <br>
  <sub>A sample interview recorded in the app with simulated speech and responses.</sub>
</p>

## Your first interview

1. **Connect ChatGPT.** Copy the one-time code and enter it only on `auth.openai.com`. Keep the app open while you approve.
2. **Pick a role.** Enter a job title and a public GitHub username or URL. Choose a model from your account.
3. **Answer out loud.** Allow microphone access and wait for **Listening**. Once you start talking, a pause of about a second sends your answer.

The full question stays visible as you talk. Scroll up to reread an earlier line of your answer. Scroll back to the bottom to follow new words. Live captions depend on browser support.

Each follow-up builds on what you said. **End interview** releases the mic and clears the interview.

## Run locally

Use Node.js 22 or later, pnpm and a [Sarvam API key](https://docs.sarvam.ai/api/getting-started/quickstart) for voice. Model calls use your ChatGPT plan’s Codex allowance.

```sh
git clone https://github.com/sundaram2021/ai-interviewer.git
cd ai-interviewer
pnpm install --frozen-lockfile
```

Create `.env.local` in the project root and add your server-side key.

```dotenv
SARVAM_API_KEY=your_sarvam_key
```

Run `pnpm dev` and open [localhost:3000](http://localhost:3000). For a production build, run `pnpm build` followed by `pnpm start`. Use HTTPS outside localhost so the browser can access the microphone.

<details>
<summary><strong>Optional server settings</strong></summary>

| Variable | Purpose |
| --- | --- |
| `EXA_API_KEY` | Enrich public GitHub profiles and enable one web search per interview turn. |
| `LWC_SECRET` | Keep sign-ins valid across deployments on the same domain. Use a random secret of at least 32 characters unique to this app. |
| `CONTEXT_WINDOW_TOKENS` | Match the smallest model you plan to use. Defaults to 64,000. |
| `COMPACT_TRIGGER_RATIO` | Summarize earlier turns at this fraction of the budget. Defaults to 0.85. |
| `COMPACT_TARGET_RATIO` | Target this fraction after summarizing. Defaults to 0.45. |
| `COMPACT_MIN_RECENT_MESSAGES` | Keep at least this many recent messages intact. Defaults to 4. |
| `COMPACT_RETRY_GAP` | Space out summary attempts by this many messages. Defaults to 4. |

Each build generates a private `.chatgpt-session-key`. Without a stable secret, a new build ends existing sign-ins. Keep keys out of source control and public assets. Preserve the original host and origin headers and disable response buffering for speech.

</details>

## Architecture

The React studio sends each turn to a stateless Next.js server. The app uses TypeScript throughout and needs no database.

<img src="docs/architecture.svg" width="100%" alt="The React studio calls four stateless Next.js routes for sign-in, GitHub profile analysis, ChatGPT interview turns and Sarvam speech. The browser keeps interview state in memory.">

- **Voice input** — An [AudioWorklet](public/voice-input.js) captures 40 ms frames. The [recorder](lib/voice/pcm.ts) retains 400 ms before speech and uploads 16 kHz mono WAV in up to six 28-second segments per answer. It keeps listening during uploads and joins transcripts in order. The fallback uses MediaRecorder.
- **Conversation** — The [interview route](app/api/interview/route.ts) sends the role, profile and conversation to the selected model. It summarizes older turns as the context fills. The browser keeps the updated conversation for the next turn.
- **Voice output** — Once the model finishes a question, the [player](lib/voice/playback.ts) schedules 24 kHz speech as it arrives. If streaming fails to start, it tries the browser’s voice. The question stays readable either way.

## Privacy and access

- Sign-in uses the third-party [OpenCore SDK](https://loginwithchatgpt.dev/docs/concepts/security) and the Codex device flow. Approval may say **Codex CLI**. You may need to enable device code login in ChatGPT security settings. Only approve a deployment you trust. It can list models and spend your Codex allowance, including on retries.
- This browser keeps an encrypted ticket and a separate HttpOnly cookie for up to **10 hours**. Sign out on shared devices. Reloading or closing the tab clears the interview. The app keeps no interview history.
- Sarvam receives audio for transcription and question text for playback. Your browser may also use a speech service for live captions. Model requests use `store: false`. Each provider applies its own data policies.

## Development

```sh
pnpm exec tsc --noEmit
pnpm lint
pnpm build
pnpm test
pnpm exec playwright-core install chromium
pnpm test:browser
```

The tests use local provider fixtures and synthetic microphone input. They cover session renewal, question generation, long answers, caption scrolling, device loss and automatic recovery. Set `CHROMIUM_PATH` to use an existing Chromium binary.
