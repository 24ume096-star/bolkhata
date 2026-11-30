// TEMPORARY diagnostic: GET /api/selftest
// ElevenLabs speaks a short Hindi line, that audio is sent to Sarvam, and both results are reported.
// Spends a few credits per call; remove after the hackathon setup is verified.
module.exports = async (req, res) => {
  const out = { elevenlabs: null, sarvam: null };
  let audio = null;
  try {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${process.env.ELEVENLABS_VOICE_ID || 'O3CZpR3Wz0cXCOocO5Yc'}?output_format=mp3_22050_32`, {
      method: 'POST',
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY || '', 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'रमेश के एक सौ पैंतालीस रुपये लिख दो', model_id: 'eleven_flash_v2_5', language_code: 'hi' })
    });
    if (r.ok) { audio = Buffer.from(await r.arrayBuffer()); out.elevenlabs = { ok: true, bytes: audio.length }; }
    else out.elevenlabs = { ok: false, status: r.status, detail: (await r.text()).slice(0, 300) };
  } catch (e) { out.elevenlabs = { ok: false, error: e.message }; }
  if (audio) {
    try {
      const form = new FormData();
      form.append('file', new Blob([audio], { type: 'audio/mpeg' }), 'test.mp3');
      form.append('model', process.env.SARVAM_MODEL || 'saaras:v3');
      form.append('mode', process.env.SARVAM_MODE || 'translit');
      form.append('language_code', 'hi-IN');
      const r = await fetch('https://api.sarvam.ai/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': process.env.SARVAM_API_KEY || '' }, body: form });
      const j = await r.json().catch(() => ({}));
      out.sarvam = r.ok ? { ok: true, transcript: j.transcript } : { ok: false, status: r.status, detail: j };
    } catch (e) { out.sarvam = { ok: false, error: e.message }; }
  }
  res.status(200).json(out);
};
