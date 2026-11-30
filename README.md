# BolKhata — bolo, likh gaya

**Live:** https://bolkhata-peach.vercel.app (open in Chrome on Android or desktop and allow the microphone)

A voice-first udhaar ledger for kirana shops. You tap the mic and say something like
*"Ramesh bhaiya ke 145 rupay likh do, 2 kilo aata aur doodh. Aur Sharma ji ne 500 jama kar diye."*
and both entries are saved. The app reads the new balances back out loud.

## Quick start (one command)
```bash
docker compose up --build
```
Open **http://localhost:3000** in Chrome. No API keys are needed: without them the app uses Chrome's built-in speech recognition and voice, and Settings shows "key not set" for each optional service. To use Sarvam (better Hinglish recognition) and ElevenLabs (natural Hindi voice), copy `.env.example` to `.env`, fill in the keys, and run the same command again.

Without Docker: `npm start` (Node 18+, no dependencies).

## What it does
| You say | What happens |
|---|---|
| `Ramesh ke 145 likh do` | Adds ₹145 udhaar to Ramesh's account and reads back the total |
| `Sharma ji ne 500 jama kar diye` / `Verma se 200 mile` | Records a payment received |
| `Sunita ke do sau pachas likh do` | Hindi number words work (₹250) |
| Two customers in one sentence | Both entries are saved |
| `Ramesh ke 60…` when there are **two Rameshes** | The app asks *"Kaun se? Ramesh Gupta ya Ramesh Doodhwala?"*. Answer by voice or by tapping a name |
| `Pappu ke likh do` (no amount) | The app asks *"kitne rupay?"* and turns the mic back on |
| `Ramesh ka kitna baaki hai` | Reads out the balance |
| `Aaj ka total batao` | Reads out today's udhaar, jama and the top outstanding balances |
| `Ramesh ko WhatsApp reminder bhej do` | Opens WhatsApp with a polite message that includes the amount and a UPI link |
| `Ramesh ka number 98765 43210 hai` | Saves the phone number for reminders |
| `Galat ho gaya, pichla hatao` | Undoes the last batch of entries |

Speech can be Hinglish in Latin script or Hindi in Devanagari. Devanagari is transliterated before parsing.

## Stack
- **Speech-to-text, main engine: Sarvam Saaras v3** (`api/stt.js`). The phone records audio and the app stops recording by itself about 1 second after you stop talking (it measures the background noise first, so it works next to a noisy counter). The audio goes to `/api/stt`, which calls Sarvam with `mode=translit`. That returns Hinglish in Latin script, e.g. "ramesh ke ek sau paintalis likh do", which the parser turns into ₹145.
- **Speech-to-text, fallback:** the browser's Web Speech API, used when Sarvam isn't configured or a call fails. Settings → *Sunne ka engine* lets you force either one.
- **Parsing:** `parser.js`, a rule-based Hinglish parser that runs offline. It handles honorifics, quantity vs. amount ("2 kilo" is not money), credit/debit from postpositions (ke/ko = udhaar, ne/se = jama), and fuzzy, phonetic name matching.
- **Optional AI parsing:** `api/parse.js` is a Vercel function that uses Claude (`ANTHROPIC_API_KEY`) or Gemini (`GEMINI_API_KEY`). Turn it on in Settings → AI parsing. If the call fails, the app falls back to the local parser.
- **Voice replies: ElevenLabs** (`api/tts.js`). The voice is "Guddu", a Hindi assistant voice, using `eleven_flash_v2_5` for the lowest delay. Common replies are cached, so a repeat question like "कितने रुपये?" plays instantly. If ElevenLabs fails or there's no internet, the app uses the browser's own Hindi voice instead.
- **Storage:** `localStorage` on the device. Settings → CSV export downloads the ledger.

## Run locally
```bash
npm start      # http://localhost:3000, full app including the /api routes, zero dependencies
```
The mic only works on `localhost` or HTTPS.

## Deploy (Vercel)
```bash
npm i -g vercel
vercel link
vercel env add SARVAM_API_KEY production       # paste the key when it asks; it is never stored in code
vercel env add ELEVENLABS_API_KEY production   # ElevenLabs → Developers → API Keys (enable Text to Speech)
vercel --prod
```
To run locally with the API routes, put the key in `.env.local` (that file is gitignored), then run `vercel dev`.
To use AI parsing, also add `ANTHROPIC_API_KEY` or `GEMINI_API_KEY`.
If ElevenLabs rejects the Guddu voice, set `ELEVENLABS_VOICE_ID=FuNEroZdMQWScvkSu4Xt` (Amogh, which is already in your workspace).
The mic badge under the button shows **Sarvam** when the key was picked up and **Browser** when it wasn't.

## Demo script (60 sec)
1. Settings → **Demo data**. This loads 5 customers, including two named Ramesh.
2. Say: *"Ramesh bhaiya ke 145 rupay likh do, 2 kilo aata aur doodh. Aur Sharma ji ne 500 jama kar diye."*
3. The app asks which Ramesh. Say *"Gupta wale"*. Both entries are saved and read back.
4. Say *"Pappu ke likh do"*. The app asks "kitne rupay?". Say *"70"*.
5. Say *"Aaj ka total batao"*, then *"Ramesh Gupta ko WhatsApp reminder bhej do"*.

## Tests
```bash
node tests/parser.test.js
```

## Project layout
| File | What it is |
|---|---|
| `parser.js` | Hinglish/Hindi ledger parser: Devanagari transliteration, Hindi numbers 1–99 plus sau/hazaar, honorific stripping, udhaar/jama detection from postpositions, phonetic fuzzy name matching |
| `app.js` | Voice loop: recording with silence detection, follow-up questions (which Ramesh? how much?), ledger, undo, daily summary, WhatsApp/UPI reminders, spoken replies |
| `server.js` | Zero-dependency Node server for static files and `/api/*` (used by Docker) |
| `api/stt.js` | Sarvam Saaras speech-to-text proxy |
| `api/tts.js` | ElevenLabs text-to-speech proxy |
| `api/parse.js` | Optional LLM parsing (Claude or Gemini) |
| `api/status.js` | Reports which optional keys are set (never the keys themselves) |
