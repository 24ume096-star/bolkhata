// Vercel serverless function: POST /api/parse  { text, customers: [names] }
// Uses an LLM to turn messy Hinglish/Hindi speech into ledger JSON.
// Set ONE of: ANTHROPIC_API_KEY or GEMINI_API_KEY in Vercel env vars.
// If neither is set (or the call fails) the frontend falls back to the local parser.

const SYSTEM = `You convert a shopkeeper's spoken Hinglish/Hindi/English into JSON for a credit (udhaar) ledger.
Return ONLY JSON, no prose. Schemas:
{"intent":"txns","txns":[{"name":string|null,"amount":number|null,"type":"debit"|"credit","items":string}]}
{"intent":"summary"}            // "aaj ka total/hisaab batao"
{"intent":"query","name":string} // "Ramesh ka kitna baaki hai"
{"intent":"reminder","name":string} // "Ramesh ko WhatsApp reminder bhej do"
{"intent":"phone","name":string,"phone":"10 digits"}
{"intent":"undo"}               // "galat ho gaya, pichla hatao"
{"intent":"unknown"}
Rules:
- debit = customer took goods on credit / shopkeeper wrote udhaar ("ke 145 likh do", "ko 300 udhaar", "khate mein daalo").
- credit = customer paid ("ne 500 jama kiye", "se 200 mile", "ne de diye").
- Strip honorifics (bhaiya, ji, didi, aunty, uncle, sahab) from names. Write names in Latin script, Title Case.
- If a spoken name clearly refers to one of the EXISTING CUSTOMERS, return that exact existing name. If it could be several, return just the spoken name.
- Quantities like "2 kilo aata" are items, not amounts. Hindi number words ("do sau pachas") -> 250.
- Several people in one sentence -> several txns. Unknown amount -> null.`;

function extractJson(s) {
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('no json');
  return JSON.parse(s.slice(a, b + 1));
}

async function callAnthropic(text, customers) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5',
      max_tokens: 400,
      system: SYSTEM,
      messages: [{ role: 'user', content: `EXISTING CUSTOMERS: ${JSON.stringify(customers)}\nSPEECH: ${text}` }]
    })
  });
  if (!r.ok) throw new Error('anthropic ' + r.status);
  const j = await r.json();
  return extractJson(j.content.map(c => c.text || '').join(''));
}

async function callGemini(text, customers) {
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: `EXISTING CUSTOMERS: ${JSON.stringify(customers)}\nSPEECH: ${text}` }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 }
    })
  });
  if (!r.ok) throw new Error('gemini ' + r.status);
  const j = await r.json();
  return extractJson(j.candidates[0].content.parts.map(p => p.text || '').join(''));
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const text = String((body && body.text) || '').slice(0, 1000);
  const customers = Array.isArray(body && body.customers) ? body.customers.slice(0, 500).map(String) : [];
  if (!text) return res.status(400).json({ error: 'text required' });
  try {
    let out;
    if (process.env.ANTHROPIC_API_KEY) out = await callAnthropic(text, customers);
    else if (process.env.GEMINI_API_KEY) out = await callGemini(text, customers);
    else return res.status(501).json({ error: 'no LLM key configured' });
    if (!out || !out.intent) throw new Error('bad shape');
    if (out.intent === 'txns') {
      out.txns = (out.txns || []).filter(t => t && (t.type === 'debit' || t.type === 'credit'))
        .map(t => ({ name: t.name || null, amount: t.amount == null ? null : Number(t.amount), type: t.type, items: String(t.items || '') }));
    }
    return res.status(200).json(out);
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e) });
  }
};
