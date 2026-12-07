/* Topic quizzes: 4 stages of 5 for every topic (stage 4 = challenges), valid answer keys,
   no duplicate questions or options, and safe HTML in the text.   Usage: node test/topics.js */
global.window = {};
for (const f of ['topics-core', 'topics-mgmt-sec', 'topics-infra', 'topics-extra', 'topics-challenges']) require('../src/' + f + '.js');
const T = window.TOPICS;
let checks = 0, fails = 0; const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL ' + m); } };
const pos = [0, 0, 0, 0]; const seen = new Set();
for (const [id, t] of Object.entries(T)) {
  ok(t.quiz.length === 20, `${id}: 20 questions (has ${t.quiz.length})`);
  t.quiz.forEach((q, i) => {
    const tag = `${id}#${i}`;
    ok(Array.isArray(q) && q.length === 4 && typeof q[0] === 'string' && q[0].length > 5, `${tag}: shape`);
    ok(Array.isArray(q[1]) && q[1].length === 4, `${tag}: four options`);
    ok(Number.isInteger(q[2]) && q[2] >= 0 && q[2] < q[1].length, `${tag}: answer index in range`);
    ok(new Set(q[1]).size === q[1].length, `${tag}: options unique`);
    ok(typeof q[3] === 'string' && q[3].length > 20, `${tag}: has an explanation`);
    ok(!seen.has(q[0]), `${tag}: question not duplicated`); seen.add(q[0]);
    for (const s of [q[0], q[3], ...q[1]]) ok(!/<(?!\/?(code|b|i|bdi)>)/.test(s), `${tag}: only simple inline tags: ${s.slice(0, 60)}`);
    if (i >= 15) pos[q[2]]++;
  });
}
ok(Math.min(...pos) >= 10, `challenge answers spread over positions (${pos.join('/')})`);
console.log(`topics: ${Object.keys(T).length} topics, ${checks} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
