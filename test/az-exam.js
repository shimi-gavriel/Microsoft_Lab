/* The practice exam bank: 100 questions, the official domain weights, valid answer keys,
   case studies wired up, and exam sets that build and score correctly. */
const h = require('./harness.js');
const AZ = global.AZ, E = AZ.EXAM;
let fails = 0, checks = 0;
const ok = (c, m, x) => { checks++; if (!c) { fails++; console.log('  FAIL ' + m + (x ? '\n' + x : '')); } };
ok(E.QS.length === 100, `100 questions (got ${E.QS.length})`);
const per = {}; E.QS.forEach(q => { per[q.d] = (per[q.d] || 0) + 1; });
for (const [d, n] of Object.entries(E.COUNT)) ok(per[d] === n, `domain ${d}: ${n} questions (got ${per[d]})`);
const ids = new Set(); const texts = new Set();
for (const q of E.QS) {
  ok(!ids.has(q.id), `unique id ${q.id}`); ids.add(q.id);
  ok(!texts.has(q.q + q.opts.join()), `duplicate question ${q.id}`); texts.add(q.q + q.opts.join());
  ok(q.opts.length >= 4 && q.opts.length <= 6, `${q.id}: 4-6 options`);
  ok(new Set(q.opts).size === q.opts.length, `${q.id}: options are distinct`);
  ok(q.a.length >= 1 && q.a.every(i => i >= 0 && i < q.opts.length), `${q.id}: answer index in range`);
  ok(q.t === (q.a.length > 1 ? 'multi' : 'single'), `${q.id}: type matches answers`);
  if (q.t === 'multi') ok(/בחרו (שתיים|שניים|שלוש)/.test(q.q), `${q.id}: multi-answer question says how many to pick`);
  ok(q.why && q.why.length > 30, `${q.id}: has an explanation`);
  if (q.caseId) ok(E.CASES[q.caseId], `${q.id}: case exists`);
  if (/בפלט|לפי הפלט|שבפלט/.test(q.q)) ok(!!q.code, `${q.id}: refers to output but has none`);
  if (q.code) ok(/פלט/.test(q.q), `${q.id}: has output; the question should refer to it`);
}
const multi = E.QS.filter(q => q.t === 'multi').length, code = E.QS.filter(q => q.code).length, cases = E.QS.filter(q => q.caseId).length;
ok(multi >= 8, `enough multi-answer questions (${multi})`); ok(code >= 8, `enough output questions (${code})`); ok(cases >= 8, `case study questions (${cases})`);
/* answer key balance: the correct option is shuffled per exam, but it shouldn't always be the first in the bank either way */
for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
  const ex = E.build({ mode: 'quick', seed });
  ok(ex.ids.length === 50, `quick exam has 50 questions (seed ${seed}, got ${ex.ids.length})`);
  const pd = {}; ex.ids.forEach(id => { const d = E.byId[id].d; pd[d] = (pd[d] || 0) + 1; });
  ok(pd.A === 12 && pd.B === 10 && pd.C === 12 && pd.D === 9 && pd.E === 7, `quick exam weights (seed ${seed})`, JSON.stringify(pd));
  ok(new Set(ex.ids).size === ex.ids.length, `quick exam has no repeats (seed ${seed})`);
  const caseIdx = ex.ids.map((id, i) => E.byId[id].caseId ? i : -1).filter(i => i >= 0);
  ok(caseIdx.length === 5 && caseIdx[4] - caseIdx[0] === 4 && caseIdx[4] === ex.ids.length - 1, `case study is one block at the end (seed ${seed})`);
  /* perfect answers score 100, empty scores 0 */
  const full = Object.assign({}, ex, { answers: Object.fromEntries(ex.ids.map(id => [id, E.byId[id].a.slice()])) });
  ok(E.score(full).pct === 100, `perfect answers score 100 (seed ${seed})`);
  ok(E.score(ex).pct === 0 && E.score(ex).unanswered.length === 50, `no answers score 0 (seed ${seed})`);
}
const fullEx = E.build({ mode: 'full', seed: 'x' }); ok(fullEx.ids.length === 100 && fullEx.limitMs === 200 * 60000, 'full exam: 100 questions, 200 minutes');
const dom = E.build({ mode: 'domain', domain: 'D', seed: 'x' }); ok(dom.ids.length === 19 && dom.learn && !dom.limitMs, 'domain practice: 19 D questions, learning mode');
const re = E.build({ mode: 'retry', ids: ['A01', 'C04', 'nope'], seed: 'x' }); ok(re.ids.length === 2, 'retry ignores unknown ids');
/* multi-answer scoring is all-or-nothing */
const qm = E.QS.find(q => q.t === 'multi'); ok(!E.isCorrect(qm, [qm.a[0]]) && E.isCorrect(qm, qm.a.slice().reverse()), 'multi-answer is all-or-nothing, order-insensitive');
/* position bias in the bank (options are shuffled at exam time, but report it) */
const firstRight = E.QS.filter(q => q.a.includes(0)).length;
console.log(`(bank: correct answer is option 1 in ${firstRight}/100; options are shuffled per exam)`);
/* challenges: 5 per domain, outside the 100-question exam, valid keys, own mode, first try counts */
ok(E.CHQS.length === 25, `25 challenges (got ${E.CHQS.length})`);
for (const d of Object.keys(E.COUNT)) ok(E.CHQS.filter(q => q.d === d).length === 5, `challenges: 5 in domain ${d}`);
for (const q of E.CHQS) {
  ok(!E.QS.some(x => x.id === q.id) && E.byId[q.id] === q, `challenge ${q.id} has its own id and is reachable`);
  ok(q.opts.length === 4 && new Set(q.opts).size === 4 && q.a.every(a => a >= 0 && a < 4) && q.why.length > 30, `challenge ${q.id} well formed`);
  ok(!texts.has(q.q), `challenge ${q.id} is not a copy of an exam question`);
}
ok(new Set(E.CHQS.map(q => q.a[0])).size === 4, 'challenge answers use all four positions');
const fullAgain = E.build({ mode: 'full', seed: 'y' }); ok(fullAgain.ids.every(id => !E.byId[id].ch), 'full exam has no challenges');
for (let s = 0; s < 20; s++) ok(E.build({ mode: 'quick', seed: 'c' + s }).ids.every(id => !E.byId[id].ch), 'quick exam has no challenges (seed ' + s + ')');
const ch = E.build({ mode: 'challenge', seed: 'z' }); ok(ch.ids.length === 25 && ch.learn && !ch.limitMs, 'challenge mode: 25, learning, no timer');
const chD = E.build({ mode: 'challenge', domain: 'D', seed: 'z' }); ok(chD.ids.length === 5 && chD.ids.every(id => E.byId[id].d === 'D'), 'challenge mode by domain');
for (const id of ch.ids) ch.answers[id] = E.byId[id].a.slice();
ok(E.score(ch).pct === 100, 'all challenges right on the first try: 100');
ch.tried = { [ch.ids[0]]: 1 };
ok(E.score(ch).right === 24 && E.score(ch).wrong.includes(ch.ids[0]), 'right after a retry still counts as wrong in the score');
console.log(`${checks} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
