// Vercel serverless function: spoken replies via ElevenLabs.
// GET  /api/tts           -> { configured: boolean }
// POST /api/tts { text }  -> audio/mpeg
// Key lives only in ELEVENLABS_API_KEY. Voice defaults to "Guddu" (Hindi assistant voice);
// override with ELEVENLABS_VOICE_ID if your plan can't use library voices via API.

const DEFAULT_VOICE = 'O3CZpR3Wz0cXCOocO5Yc'; // Guddu – Smart & Friendly Assistant (hi)

module.exports = async (req, res) => {
  const key = process.env.ELEVENLABS_API_KEY;
  if (req.method === 'GET') return res.status(200).json({ configured: !!key });
  if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST only' });
  if (!key) return res.status(501).json({ error: 'ELEVENLABS_API_KEY not set' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const text = String((body && body.text) || '').trim().slice(0, 400);
  if (!text) return res.status(400).json({ error: 'text required' });

  const voice = process.env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE;
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_22050_32`;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({
        text,
        model_id: process.env.ELEVENLABS_MODEL || 'eleven_flash_v2_5', // lowest-latency model
        language_code: 'hi',
        voice_settings: { stability: 0.5, similarity_boost: 0.75, speed: 1.08 }
      }),
      signal: ctl.signal
    });
    clearTimeout(timer);
    if (!r.ok) {
      const detail = await r.text().catch(() => '');
      return res.status(502).json({ error: `elevenlabs ${r.status}`, detail: detail.slice(0, 300) });
    }
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    return res.status(200).send(buf);
  } catch (e) {
    return res.status(504).json({ error: 'elevenlabs request failed: ' + (e.name === 'AbortError' ? 'timeout' : e.message) });
  }
};
