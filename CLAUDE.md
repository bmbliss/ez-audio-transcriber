# EZ Audio Transcriber

## Project Overview

Client-side-only audio transcription web app. No backend — all API calls go directly from the browser. Users provide their own API key, select an audio file, choose a provider, and get a formatted transcript.

## Tech Stack

- Vanilla JS (ES modules), HTML, Tailwind CSS (CDN)
- No build step — serve with any static file server
- Requires a server for ES modules (`npx serve .` or `python3 -m http.server`), won't work from `file://`

## Architecture

```
index.html              — Single page app shell + Tailwind CDN
js/app.js               — Main orchestration: UI events, state, wires adapters together
js/formatter.js         — Normalize transcript results, format for display/download
js/download.js          — Create blob URLs and trigger file downloads
js/providers/openai.js  — OpenAI gpt-4o-transcribe adapter
js/providers/deepgram.js    — Deepgram Nova-3 adapter
js/providers/elevenlabs.js  — ElevenLabs Scribe v2 adapter
js/providers/assemblyai.js  — AssemblyAI adapter (upload → submit → poll)
```

## Provider Adapter Contract

Each adapter in `js/providers/` exports a single async function:

```js
export async function transcribe(apiKey, file, options) → { provider, raw, text, segments, duration }
```

- `options.diarize` (boolean) — enable speaker diarization
- `options.onStatus` (function) — callback for progress/status messages
- `segments` — array of `{ speaker, start, end, text }` (empty if diarization off)
- All timestamps are in seconds

## Key Conventions

- API keys are stored in localStorage per provider (prefix: `ez-transcriber-key-`)
- No secrets in source code — users enter keys at runtime
- All provider responses are normalized to a common format before display
- XSS prevention: all user/API text is escaped via `textContent` before rendering

## Adding a New Provider

1. Create `js/providers/newprovider.js` exporting `transcribe(apiKey, file, options)`
2. Register it in `PROVIDERS` map in `js/app.js`
3. Add an `<option>` to the provider dropdown in `index.html`
