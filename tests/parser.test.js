const P = require('../parser.js');
const cases = [
  "Ramesh bhaiya ke 145 rupay likh do, 2 kilo aata aur doodh. Aur Sharma ji ne 500 jama kar diye.",
  "रमेश भैया के 145 रुपये लिख दो, 2 किलो आटा और दूध। और शर्मा जी ने 500 जमा कर दिए।",
  "Sunita didi ke do sau pachas likh do",
  "Gupta ji ne ₹1,200 de diye",
  "Pappu ko 300 udhaar",
  "Ramesh 80 likho",
  "aaj ka total batao",
  "आज का हिसाब बताओ",
  "Ramesh ko WhatsApp reminder bhej do",
  "Ramesh ka kitna baaki hai",
  "galat ho gaya, pichla hatao",
  "Ramesh doodh wale ka number 98765 43210 hai",
  "Verma aunty se 200 mile",
  "Ramesh ke 50 ka bread aur Sharma ke 120",
  "Ramesh bhaiya ke likh do",
];
for (const c of cases) console.log(c, '\n  ->', JSON.stringify(P.parse(c)));
const cust=[{id:1,name:'Ramesh Gupta'},{id:2,name:'Ramesh Doodhwala'},{id:3,name:'Sharma'}];
console.log(P.matchCustomer('Ramesh',cust).candidates.map(c=>c.name));
console.log(P.matchCustomer('Sharma',cust).match);
console.log(P.matchCustomer('Sarma',cust).match);
console.log(P.pickCandidate('doodh wale',cust.slice(0,2)).name, P.pickCandidate('Gupta',cust.slice(0,2)).name, P.pickCandidate('doosra',cust.slice(0,2)).name);
console.log(P.transliterate('रमेश शर्मा भैया जी दूध'));
console.log('--- number words (Sarvam translit style) ---');
for (const c of [
  "ramesh bhaiya ke ek sau paintalis rupaye likh do do kilo aata aur doodh",
  "sharma ji ne paanch sau jama kar diye",
  "sunita ke dhai sau likh do",
  "pappu ke paintalis likh do",
  "gupta ji ne dedh hazar de diye",
  "verma ke teen sau chhappan likho",
  "एक सौ पैंतालीस रुपये रमेश के लिख दो",
  "ramesh ke saath sharma bhi aaye the",
  "ramesh ke do hazaar paanch sau likh do",
]) { const r=P.parse(c); console.log(c,'\n  ->', JSON.stringify(r.txns||r.intent)); }
