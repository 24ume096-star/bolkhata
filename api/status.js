// GET /api/status -> which optional services have keys. Never returns the keys themselves.
const real = (v) => !!v && !/^your_|^<|placeholder/i.test(v);
module.exports = (req, res) => res.status(200).json({
  sarvam: real(process.env.SARVAM_API_KEY),
  elevenlabs: real(process.env.ELEVENLABS_API_KEY),
  ai: real(process.env.ANTHROPIC_API_KEY) || real(process.env.GEMINI_API_KEY)
});
