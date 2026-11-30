// Vercel serverless function: speech-to-text via Sarvam (Saaras).
// GET  /api/stt            -> { configured: boolean }  (frontend uses this to pick the engine)
// POST /api/stt { audio: <base64>, mime: 'audio/webm;codecs=opus', lang: 'hi-IN' }
//                          -> { transcript, language }
// The key lives ONLY in the SARVAM_API_KEY env var — never in frontend code.

const SARVAM_URL = 'https://api.sarvam.ai/speech-to-text';
const MAX_BYTES = 3 * 1024 * 1024; // ~3 MB of audio is far more than a 30s clip

module.exports = async (req, res) => {
  const key = process.env.SARVAM_API_KEY;
  if (req.method === 'GET') return res.status(200).json({ configured: !!key });
  if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST only' });
  if (!key) return res.status(501).json({ error: 'SARVAM_API_KEY not set' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const audio = body && body.audio;
  if (!audio || typeof audio !== 'string') return res.status(400).json({ error: 'audio (base64) required' });

  const buf = Buffer.from(audio, 'base64');
  if (!buf.length || buf.length > MAX_BYTES) return res.status(413).json({ error: 'audio empty or too large' });

  const mime = String((body && body.mime) || 'audio/webm').split(';')[0];
  const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') || mime.includes('m4a') ? 'm4a' : mime.includes('wav') ? 'wav' : 'webm';
  const lang = /^[a-z]{2}-IN$|^unknown$/.test(body && body.lang) ? body.lang : 'hi-IN';

  const form = new FormData();
  form.append('file', new Blob([buf], { type: mime }), `speech.${ext}`);
  form.append('model', process.env.SARVAM_MODEL || 'saaras:v3');
  // translit = Hinglish in Latin script ("ramesh ke ek sau paintalis likh do"), which the parser handles best.
  form.append('mode', process.env.SARVAM_MODE || 'translit');
  form.append('language_code', lang);

  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    const r = await fetch(SARVAM_URL, { method: 'POST', headers: { 'api-subscription-key': key }, body: form, signal: ctl.signal });
    clearTimeout(timer);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(502).json({ error: `sarvam ${r.status}`, detail: j && (j.error || j.message || j) });
    return res.status(200).json({ transcript: j.transcript || '', language: j.language_code || null });
  } catch (e) {
    return res.status(504).json({ error: 'sarvam request failed: ' + (e.name === 'AbortError' ? 'timeout' : e.message) });
  }
};
