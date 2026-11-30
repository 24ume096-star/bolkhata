/* BolKhata — Hinglish / Hindi voice-ledger parser.
 * Works on Latin Hinglish ("Ramesh bhaiya ke 145 likh do") and Devanagari
 * ("रमेश भैया के 145 लिख दो") by transliterating everything to Latin first.
 * Pure JS, no dependencies. Usable in the browser (window.BolParser) and Node.
 */
(function (root) {
  'use strict';

  // ---------- Devanagari -> Latin ----------
  const VOWELS = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri', 'ऑ': 'o' };
  const MATRAS = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri', 'ॉ': 'o', 'ॅ': 'e' };
  const CONS = {
    'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
    'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
    'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
    'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f', 'य़': 'y'
  };
  const NUKTA_MAP = { 'क': 'q', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f' };
  const DEV_DIGITS = '०१२३४५६७८९';

  function transliterate(text) {
    if (!/[ऀ-ॿ]/.test(text)) return text;
    let out = '';
    const chars = Array.from(text.normalize('NFC'));
    for (let i = 0; i < chars.length; i++) {
      let ch = chars[i];
      if (DEV_DIGITS.includes(ch)) { out += DEV_DIGITS.indexOf(ch); continue; }
      if (CONS[ch]) {
        let c = CONS[ch];
        if (chars[i + 1] === '़') { c = NUKTA_MAP[ch] || c; i++; }
        out += c;
        const nx = chars[i + 1];
        if (nx && MATRAS[nx]) { out += MATRAS[nx]; i++; }
        else if (nx === '्') { i++; }
        else {
          // inherent schwa: drop at word end, keep otherwise
          const isWordEnd = !nx || !/[ऀ-ॿ]/.test(nx) || nx === '।';
          if (!isWordEnd) out += (nx === 'ं' || nx === 'ँ' || nx === 'ः') ? 'a' : 'a';
        }
        continue;
      }
      if (VOWELS[ch]) { out += VOWELS[ch]; continue; }
      if (MATRAS[ch]) { out += MATRAS[ch]; continue; }
      if (ch === 'ं' || ch === 'ँ') { out += 'n'; continue; }
      if (ch === 'ः') { out += 'h'; continue; }
      if (ch === '्' || ch === '़') continue;
      if (ch === '।' || ch === '॥') { out += ' , '; continue; }
      out += ch;
    }
    return out;
  }

  // ---------- Vocabulary ----------
  const CURRENCY = new Set(['rs', 'r', 'rupay', 'rupaye', 'rupaiye', 'rupee', 'rupees', 'rupaya', 'rupya', 'rupiya', 'rupye', 'rupe', 'rupiye', 'inr', 'rupay.', 'bucks']);
  const UNITS = new Set(['kilo', 'kg', 'kgs', 'kilogram', 'gram', 'grams', 'gm', 'gms', 'g', 'litre', 'liter', 'litres', 'ltr', 'l', 'packet', 'packets', 'pkt', 'paket', 'dozen', 'darjan', 'piece', 'pieces', 'pc', 'pcs', 'bottle', 'bottles', 'botal', 'tray', 'bori', 'katta', 'box', 'dabba', 'pav', 'paav', 'ml', 'x', 'kilu', 'kile', 'peti', 'thaili', 'loaf', 'ande', 'egg', 'eggs']);
  const MARKERS = new Set(['ke', 'ka', 'ki', 'kaa', 'kay', 'ne', 'ko', 'se', "k", 'kee', 'nay']);
  const HONORIFICS = new Set(['bhaiya', 'bhaiyya', 'bhaia', 'bhaiyaa', 'bhaiyaji', 'bhai', 'ji', 'jee', 'didi', 'di', 'aunty', 'auntie', 'anti', 'uncle', 'ankal', 'sahab', 'saab', 'sahib', 'sir', 'madam', 'mam', 'bhabhi', 'bhabi', 'mausi', 'chacha', 'chachi', 'dada', 'dadi', 'beta', 'mr', 'mrs', 'shri', 'sri', 'shrimati', 'babu', 'seth', 'sethji', 'amma', 'anna', 'akka', 'tai', 'kaka', 'kaki', 'bhaiyon', 'mataji', 'pitaji']);
  const FILLERS = new Set(['haan', 'han', 'ha', 'accha', 'acha', 'achha', 'ok', 'okay', 'to', 'toh', 'please', 'plz', 'zara', 'jara', 'suno', 'sunna', 'arre', 'are', 'abhi', 'ab', 'bhi', 'yeh', 'ye', 'vo', 'wo', 'woh', 'the', 'a', 'an', 'for', 'of', 'in', 'mere', 'mera', 'meri', 'apne', 'apna', 'is', 'add', 'write', 'put', 'hello', 'hi', 'naya', 'naye', 'nayi', 'grahak', 'customer', 'khata', 'khaata', 'khate', 'account']);
  const CREDIT_WORDS = new Set(['jama', 'jamaa', 'diye', 'diya', 'die', 'dia', 'dedie', 'dediye', 'mile', 'mila', 'mil', 'received', 'receive', 'paid', 'pay', 'payment', 'chuka', 'chukaya', 'chukae', 'chukaye', 'wapas', 'vapas', 'lautaye', 'lautaya', 'bheje', 'bheja', 'bhej', 'aaye', 'aaya', 'aye', 'aya', 'deposit', 'clear', 'gave', 'given', 'collect', 'collected']);
  const DEBIT_WORDS = new Set(['likh', 'likho', 'likhdo', 'likhna', 'likhiye', 'likhe', 'udhaar', 'udhar', 'udhari', 'khate', 'khata', 'khaate', 'baki', 'baaki', 'credit', 'note', 'chadha', 'chadhao', 'chadhado', 'jod', 'jodo', 'joddo', 'debit']);
  const VERB_JUNK = new Set(['do', 'dena', 'de', 'dijiye', 'diyo', 'kar', 'karo', 'kardo', 'karna', 'kiya', 'kiye', 'kie', 'diye', 'diya', 'die', 'gaye', 'gaya', 'gae', 'hai', 'hain', 'he', 'tha', 'the', 'thi', 'hua', 'hue', 'lo', 'le', 'liya', 'liye', 'lie', 'mein', 'me', 'main', 'par', 'pe', 'wala', 'wale', 'wali', 'aur', 'and', 'or', 'bhi', 'sab', 'total', 'kul', 'ka', 'ke', 'ki', 'ko', 'ne', 'se']);
  const SPLITTERS = new Set([',', 'aur', 'and', 'or', 'phir', 'fir', 'then', 'also', 'plus', 'tatha', 'evam']);

  // Hindi 1–99 (common romanisations) + a few English words. Keys are
  // normalised with numKey() so spelling variants (paintaalis/paintalis) match.
  const HINDI_NUMS = [
    [1, 'ek'], [2, 'do'], [3, 'teen tin'], [4, 'char chaar'], [5, 'panch paanch'], [6, 'chhe chhah che chah'], [7, 'saat'], [8, 'aath'], [9, 'nau'], [10, 'das'],
    [11, 'gyarah gyara igyarah'], [12, 'barah bara'], [13, 'terah tera'], [14, 'chaudah chauda'], [15, 'pandrah pandra'], [16, 'solah sola'], [17, 'satrah satra'], [18, 'atharah athara attharah'], [19, 'unnis unis'], [20, 'bees bis'],
    [21, 'ikkis ekkis'], [22, 'baais bais'], [23, 'teis teyis'], [24, 'chaubis chobis'], [25, 'pachchis pachis'], [26, 'chhabbis chabbis'], [27, 'sattais satais'], [28, 'atthais athais'], [29, 'untis unatis'], [30, 'tees tis'],
    [31, 'ikattis iktis ikatis'], [32, 'battis'], [33, 'taintis tentis'], [34, 'chautis chontis'], [35, 'paintis pentis'], [36, 'chhattis chattis'], [37, 'saintis sentis'], [38, 'adtis artis arthtis'], [39, 'untalis unchalis'], [40, 'chalis chaalis'],
    [41, 'iktalis ektalis'], [42, 'bayalis biyalis'], [43, 'taitalis tetalis'], [44, 'chavalis chauvalis chawalis'], [45, 'paintalis pentalis'], [46, 'chhiyalis chiyalis'], [47, 'saintalis sentalis'], [48, 'adtalis artalis'], [49, 'unchas unanchas'], [50, 'pachas pachaas'],
    [51, 'ikyavan ekyavan ikyawan'], [52, 'bavan baawan bawan'], [53, 'tirpan tirepan'], [54, 'chauvan chauwan'], [55, 'pachpan'], [56, 'chhappan chappan'], [57, 'sattavan sattawan'], [58, 'atthavan athawan'], [59, 'unsath'], [60, 'saath'],
    [61, 'iksath eksath'], [62, 'basath basaath'], [63, 'tirsath tiresath'], [64, 'chaunsath chausath'], [65, 'painsath pensath'], [66, 'chhiyasath chiyasath'], [67, 'sadsath sarsath'], [68, 'adsath arsath'], [69, 'unhattar'], [70, 'sattar'],
    [71, 'ikhattar ekhattar'], [72, 'bahattar'], [73, 'tihattar'], [74, 'chauhattar'], [75, 'pachhattar pachattar'], [76, 'chhihattar chihattar'], [77, 'satattar sathattar'], [78, 'athattar'], [79, 'unasi unnasi'], [80, 'assi'],
    [81, 'ikyasi'], [82, 'bayasi'], [83, 'tirasi'], [84, 'chaurasi'], [85, 'pachasi'], [86, 'chhiyasi chiyasi'], [87, 'sattasi'], [88, 'athasi atthasi'], [89, 'navasi nawasi'], [90, 'nabbe nabbe'],
    [91, 'ikyanve ikyanbe'], [92, 'banve baanve'], [93, 'tiranve'], [94, 'chauranve'], [95, 'pachanve'], [96, 'chhiyanve chiyanve'], [97, 'sattanve'], [98, 'atthanve'], [99, 'ninyanve ninnyanve'],
    [1, 'one'], [2, 'two'], [3, 'three'], [4, 'four'], [5, 'five'], [6, 'six'], [7, 'seven'], [8, 'eight'], [9, 'nine'], [20, 'twenty'], [30, 'thirty'], [40, 'forty'], [50, 'fifty'],
    [1.5, 'dedh dedha'], [2.5, 'dhai dhaai adhai'], [1.25, 'sava']
  ];
  function numKey(w) {
    return w.replace(/aa/g, 'a').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/w/g, 'v').replace(/chh/g, 'ch').replace(/(.)\1+/g, '$1');
  }
  const NUM_WORDS = {};
  for (const [n, words] of HINDI_NUMS) for (const w of words.split(' ')) NUM_WORDS[numKey(w)] = n;
  // words too common in ordinary speech to treat as a number on their own
  const AMBIGUOUS_NUM = new Set(['ek', 'do', 'sat', 'sath', 'nau', 'das', 'tin', 'tis', 'bis', 'one', 'two', 'four', 'char', 'che']);
  const MULT = { sau: 100, so: 100, hundred: 100, hazar: 1000, hazaar: 1000, hajar: 1000, hajaar: 1000, thousand: 1000, lakh: 100000, lac: 100000 };
  const numVal = (t) => NUM_WORDS[numKey(t)];

  // ---------- Normalisation ----------
  function normalize(text) {
    let t = transliterate(String(text || ''));
    t = t.toLowerCase()
      .replace(/₹\s*/g, ' rs ')
      .replace(/\brs\.?/g, ' rs ')
      .replace(/(\d),(\d{3})/g, '$1$2')       // 1,500 -> 1500
      .replace(/(\d)([a-z])/g, '$1 $2')       // 145rs -> 145 rs
      .replace(/([a-z])(\d)/g, '$1 $2')
      .replace(/[,;!?|।]/g, ' , ')
      .replace(/\.(?!\d)/g, ' , ')
      .replace(/['"“”‘’()\-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    let tokens = t.split(' ').filter(Boolean);
    tokens = wordsToNumbers(tokens);
    return tokens;
  }

  // "do sau pachas" -> "250", "dedh hazar" -> "1500". Plain "do" stays a word
  // unless it is followed by a multiplier or a currency word.
  function wordsToNumbers(tokens) {
    const out = [];
    let i = 0;
    while (i < tokens.length) {
      const tk = tokens[i];
      const isNumW = numVal(tk) !== undefined, isMult = tk in MULT;
      if (isNumW || isMult) {
        let j = i, total = 0, cur = 0, sawMult = false, used = 0, lastPlain = false;
        while (j < tokens.length && (numVal(tokens[j]) !== undefined || tokens[j] in MULT || /^\d+$/.test(tokens[j]) && sawMult)) {
          const w = tokens[j];
          const plain = !(w in MULT);
          if (plain && lastPlain) break; // "do do kilo" = two separate words, not 4
          if (w in MULT) { cur = (cur || 1) * MULT[w]; if (MULT[w] >= 1000) { total += cur; cur = 0; } sawMult = true; }
          else if (/^\d+$/.test(w)) cur += Number(w);
          else cur += numVal(w);
          lastPlain = plain;
          j++; used++;
        }
        total += cur;
        const next = tokens[j];
        const loneUnambiguous = used === 1 && total >= 11 && !AMBIGUOUS_NUM.has(numKey(tk));
        if (sawMult || (next && (CURRENCY.has(next) || UNITS.has(next))) || loneUnambiguous) {
          out.push(String(Math.round(total * 100) / 100)); i = j; continue;
        }
      }
      out.push(tk);
      i++;
    }
    return out;
  }

  const isNum = (t) => /^\d+(\.\d+)?$/.test(t);

  // ---------- Name helpers ----------
  function cleanNameTokens(tokens) {
    const res = [];
    for (let k = 0; k < tokens.length; k++) {
      const w = tokens[k];
      if (HONORIFICS.has(w) || FILLERS.has(w) || isNum(w) || CURRENCY.has(w) || w === ',') continue;
      if (CREDIT_WORDS.has(w) || DEBIT_WORDS.has(w) || SPLITTERS.has(w)) continue;
      if ((w === 'wala' || w === 'wale' || w === 'wali' || w === 'vala' || w === 'vale' || w === 'vali') && res.length) {
        res[res.length - 1] += 'wala';
        continue;
      }
      if (VERB_JUNK.has(w)) continue;
      if (!/^[a-z]+$/.test(w)) continue;
      res.push(w);
    }
    // keep the words closest to the marker; names are rarely > 3 words
    return res.slice(-3);
  }

  function titleCase(s) { return s.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '); }

  function phoneticKey(name) {
    return String(name || '').toLowerCase()
      .replace(/[^a-z ]/g, '')
      .replace(/ /g, '')
      .replace(/wala$/, '')
      .replace(/aa/g, 'a').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u')
      .replace(/w/g, 'v').replace(/ph/g, 'f').replace(/sh/g, 's').replace(/z/g, 'j')
      .replace(/(.)\1+/g, '$1')
      .replace(/h(?=[^aeiou]|$)/g, '')
      .replace(/[ay]$/, '');
  }

  function levenshtein(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }

  function nameSimilar(a, b) {
    const ka = phoneticKey(a), kb = phoneticKey(b);
    if (!ka || !kb) return false;
    if (ka === kb) return true;
    const tol = Math.min(ka.length, kb.length) >= 5 ? 2 : (Math.min(ka.length, kb.length) >= 3 ? 1 : 0);
    return levenshtein(ka, kb) <= tol;
  }

  /** Find customers matching a spoken name.
   * customers: [{id, name}]. Returns {match, candidates}. */
  function matchCustomer(spoken, customers) {
    if (!spoken) return { match: null, candidates: [] };
    const sp = spoken.toLowerCase().split(' ').filter(Boolean);
    // 1) full-name match
    const full = customers.filter(c => nameSimilar(c.name, spoken));
    if (full.length === 1) return { match: full[0], candidates: full };
    if (full.length > 1) return { match: null, candidates: full };
    // 2) every spoken word matches some word of the customer's name
    const partial = customers.filter(c => {
      const cw = c.name.toLowerCase().split(' ');
      return sp.every(s => cw.some(w => nameSimilar(w, s)));
    });
    if (partial.length === 1) return { match: partial[0], candidates: partial };
    return { match: null, candidates: partial };
  }

  /** Pick one of several candidates from a follow-up answer ("Gupta wale", "doosra"). */
  function pickCandidate(answer, candidates) {
    const toks = normalize(answer);
    const ord = { pehla: 0, pahla: 0, pehle: 0, first: 0, ek: 0, '1': 0, dusra: 1, doosra: 1, dusre: 1, second: 1, '2': 1, tisra: 2, teesra: 2, third: 2, '3': 2 };
    for (const t of toks) if (t in ord && candidates[ord[t]]) return candidates[ord[t]];
    const words = cleanNameTokens(toks);
    let best = null, bestScore = 0;
    for (const c of candidates) {
      const cw = c.name.toLowerCase().split(' ');
      let score = 0;
      for (const w of words) if (cw.some(x => nameSimilar(x, w) || phoneticKey(x).includes(phoneticKey(w)) && phoneticKey(w).length >= 3)) score++;
      if (score > bestScore) { best = c; bestScore = score; }
    }
    return best;
  }

  // ---------- Segment parsing ----------
  function splitSegments(tokens) {
    const segs = [[]];
    for (const t of tokens) {
      if (SPLITTERS.has(t)) { if (segs[segs.length - 1].length) segs.push([]); }
      else segs[segs.length - 1].push(t);
    }
    return segs.filter(s => s.length);
  }

  function findMoney(seg) {
    // returns {index, value} or null
    let explicit = null, bare = [];
    for (let i = 0; i < seg.length; i++) {
      if (!isNum(seg[i])) continue;
      const nx = seg[i + 1], pv = seg[i - 1];
      if ((nx && CURRENCY.has(nx)) || (pv && CURRENCY.has(pv))) { explicit = explicit || { index: i, value: Number(seg[i]) }; continue; }
      if (nx && UNITS.has(nx)) continue; // quantity, not money
      bare.push({ index: i, value: Number(seg[i]) });
    }
    if (explicit) return explicit;
    if (bare.length) return bare[bare.length - 1];
    return null;
  }

  function findMarker(seg, before) {
    for (let i = 0; i < (before == null ? seg.length : before); i++) if (MARKERS.has(seg[i])) return i;
    return -1;
  }

  function hasAny(seg, set) { return seg.some(t => set.has(t)); }

  function itemsFrom(tokens) {
    const keep = tokens.filter(t => t !== ',' && !CURRENCY.has(t) && !CREDIT_WORDS.has(t) && !DEBIT_WORDS.has(t) && !VERB_JUNK.has(t) && !HONORIFICS.has(t) && !FILLERS.has(t));
    return keep.join(' ').trim();
  }

  function parseSegment(seg) {
    const money = findMoney(seg);
    let markerIdx = findMarker(seg, money ? money.index : null);
    let nameToks;
    const markerAfter = money && markerIdx < 0 ? findMarker(seg) : -1;
    if (markerAfter > money?.index) {
      // amount first: "145 rupaye Ramesh ke likh do"
      markerIdx = markerAfter;
      nameToks = seg.slice(money.index + 1, markerIdx);
    } else if (markerIdx > 0) nameToks = seg.slice(0, markerIdx);
    else if (money) nameToks = seg.slice(0, money.index);
    else nameToks = [];
    const name = cleanNameTokens(nameToks).join(' ');
    const marker = markerIdx >= 0 ? seg[markerIdx] : null;

    let type = 'debit';
    const credit = hasAny(seg, CREDIT_WORDS), debit = hasAny(seg, DEBIT_WORDS);
    if (marker === 'ne' || marker === 'nay') type = debit && !credit ? 'debit' : 'credit';
    else if (marker === 'se') type = credit || !debit ? 'credit' : 'debit';
    else if (marker === 'ko') type = (seg.includes('jama') || seg.includes('received')) ? 'credit' : 'debit';
    else if (seg.includes('jama') || seg.includes('jamaa')) type = 'credit';
    else if (credit && !debit) type = 'credit';

    // item words: whatever is left after the amount / marker that isn't a verb
    const start = markerIdx >= 0 ? markerIdx + 1 : (money ? money.index + 1 : seg.length);
    let rest = seg.slice(start);
    if (money) rest = rest.filter((_, k) => k + start !== money.index);
    const items = itemsFrom(rest.filter(t => !isNum(t) || UNITS.has(rest[rest.indexOf(t) + 1])));

    return { name: name ? titleCase(name) : null, amount: money ? money.value : null, type, items, hasMoney: !!money };
  }

  // ---------- Main entry ----------
  function parse(text) {
    const raw = String(text || '').trim();
    const tokens = normalize(raw);
    const joined = ' ' + tokens.join(' ') + ' ';
    const has = (re) => re.test(joined);
    const digits = tokens.filter(t => /^\d+$/.test(t));
    const moneyAnywhere = findMoney(tokens);

    if (!tokens.length) return { intent: 'unknown', raw };

    // Phone number: "Ramesh ka number 98765 43210 hai"
    if (has(/ (number|nambar|mobile|phone|fon|no) /) && digits.join('').length >= 10) {
      const phone = digits.join('').slice(-10);
      const idx = tokens.findIndex(t => /^(number|nambar|mobile|phone|fon|no)$/.test(t));
      const m = findMarker(tokens, idx);
      const name = cleanNameTokens(tokens.slice(0, m > 0 ? m : idx)).join(' ');
      return { intent: 'phone', name: name ? titleCase(name) : null, phone, raw };
    }

    // Undo
    if (!moneyAnywhere && has(/ (undo|cancel|galat|galti|hatao|hata|mitao|mita|delete|remove|pichla|pichhla|last) /)) {
      return { intent: 'undo', raw };
    }

    // Daily summary
    if (has(/ (aaj|aj|today|din|todays) /) && has(/ (total|hisab|hisaab|summary|kitna|kitne|collection|bikri|report|ginti) /)) {
      return { intent: 'summary', raw };
    }
    if (has(/ (summary|report) /) && !moneyAnywhere) return { intent: 'summary', raw };

    // WhatsApp reminder
    if (has(/ (reminder|remind|yaad|whatsapp|watsapp|whatsap|message|msg|messej|tagada|takaza|sms) /)) {
      const kw = tokens.findIndex(t => /^(reminder|remind|yaad|whatsapp|watsapp|whatsap|message|msg|messej|tagada|takaza|sms)$/.test(t));
      const m = findMarker(tokens, kw);
      const name = cleanNameTokens(tokens.slice(0, m > 0 ? m : kw).filter(t => !/^(bhej|bhejo|bhejdo|send|karo|kar|do)$/.test(t))).join(' ');
      return { intent: 'reminder', name: name ? titleCase(name) : null, raw };
    }

    // Balance query
    if (!moneyAnywhere && has(/ (kitna|kitne|kitni|balance|baki|baaki|bakaya|hisab|hisaab|due|outstanding) /)) {
      const m = findMarker(tokens);
      const name = cleanNameTokens(tokens.slice(0, m > 0 ? m : tokens.length)).join(' ');
      if (name) return { intent: 'query', name: titleCase(name), raw };
    }

    // Transactions
    const segs = splitSegments(tokens);
    const txns = [];
    for (const seg of segs) {
      const p = parseSegment(seg);
      if (p.hasMoney || (p.name && hasAny(seg, DEBIT_WORDS) || p.name && hasAny(seg, CREDIT_WORDS))) {
        if (!p.name && txns.length && !txns[txns.length - 1].amount) { // "Ramesh ke ... , 145"
          txns[txns.length - 1].amount = p.amount;
          continue;
        }
        txns.push({ name: p.name, amount: p.amount, type: p.type, items: p.items });
      } else if (txns.length) {
        // no money, no name -> extra items for the previous entry ("2 kilo aata aur doodh")
        const extra = itemsFrom(seg) || seg.join(' ');
        const prev = txns[txns.length - 1];
        prev.items = [prev.items, extra].filter(Boolean).join(', ');
      } else {
        const p2 = parseSegment(seg);
        if (p2.name) txns.push({ name: p2.name, amount: null, type: p2.type, items: '' });
      }
    }
    if (txns.length) return { intent: 'txns', txns, raw };
    return { intent: 'unknown', raw };
  }

  const api = { parse, normalize, transliterate, matchCustomer, pickCandidate, phoneticKey, nameSimilar, titleCase };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BolParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
