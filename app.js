/* BolKhata app — voice loop, ledger, confirmations, reminders. */
(function () {
  'use strict';
  const P = window.BolParser;
  const $ = (s) => document.querySelector(s);
  const KEY = 'bolkhata.v1';

  // ---------- Storage ----------
  const DEFAULT = {
    shop: { name: 'Meri Dukaan', upi: '' },
    settings: { lang: 'hi-IN', speak: true, autoListen: true, ai: false },
    customers: [],   // {id, name, phone}
    entries: []      // {id, batch, ts, cid, amount, type: 'debit'|'credit', items, raw}
  };
  let db = load();
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        return { ...DEFAULT, ...d, shop: { ...DEFAULT.shop, ...d.shop }, settings: { ...DEFAULT.settings, ...d.settings } };
      }
    } catch (e) { /* storage unavailable */ }
    return JSON.parse(JSON.stringify(DEFAULT));
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* ignore */ } }
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  // ---------- Ledger helpers ----------
  const rupee = (n) => '₹' + Math.round(Math.abs(n)).toLocaleString('en-IN');
  const num = (n) => Math.round(Math.abs(n)).toLocaleString('en-IN');
  const customer = (id) => db.customers.find(c => c.id === id);
  function balance(cid) {
    return db.entries.reduce((s, e) => e.cid === cid ? s + (e.type === 'debit' ? e.amount : -e.amount) : s, 0);
  }
  const isToday = (ts) => new Date(ts).toDateString() === new Date().toDateString();
  function addCustomer(name, phone) {
    const c = { id: uid(), name: P.titleCase(String(name).trim()), phone: phone || '' };
    db.customers.push(c);
    return c;
  }

  // ---------- Speech output ----------
  let hiVoice = null;
  function pickVoice() {
    const vs = window.speechSynthesis ? speechSynthesis.getVoices() : [];
    hiVoice = vs.find(v => v.lang === 'hi-IN') || vs.find(v => v.lang && v.lang.startsWith('hi')) || vs.find(v => v.lang === 'en-IN') || null;
  }
  if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

  // ElevenLabs voice (via /api/tts) with browser speech as fallback.
  // Phones only allow sound shortly after a tap, and our replies arrive seconds later
  // (speech -> Sarvam -> ElevenLabs). So we unlock ONE audio element on the tap and
  // play every reply through it; browser speech is warmed up the same way.
  let elevenReady = false, currentAudio = null, speakSeq = 0, audioUnlocked = false, lastTts = '';
  const SILENT = 'data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const player = new Audio();
  player.setAttribute('playsinline', '');
  function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    try { player.src = SILENT; const p = player.play(); if (p && p.catch) p.catch(() => { audioUnlocked = false; }); } catch (e) { audioUnlocked = false; }
    try { if (window.speechSynthesis) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch (e) { /* ignore */ }
  }
  ['pointerdown', 'touchstart', 'keydown'].forEach(ev => document.addEventListener(ev, unlockAudio, { capture: true, passive: true }));
  const ttsCache = new Map(); // text -> object URL (questions like "कितने रुपये?" repeat a lot)
  async function detectEleven() {
    try { const r = await fetch('/api/tts'); if (r.ok) elevenReady = !!(await r.json()).configured; } catch (e) { elevenReady = false; }
  }
  function stopSpeech() {
    speakSeq++;
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
    try { player.pause(); } catch (e) { /* ignore */ }
    if (window.speechSynthesis) speechSynthesis.cancel();
  }
  async function elevenAudio(text) {
    if (ttsCache.has(text)) return ttsCache.get(text);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5000);
    try {
      const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal: ctl.signal });
      if (!r.ok) throw new Error('tts ' + r.status);
      const url = URL.createObjectURL(await r.blob());
      if (ttsCache.size > 60) ttsCache.delete(ttsCache.keys().next().value);
      ttsCache.set(text, url);
      return url;
    } finally { clearTimeout(timer); }
  }

  function speak(text, thenListen) {
    const listenAfter = () => { if (thenListen && db.settings.autoListen) setTimeout(startListening, 250); };
    if (text) lastTts = text;
    if (!db.settings.speak || !text) { listenAfter(); return; }
    stopSpeech();
    const my = speakSeq;
    if (elevenReady && (db.settings.voice || 'eleven') === 'eleven') {
      elevenAudio(text).then((url) => {
        if (my !== speakSeq) return; // user started talking / something newer is speaking
        const a = player;
        currentAudio = a;
        a.onended = () => { currentAudio = null; listenAfter(); };
        a.onerror = () => { currentAudio = null; browserSpeak(text, listenAfter); };
        a.src = url;
        a.play().catch(() => { showSoundHint(); browserSpeak(text, listenAfter); });
      }).catch(() => { if (my === speakSeq) browserSpeak(text, listenAfter); });
      return;
    }
    browserSpeak(text, listenAfter);
  }

  function showSoundHint() {
    const st = document.querySelector('#micStatus');
    if (st) st.innerHTML = 'Awaaz block hui — reply par <b>🔊</b> dabaayein';
  }

  function browserSpeak(text, listenAfter) {
    if (!window.speechSynthesis) { listenAfter(); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = hiVoice ? hiVoice.lang : 'hi-IN';
    if (hiVoice) u.voice = hiVoice;
    u.rate = 1.08;
    u.onend = listenAfter;
    u.onerror = listenAfter;
    speechSynthesis.speak(u);
  }

  // ---------- Reply card ----------
  function showReply(lines, opts = {}) {
    const el = $('#reply');
    el.className = 'reply' + (opts.kind ? ' ' + opts.kind : '');
    el.innerHTML = lines.map(l => `<p class="line">${l}</p>`).join('') + `<div class="actions">${opts.actions || ''}<button class="ghost" data-replay aria-label="Dobara suno">🔊</button></div>`;
    const rb = el.querySelector('[data-replay]');
    if (rb) rb.addEventListener('click', () => { unlockAudio(); speak(lastTts); });
    if (opts.onAction) el.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => opts.onAction(b.dataset.act)));
  }
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Conversation state ----------
  let pending = null;   // {kind:'who'|'amount'|'name', candidates?, then?}
  let queue = [];       // txns waiting to be committed
  let batch = null;
  let confirmations = []; // {html, tts}

  function ask(htmlLine, tts, extra = {}) {
    showReply([htmlLine], { kind: 'ask', ...extra });
    speak(tts, true);
  }

  const CANCEL_RE = /\b(cancel|rehne|chhodo|chodo|chhod|nahi|nahin|mat|ruko|stop)\b/;

  function askWho(candidates, then, label) {
    pending = { kind: 'who', candidates, then };
    const names = candidates.map(c => c.name);
    const actions = candidates.map((c, i) => `<button data-act="${i}">${esc(c.name)}</button>`).join('') + `<button class="ghost" data-act="new">Naya khata</button>`;
    ask(`${esc(label || '')} Kaun se? <small>${names.map(esc).join(' / ')}</small>`,
      `कौन से? ${names.join(' या ')}`,
      {
        actions, onAction: (a) => {
          const p = pending; pending = null;
          if (a === 'new') p.then(addCustomer(p.label || candidates[0].name.split(' ')[0] + ' ' + (db.customers.length + 1)));
          else p.then(candidates[Number(a)]);
        }
      });
    pending.label = label;
  }

  /** Resolve a spoken name to a customer, asking if ambiguous. */
  function resolve(name, then, { create = false } = {}) {
    const r = P.matchCustomer(name, db.customers);
    if (r.match) return then(r.match);
    if (r.candidates.length > 1) return askWho(r.candidates, then, name);
    if (create) { const c = addCustomer(name); c._isNew = true; return then(c); }
    showReply([`"${esc(name)}" naam ka koi khata nahi mila.`], { kind: 'err' });
    speak(`${name} नाम का कोई खाता नहीं मिला।`);
  }

  // ---------- Transactions ----------
  function processQueue() {
    while (queue.length) {
      const t = queue[0];
      if (!t.name && !t.cid) {
        pending = { kind: 'name' };
        return ask(`₹${num(t.amount || 0)} — kiske khaate mein?`, `${t.amount ? num(t.amount) + ' रुपये, ' : ''}किसके खाते में?`);
      }
      if (!t.cid) {
        return resolve(t.name, (c) => { t.cid = c.id; t.isNew = !!c._isNew; delete c._isNew; processQueue(); }, { create: true });
      }
      if (t.amount == null || !(t.amount > 0)) {
        pending = { kind: 'amount' };
        const c = customer(t.cid);
        return ask(`${esc(c.name)}: kitne rupay?`, `${c.name}, कितने रुपये?`);
      }
      commit(t);
      queue.shift();
    }
    finishBatch();
  }

  function commit(t) {
    const c = customer(t.cid);
    db.entries.push({ id: uid(), batch, ts: Date.now(), cid: c.id, amount: Number(t.amount), type: t.type, items: t.items || '', raw: t.raw || '' });
    save();
    const bal = balance(c.id);
    const balTxt = bal >= 0 ? `baaki ${rupee(bal)}` : `advance ${rupee(bal)}`;
    const balTts = bal >= 0 ? `बाकी ${num(bal)}` : `एडवांस ${num(bal)}`;
    const newTag = t.isNew ? ' <small>(naya khata)</small>' : '';
    if (t.type === 'debit') {
      confirmations.push({
        html: `<b>${esc(c.name)}</b>: ${rupee(t.amount)} likha · ${t.isNew ? '' : 'total '}${balTxt}${newTag}${t.items ? `<br><small>${esc(t.items)}</small>` : ''}`,
        tts: `${c.name}, ${num(t.amount)} लिखे, ${t.isNew ? 'नया खाता' : 'कुल ' + num(bal)}।`
      });
    } else {
      confirmations.push({
        html: `<b>${esc(c.name)}</b>: ${rupee(t.amount)} jama · ${balTxt}${newTag}`,
        tts: `${c.name}, ${num(t.amount)} जमा, ${balTts}।`
      });
    }
  }

  function finishBatch() {
    pending = null;
    if (!confirmations.length) return;
    showReply(confirmations.map(c => c.html), {
      actions: `<button class="ghost" data-act="undo">↶ Galat hai, hatao</button>`,
      onAction: () => undo()
    });
    speak(confirmations.map(c => c.tts).join(' '));
    confirmations = [];
    render();
  }

  function startBatch(txns, raw) {
    batch = uid();
    confirmations = [];
    queue = txns.map(t => ({ ...t, raw }));
    processQueue();
  }

  // ---------- Other intents ----------
  function undo() {
    if (!db.entries.length) { showReply(['Hatane ke liye kuch nahi hai.']); return speak('हटाने के लिए कुछ नहीं है।'); }
    const last = db.entries[db.entries.length - 1].batch;
    const removed = db.entries.filter(e => e.batch === last);
    db.entries = db.entries.filter(e => e.batch !== last);
    save(); render();
    const desc = removed.map(e => `${customer(e.cid) ? customer(e.cid).name : '?'} ${rupee(e.amount)}`).join(', ');
    showReply([`Hata diya: ${esc(desc)}`]);
    speak(`पिछली एंट्री हटा दी।`);
  }

  function summary() {
    const today = db.entries.filter(e => isToday(e.ts));
    const deb = today.filter(e => e.type === 'debit').reduce((s, e) => s + e.amount, 0);
    const cred = today.filter(e => e.type === 'credit').reduce((s, e) => s + e.amount, 0);
    const top = db.customers.map(c => ({ c, b: balance(c.id) })).filter(x => x.b > 0).sort((a, b) => b.b - a.b).slice(0, 3);
    const lines = [
      `Aaj <b>${today.length}</b> entries`,
      `Udhaar diya: <b class="red">${rupee(deb)}</b> · Jama aaya: <b class="green">${rupee(cred)}</b>`,
      top.length ? `Sabse zyada baaki: ${top.map(x => `${esc(x.c.name)} ${rupee(x.b)}`).join(', ')}` : 'Kisi ka kuch baaki nahi.'
    ];
    showReply(lines);
    speak(`आज ${today.length} एंट्री। उधार ${num(deb)} रुपये, जमा ${num(cred)} रुपये।` + (top.length ? ` सबसे ज़्यादा बाकी: ${top.map(x => `${x.c.name} ${num(x.b)}`).join(', ')}।` : ''));
  }

  function sayBalance(c) {
    const b = balance(c.id);
    const last = db.entries.filter(e => e.cid === c.id).slice(-1)[0];
    showReply([`<b>${esc(c.name)}</b>: ${b >= 0 ? 'baaki' : 'advance'} <b class="${b > 0 ? 'red' : 'green'}">${rupee(b)}</b>`,
      last ? `<small>Aakhri entry: ${last.type === 'debit' ? 'udhaar' : 'jama'} ${rupee(last.amount)}, ${new Date(last.ts).toLocaleDateString('en-IN')}</small>` : ''],
      { actions: b > 0 ? `<button class="wa" data-act="wa">WhatsApp reminder</button>` : '', onAction: () => remind(c) });
    speak(`${c.name} का ${b >= 0 ? 'बाकी' : 'एडवांस'} ${num(b)} रुपये।`);
  }

  function reminderLink(c) {
    const b = balance(c.id);
    let msg = `Namaste ${c.name} ji 🙏\n${db.shop.name} par aapka ${rupee(b)} baaki hai.`;
    if (db.shop.upi) {
      const upi = `upi://pay?pa=${encodeURIComponent(db.shop.upi)}&pn=${encodeURIComponent(db.shop.name)}&am=${Math.round(b)}&cu=INR`;
      msg += `\nUPI: ${db.shop.upi}\n${upi}`;
    }
    msg += `\nSuvidha anusaar chuka dijiye. Dhanyavaad!`;
    const phone = (c.phone || '').replace(/\D/g, '');
    const to = phone ? (phone.length === 10 ? '91' + phone : phone) : '';
    return { url: `https://wa.me/${to}?text=${encodeURIComponent(msg)}`, b };
  }

  function remind(c) {
    const { url, b } = reminderLink(c);
    if (b <= 0) { showReply([`${esc(c.name)} ka kuch baaki nahi.`]); return speak(`${c.name} का कुछ बाकी नहीं है।`); }
    showReply([`<b>${esc(c.name)}</b> ko ${rupee(b)} ka reminder taiyaar.`, c.phone ? '' : '<small>Number save nahi hai — WhatsApp mein contact chunna padega. Bolo: "' + esc(c.name) + ' ka number …"</small>'],
      { actions: `<a class="wa" href="${url}" target="_blank" rel="noopener">WhatsApp kholo</a>` });
    speak(`${c.name} को ${num(b)} रुपये का रिमाइंडर तैयार है।`);
    const w = window.open(url, '_blank', 'noopener'); // may be blocked; button stays as fallback
    void w;
  }

  function setPhone(name, phone) {
    resolve(name, (c) => {
      c.phone = phone; save(); render();
      showReply([`<b>${esc(c.name)}</b> ka number save: ${esc(phone)}`]);
      speak(`${c.name} का नंबर सेव हो गया।`);
    }, { create: true });
  }

  // ---------- Parsing (AI optional, local fallback) ----------
  async function parseText(text) {
    if (db.settings.ai) {
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 6000);
        const r = await fetch('/api/parse', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
          body: JSON.stringify({ text, customers: db.customers.map(c => c.name) })
        });
        clearTimeout(timer);
        if (r.ok) {
          const j = await r.json();
          if (j && j.intent && (j.intent !== 'txns' || Array.isArray(j.txns))) return { ...j, raw: text, via: 'ai' };
        }
      } catch (e) { /* fall back to local */ }
    }
    return { ...P.parse(text), via: 'local' };
  }

  // ---------- Main handler ----------
  async function handle(text) {
    text = String(text || '').trim();
    if (!text) return;
    $('#transcript').textContent = '“' + text + '”';
    $('#transcript').classList.remove('interim');

    if (pending) return handlePending(text);

    const p = await parseText(text);
    switch (p.intent) {
      case 'txns': return startBatch(p.txns, text);
      case 'summary': return summary();
      case 'undo': return undo();
      case 'query': return p.name ? resolve(p.name, sayBalance) : unknown();
      case 'reminder': return p.name ? resolve(p.name, remind) : unknown();
      case 'phone': return p.name ? setPhone(p.name, p.phone) : unknown();
      default: return unknown();
    }
  }

  function unknown() {
    showReply(['Samajh nahi aaya. Aise boliye: <small>"Ramesh ke 145 likh do" · "Sharma ne 500 jama kiye" · "Aaj ka total batao"</small>'], { kind: 'err' });
    speak('समझ नहीं आया, फिर से बोलिए।');
  }

  function handlePending(text) {
    const p = pending;
    const toks = P.normalize(text);
    if (CANCEL_RE.test(toks.join(' '))) {
      pending = null; queue = [];
      if (confirmations.length) return finishBatch();
      showReply(['Theek hai, cancel.']); return speak('ठीक है, कैंसल।');
    }
    if (p.kind === 'who') {
      if (/\b(naya|nayaa|new)\b/.test(toks.join(' '))) {
        pending = null; return p.then(addCustomer(p.label || 'Customer'));
      }
      const c = P.pickCandidate(text, p.candidates);
      if (c) { pending = null; return p.then(c); }
      return askWho(p.candidates, p.then, p.label);
    }
    if (p.kind === 'amount') {
      const n = toks.find(t => /^\d+(\.\d+)?$/.test(t));
      if (n) { pending = null; queue[0].amount = Number(n); return processQueue(); }
      const c = customer(queue[0].cid);
      return ask(`${esc(c.name)}: kitne rupay? <small>(sirf number boliye)</small>`, 'कितने रुपये?');
    }
    if (p.kind === 'name') {
      pending = null;
      const parsed = P.parse(text);
      const name = (parsed.txns && parsed.txns[0] && parsed.txns[0].name) || P.titleCase(toks.filter(t => /^[a-z]+$/.test(t)).slice(0, 2).join(' '));
      if (!name) return ask('Naam boliye', 'नाम बोलिए', {});
      queue[0].name = name;
      return processQueue();
    }
  }

  // ---------- Speech input ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false, finalText = '';
  const micBtn = $('#micBtn'), micStatus = $('#micStatus'), tr = $('#transcript');

  function setListening(on) {
    listening = on;
    micBtn.classList.toggle('listening', on);
    micStatus.innerHTML = on ? (engine() === 'sarvam' ? 'Sun raha hoon… <small>(bolne ke baad mic dobara dabaayein)</small>' : 'Sun raha hoon… <small>(bolna band karte hi likh dega)</small>') : 'Tap karke boliye <kbd>Space</kbd> <span id="engineBadge" class="badge"></span>';
    updateEngineBadge();
  }

  // ---------- Engine choice: Sarvam (server) or browser Web Speech ----------
  // 'auto' = Sarvam if /api/stt says it's configured, else browser.
  let sarvamReady = false;
  async function detectSarvam() {
    try {
      const r = await fetch('/api/stt', { method: 'GET' });
      if (r.ok) { const j = await r.json(); sarvamReady = !!j.configured; }
    } catch (e) { sarvamReady = false; }
    updateEngineBadge();
  }
  function engine() {
    const pref = db.settings.engine || 'auto';
    if (pref === 'browser') return 'browser';
    if (pref === 'sarvam') return 'sarvam';
    return sarvamReady ? 'sarvam' : 'browser';
  }
  function updateEngineBadge() {
    const b = $('#engineBadge');
    if (b) b.textContent = engine() === 'sarvam' ? 'Sarvam' : 'Browser';
  }

  function startListening() {
    if (engine() === 'sarvam') return startSarvam();
    return startBrowser();
  }
  function stopListening() {
    if (engine() === 'sarvam') return stopSarvam();
    if (rec && listening) rec.stop();
  }

  // ---------- Sarvam path: record -> auto-stop on silence -> /api/stt ----------
  let mediaStream = null, recorder = null, chunks = [], audioCtx = null, vadRaf = null, heardSpeech = false;
  async function startSarvam() {
    if (listening) return;
    stopSpeech();
    if (!navigator.mediaDevices || !window.MediaRecorder) { db.settings.engine = 'browser'; return startBrowser(); }
    try {
      if (!mediaStream || !mediaStream.active) {
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      }
    } catch (e) {
      showReply(['Mic ki permission chahiye — browser mein allow karein.'], { kind: 'err' });
      return;
    }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find(m => MediaRecorder.isTypeSupported(m)) || '';
    recorder = new MediaRecorder(mediaStream, mime ? { mimeType: mime } : undefined);
    chunks = []; heardSpeech = false;
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    recorder.onstop = onSarvamStop;
    recorder.start(250);
    tr.textContent = ''; tr.classList.add('interim');
    setListening(true);
    startVad();
  }
  function stopSarvam() { if (recorder && recorder.state === 'recording') recorder.stop(); }

  // Simple energy-based voice activity detection with an adaptive noise floor,
  // so it still works with a noisy counter in the background.
  function startVad() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const src = audioCtx.createMediaStreamSource(mediaStream);
      const an = audioCtx.createAnalyser(); an.fftSize = 1024; src.connect(an);
      const data = new Float32Array(an.fftSize);
      const t0 = performance.now();
      let floor = 0.006, lastVoice = 0;
      const tick = () => {
        if (!recorder || recorder.state !== 'recording') { src.disconnect(); return; }
        an.getFloatTimeDomainData(data);
        let sum = 0; for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        const rms = Math.sqrt(sum / data.length);
        const now = performance.now();
        // Track the background level from the quietest moments only, so speech that
        // starts right after the tap is never mistaken for background noise.
        if (rms < floor) floor = floor * 0.7 + rms * 0.3;
        else floor = Math.min(0.03, floor * 1.002);
        const voice = rms > Math.max(0.012, floor * 2.5);
        if (voice) { heardSpeech = true; lastVoice = now; }
        micBtn.style.setProperty('--lvl', Math.min(1, rms * 12).toFixed(2));
        const silentFor = now - lastVoice;
        if ((heardSpeech && silentFor > 1200) || (!heardSpeech && now - t0 > 7000) || now - t0 > 12000) { stopSarvam(); src.disconnect(); return; }
        vadRaf = requestAnimationFrame(tick);
      };
      vadRaf = requestAnimationFrame(tick);
    } catch (e) {
      heardSpeech = true; // no VAD available: rely on manual tap-to-stop / 12s cap
      setTimeout(stopSarvam, 12000);
    }
  }

  async function onSarvamStop() {
    cancelAnimationFrame(vadRaf);
    micBtn.style.setProperty('--lvl', 0);
    setListening(false);
    const blob = new Blob(chunks, { type: (recorder && recorder.mimeType) || 'audio/webm' });
    // Send anything longer than a blip. If it was only silence, Sarvam returns an empty
    // transcript and we say so; we no longer throw recordings away on the VAD's guess.
    if (blob.size < 3000) { micStatus.textContent = 'Kuch suna nahi — phir se tap karein'; return; }
    micStatus.textContent = 'Samajh raha hoon…';
    try {
      const text = await transcribeSarvam(blob);
      setListening(false);
      if (text && text.trim()) handle(text);
      else { micStatus.textContent = 'Kuch suna nahi — phir se tap karein'; showReply(['Awaaz saaf nahi aayi. Mic ke paas boliye aur phir try karein.'], { kind: 'err' }); }
    } catch (e) {
      setListening(false);
      showReply([`Sarvam se jawab nahi aaya (${esc(e.message)}). Browser mic par switch kar diya — phir se boliye.`], { kind: 'err' });
      sarvamReady = false; updateEngineBadge();
    }
  }

  function blobToBase64(blob) {
    return new Promise((ok, fail) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result).split(',')[1] || '');
      fr.onerror = fail;
      fr.readAsDataURL(blob);
    });
  }

  async function transcribeSarvam(blob) {
    const audio = await blobToBase64(blob);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch('/api/stt', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
        body: JSON.stringify({ audio, mime: blob.type, lang: db.settings.lang })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
      return j.transcript || '';
    } finally { clearTimeout(timer); }
  }

  // ---------- Browser path: Web Speech API ----------
  function startBrowser() {
    if (listening) return;
    if (!SR) {
      showReply(['Is browser mein voice input nahi hai. Android/Desktop par <b>Chrome</b> use karein — tab tak neeche type kar sakte hain.'], { kind: 'err' });
      return;
    }
    stopSpeech();
    rec = new SR();
    rec.lang = db.settings.lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    finalText = '';
    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) finalText += r[0].transcript + ' ';
        else interim += r[0].transcript;
      }
      tr.textContent = (finalText + interim).trim();
      tr.classList.toggle('interim', !!interim);
    };
    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') showReply(['Mic ki permission chahiye — browser mein allow karein.'], { kind: 'err' });
      else if (ev.error === 'no-speech') micStatus.textContent = 'Kuch suna nahi — phir se tap karein';
      else if (ev.error === 'network') showReply(['Voice ke liye internet chahiye. Neeche type kar sakte hain.'], { kind: 'err' });
    };
    rec.onend = () => {
      setListening(false);
      const t = finalText.trim();
      if (t) handle(t);
    };
    try { rec.start(); setListening(true); } catch (e) { setListening(false); }
  }

  micBtn.addEventListener('click', () => listening ? stopListening() : startListening());
  // Desktop: hold Space to talk
  let spaceHeld = false;
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    e.preventDefault(); spaceHeld = true; startListening();
  });
  document.addEventListener('keyup', (e) => {
    if (e.code !== 'Space' || !spaceHeld) return;
    spaceHeld = false; setTimeout(stopListening, 300);
  });

  // ---------- Rendering ----------
  function render() {
    $('#shopName').textContent = db.shop.name;
    const today = db.entries.filter(e => isToday(e.ts));
    $('#statDebit').textContent = rupee(today.filter(e => e.type === 'debit').reduce((s, e) => s + e.amount, 0));
    $('#statCredit').textContent = rupee(today.filter(e => e.type === 'credit').reduce((s, e) => s + e.amount, 0));
    const out = db.customers.reduce((s, c) => s + Math.max(0, balance(c.id)), 0);
    $('#statOutstanding').textContent = rupee(out);

    const feed = today.slice().reverse();
    $('#feed').innerHTML = feed.length ? feed.map(e => {
      const c = customer(e.cid);
      return `<div class="row-item"><div><div class="who">${esc(c ? c.name : '?')}</div>
        <div class="meta">${new Date(e.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}${e.items ? ' · ' + esc(e.items) : ''}</div></div>
        <div class="amt ${e.type === 'debit' ? 'red' : 'green'}">${e.type === 'debit' ? '+' : '−'}${rupee(e.amount)}<small>${e.type === 'debit' ? 'udhaar' : 'jama'}</small></div></div>`;
    }).join('') : '<p class="empty">Aaj abhi koi entry nahi. Mic dabao aur bolo.</p>';

    const list = db.customers.map(c => ({ c, b: balance(c.id) })).sort((a, b) => b.b - a.b);
    $('#khate').innerHTML = list.length ? list.map(({ c, b }) => `<div class="row-item"><div><div class="who">${esc(c.name)}</div>
      <div class="meta">${c.phone ? esc(c.phone) : 'number nahi'}</div></div>
      <div style="display:flex;align-items:center"><div class="amt ${b > 0 ? 'red' : 'green'}">${rupee(b)}<small>${b > 0 ? 'baaki' : (b < 0 ? 'advance' : 'clear')}</small></div>
      ${b > 0 ? `<button class="wa-mini" data-remind="${c.id}">WA</button>` : ''}</div></div>`).join('') : '<p class="empty">Koi khata nahi.</p>';
    $('#khate').querySelectorAll('[data-remind]').forEach(b => b.addEventListener('click', () => remind(customer(b.dataset.remind))));
  }

  // ---------- Wiring ----------
  document.querySelectorAll('.chip').forEach(ch => ch.addEventListener('click', () => handle(ch.dataset.say)));
  $('#typeForm').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#typeInput').value; $('#typeInput').value = ''; handle(v); });
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
    $('#feed').classList.toggle('hidden', t.dataset.tab !== 'feed');
    $('#khate').classList.toggle('hidden', t.dataset.tab !== 'khate');
  }));

  const dlg = $('#settings');
  $('#settingsBtn').addEventListener('click', () => {
    $('#setShop').value = db.shop.name; $('#setUpi').value = db.shop.upi; $('#setLang').value = db.settings.lang;
    $('#setSpeak').checked = db.settings.speak; $('#setAuto').checked = db.settings.autoListen; $('#setAi').checked = db.settings.ai;
    $('#setEngine').value = db.settings.engine || 'auto';
    showKeyStatus();
    $('#setVoice').value = db.settings.voice || 'eleven';
    dlg.showModal();
  });
  dlg.addEventListener('close', () => {
    db.shop.name = $('#setShop').value.trim() || 'Meri Dukaan';
    db.shop.upi = $('#setUpi').value.trim();
    db.settings.lang = $('#setLang').value;
    db.settings.speak = $('#setSpeak').checked; db.settings.autoListen = $('#setAuto').checked; db.settings.ai = $('#setAi').checked;
    db.settings.engine = $('#setEngine').value;
    db.settings.voice = $('#setVoice').value;
    save(); render(); setListening(false);
  });
  $('#resetBtn').addEventListener('click', () => {
    if (!confirm('Saare khate aur entries mita dein?')) return;
    db.customers = []; db.entries = []; save(); render(); dlg.close();
  });
  $('#demoBtn').addEventListener('click', () => { loadDemo(); dlg.close(); });
  $('#csvBtn').addEventListener('click', () => {
    const rows = [['date', 'time', 'customer', 'type', 'amount', 'items', 'spoken']].concat(db.entries.map(e => {
      const d = new Date(e.ts), c = customer(e.cid);
      return [d.toLocaleDateString('en-IN'), d.toLocaleTimeString('en-IN'), c ? c.name : '', e.type === 'debit' ? 'udhaar' : 'jama', e.amount, e.items, e.raw];
    }));
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `bolkhata-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  });

  async function showKeyStatus() {
    const el = $('#keyStatus');
    let s = null;
    try { const r = await fetch('/api/status'); if (r.ok) s = await r.json(); } catch (e) { /* static hosting */ }
    const line = (name, ok, fallback) => `${name}: ${ok ? '<b>connected</b>' : `key not set → ${fallback}`}`;
    el.innerHTML = s
      ? [line('Sarvam (sunna)', s.sarvam, 'browser mic'), line('ElevenLabs (bolna)', s.elevenlabs, 'browser voice'), line('AI parsing', s.ai, 'local parser')].join('<br>')
      : 'Server nahi mila — sab kuch browser par chal raha hai.';
  }

  function loadDemo() {
    db.customers = []; db.entries = [];
    const day = 86400000, now = Date.now();
    const rg = addCustomer('Ramesh Gupta', '9876543210');
    const rd = addCustomer('Ramesh Doodhwala');
    const sh = addCustomer('Sharma');
    const su = addCustomer('Sunita');
    const pa = addCustomer('Pappu');
    const add = (c, amt, type, items, ago) => db.entries.push({ id: uid(), batch: uid(), ts: now - ago, cid: c.id, amount: amt, type, items, raw: '' });
    add(rg, 500, 'debit', 'mahine ka raashan', 5 * day);
    add(sh, 800, 'debit', 'tel, chini', 4 * day);
    add(sh, 300, 'credit', '', 2 * day);
    add(su, 240, 'debit', 'doodh', 1 * day);
    add(pa, 120, 'debit', 'biscuit, namkeen', 3 * day);
    add(rd, 60, 'debit', 'bread', 6 * day);
    db.shop.name = db.shop.name === 'Meri Dukaan' ? 'Gupta General Store' : db.shop.name;
    save(); render();
    showReply(['Demo data load ho gaya. Ab bolo: <small>"Ramesh ke 145 likh do"</small> — do Ramesh hain, app poochega kaun sa.']);
  }

  render();
  setListening(false);
  detectSarvam();
  detectEleven();
  if (!SR && !window.MediaRecorder) micStatus.innerHTML = 'Voice ke liye Chrome kholein · neeche type karein';

  // expose for tests
  window.BolKhata = { handle, get db() { return db; }, loadDemo, get pending() { return pending; } };
})();
