/* Quick check: Q34-36 keep SCO paragraph after "Which Indian…" stem. */
var fs = require('fs');
var path = require('path');
var dir = __dirname;
var code = fs.readFileSync(path.join(dir, 'exam-question-parser.js'), 'utf8');
var sandbox = { window: {}, globalThis: null };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
var ExamQuestionParser = new Function(
  'window',
  'globalThis',
  code + '\n;return window.ExamQuestionParser;'
)(sandbox, sandbox);

var sample = [
  '((Section B: Current Affairs including General Knowledge starts))',
  '',
  '(Paragraph starts)',
  '',
  'Passage: The 26th Shanghai Cooperation Organisation (SCO) Summit was held in Bishkek.',
  'Lahore city was named the organisation’s Tourism and Cultural Capital for 2026–27.',
  '',
  '(Paragraph ends)',
  '',
  '31. The Shanghai Cooperation Organisation developed from which earlier regional grouping?',
  '',
  'A. Shanghai Five',
  '',
  'B. Central Asia Forum',
  '',
  'C. Eurasian Cooperation Council',
  '',
  'D. Asian Security Dialogue',
  '',
  '32. Which is the highest decision-making body of the Shanghai Cooperation Organisation?',
  '',
  'A. Council of Foreign Ministers',
  '',
  'B. Council of Heads of Government',
  '',
  'C. Council of National Coordinators',
  '',
  'D. Council of Heads of State',
  '',
  '33. The Shanghai Cooperation Organisation was formally established in which year?',
  '',
  'A. 1998',
  '',
  'B. 2001',
  '',
  'C. 2004',
  '',
  'D. 2007',
  '',
  '34. Which Indian city was designated the first SCO Cultural and Tourism Capital for 2022–23?',
  '',
  'A. Jaipur',
  '',
  'B. Hyderabad',
  '',
  'C. Varanasi',
  '',
  'D. Ahmedabad',
  '',
  '35. The New Delhi Declaration of the Shanghai Cooperation Organisation was adopted in which year?',
  '',
  'A. 2020',
  '',
  'B. 2021',
  '',
  'C. 2022',
  '',
  'D. 2023',
  '',
  '36. The permanent Secretariat of the Shanghai Cooperation Organisation is located in which city?',
  '',
  'A. Moscow',
  '',
  'B. Astana',
  '',
  'C. Beijing',
  '',
  'D. Tashkent',
  '',
  '((Section B: Current Affairs including General Knowledge ends))',
].join('\n');

var parsed = ExamQuestionParser.parseQuestionsFromText(sample, { kind: 'mock', category: 'CLAT' });
var byNum = {};
(parsed.questions || []).forEach(function (q) {
  byNum[q.number] = q;
});
var failed = [];
[31, 32, 33, 34, 35, 36].forEach(function (n) {
  var q = byNum[n];
  var has = !!(q && q.contextParagraph && String(q.contextParagraph).indexOf('Shanghai') >= 0);
  if (!has) failed.push(n);
  console.log('Q' + n + ': passage=' + (has ? 'YES' : 'NO'));
});
if (failed.length) {
  console.error('FAIL missing passage on:', failed.join(', '));
  process.exit(1);
}
console.log('OK');
