import { pool } from './db.js';
import AWS from 'aws-sdk';
import mammoth from 'mammoth';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_TESTS = 'scholorship_test_paper';
const TABLE_SUBMISSIONS = 'scholorship_test_retrive';
const TABLE_REGISTRATIONS = 'scholorship_test';
const BUCKET_QUESTIONS = 'clututor-onlinetest-queations';
const BUCKET_ANSWERS = 'clututor-onlinetest-keyanswer';
const S3_REGION = 'us-east-1';
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
const s3 = new AWS.S3({ region: S3_REGION, signatureVersion: 'v4' });

const response = (statusCode, body) => ({
  statusCode,
  headers: corsHeaders,
  body: JSON.stringify(body),
});

const parseBody = (event) => {
  try {
    let raw = event?.body;
    if (event?.isBase64Encoded && typeof raw === 'string') {
      raw = Buffer.from(raw, 'base64').toString('utf8');
    }
    if (typeof raw === 'string') return JSON.parse(raw || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return null;
  }
};

const parseTestId = (value) => {
  const id = Number.parseInt(String(value ?? '').trim(), 10);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const normalizePhone = (value) => {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return INDIAN_MOBILE_RE.test(digits) ? digits : null;
};

const isTrue = (value) =>
  value === true ||
  value === 1 ||
  String(value ?? '').trim().toLowerCase() === 'true' ||
  String(value ?? '').trim() === '1';

const ensureColumn = async (connection, table, columnName, ddl) => {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, columnName],
  );
  if (Number(rows[0]?.cnt) === 0) {
    await connection.execute(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
};

const ensureSubmissionSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_SUBMISSIONS}(
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      test_id BIGINT,
      title VARCHAR(1000),
      student_name VARCHAR(100),
      batch VARCHAR(100),
      branch VARCHAR(50),
      answers JSON,
      submitted_by VARCHAR(50),
      attended_queations BIGINT,
      correctAnswer BIGINT,
      totalgrade VARCHAR(30),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'id', 'id BIGINT PRIMARY KEY AUTO_INCREMENT');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'test_id', 'test_id BIGINT');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'title', 'title VARCHAR(1000)');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'student_name', 'student_name VARCHAR(100)');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'batch', 'batch VARCHAR(100)');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'branch', 'branch VARCHAR(50)');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'answers', 'answers JSON');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'submitted_by', 'submitted_by VARCHAR(50)');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'attended_queations', 'attended_queations BIGINT');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'correctAnswer', 'correctAnswer BIGINT');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'totalgrade', 'totalgrade VARCHAR(30)');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'created_at', 'created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'percentage', 'percentage DECIMAL(6,2)');
  await ensureColumn(
    connection,
    TABLE_SUBMISSIONS,
    'unanswered_questions',
    'unanswered_questions INT',
  );
  await ensureColumn(
    connection,
    TABLE_SUBMISSIONS,
    'total_questions_paper',
    'total_questions_paper INT',
  );
  await ensureColumn(
    connection,
    TABLE_SUBMISSIONS,
    'total_questions_in_key',
    'total_questions_in_key INT',
  );
  await ensureColumn(connection, TABLE_SUBMISSIONS, 'letter_grade', 'letter_grade VARCHAR(10)');
};

const ensureTestSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_TESTS}(
      test_id BIGINT PRIMARY KEY AUTO_INCREMENT,
      title VARCHAR(1000),
      question_paper_url VARCHAR(1000),
      answer_key_url VARCHAR(1000),
      scheduled DATE,
      selected_branch JSON,
      added_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      isClose BOOL DEFAULT FALSE,
      isScholorshipTest BOOL DEFAULT FALSE,
      isOpen BOOL DEFAULT FALSE,
      queation_count BIGINT
    )
  `);
};

const isBucketHost = (host, bucket) =>
  host === `${bucket}.s3.amazonaws.com` ||
  host === `${bucket}.s3.${S3_REGION}.amazonaws.com` ||
  host.startsWith(`${bucket}.s3.`);

const parseOurS3Url = (url) => {
  if (!url || typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    let bucket = null;
    if (isBucketHost(parsed.hostname, BUCKET_QUESTIONS)) bucket = BUCKET_QUESTIONS;
    if (isBucketHost(parsed.hostname, BUCKET_ANSWERS)) bucket = BUCKET_ANSWERS;
    const key = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    return bucket && key ? { bucket, key } : null;
  } catch {
    return null;
  }
};

function normalizeAnswerKeyQuotes(value) {
  return String(value || '')
    .replace(/\u201c|\u201d|\u00ab|\u00bb/g, '"')
    .replace(/\u2018|\u2019/g, "'");
}

function extractCorrectOptionLetter(tail) {
  const text = normalizeAnswerKeyQuotes(tail).replace(/\t/g, ' ');
  const block = text.split(/\bSolution\s*:/i)[0].split(/\bReason\s*:/i)[0];
  const normalized = (block || text).trim();
  const match =
    normalized.match(/Correct\s+Option\s+is\s*:\s*["']?\s*([A-D])\s*["']?/i) ||
    normalized.match(/Correct\s+option\s+is\s*:\s*["']?\s*([A-D])\b/i) ||
    normalized.match(/Correct\s+option\s*:\s*["']?\s*([A-D])\b/i) ||
    normalized.match(/Correct\s+Answer\s*:\s*["']?\s*([A-D])\s*[\)"']?/i) ||
    normalized.match(/Correct\s+Answer\s*:\s*["']?\s*([A-D])\b/i) ||
    normalized.match(/Ans\s*[:\-\u2013\u2014]\s*\(?\s*([A-D])\s*\)?/i) ||
    normalized.match(/Ans\s*:\s*([A-D])\b/i) ||
    normalized.match(/Answer\s*:\s*([A-D])\b/i) ||
    normalized.match(/["']([A-D])["']/) ||
    normalized.match(/^\s*["']?([A-D])["']?\s*$/i);
  return match ? match[1].toUpperCase() : null;
}

function normalizeAnswerKeyLayout(text) {
  let value = String(text || '').replace(/\r\n?/g, '\n');
  value = normalizeAnswerKeyQuotes(value).replace(/\t/g, ' ');
  value = value.replace(/(?<!\d)(?=(\d{1,3})\s*[\.\)]\s*[A-Da-d]\b)/gi, '\n');
  value = value.replace(
    /(^|\n)(\d{1,3})\s*[\.\)]\s*([A-Da-d])\s+(?=(?:Reason|Solution|Explanation)\s*:)/gi,
    '$1$2. $3\n',
  );
  value = value.replace(
    /(^|\n)(\d{1,3})\s*\.\s*Answer\s*:\s*(?:\n\s*)+((?:Correct\s+option\s+is)\s*:[^\n]+)/gi,
    (_, lb, n, correct) => `${lb}${n}.Answer: ${correct.trim()}`,
  );
  value = value.replace(
    /(^|\n)(\d{1,3})Answer\s*:\s*(?:\n\s*)+((?:Correct\s+option\s+is)\s*:[^\n]+)/gi,
    (_, lb, n, correct) => `${lb}${n}Answer: ${correct.trim()}`,
  );
  value = value.replace(/^(\d{1,3})\s*\.?\s*\n\s*Answer\s*:\s*(.*)$/gim, '$1.Answer: $2');
  value = value.replace(/([^\n])\n(\d{1,3})\s*\.?\s*\n\s*Answer\s*:\s*([^\n]*)/gi, '$1\n$2.Answer: $3');
  value = value.replace(/(^|\n)(LR|LE|AR|GK|RC|QA)(?=(\d{1,3})\s*\.\s*Answer\s*:)/gi, '$1$2\n');
  value = value.replace(/(?<!\d)(?=(\d{1,3})\s*\.\s*Answer\s*:)/gi, '\n');
  value = value.replace(/(?<!\d)(?=([0-9]{1,3})Answer\s*:)/gi, '\n');
  value = value.replace(/(?<!\d)(?=(\d{1,3})\s*\.\s*[A-Da-d]\b)/gi, '\n');
  value = value.replace(/([A-Da-d])\s+(?=(?:Reason|Solution|Explanation)\s*:)/g, '$1\n');
  value = value.replace(/(?<!\n)(?=(?:Reason|Solution|Explanation)\s*:)/gi, '\n');
  return value;
}

function isScholarshipAnswerSectionHeader(line) {
  const value = String(line || '').trim();
  if (!value) return false;
  if (/^(LR|LE|AR|GK|RC|QA)$/i.test(value)) return true;
  if (/^\([^)]+\)\s*$/i.test(value)) return true;
  if (/^\[[^\]]+\]\s*$/i.test(value)) return true;
  if (/^Section\b/i.test(value)) return true;
  if (/^Answer\s+Key\b/i.test(value) && !/^\d+\s*[\.\)]/.test(value)) return true;
  if (/(?:Solution|Answer)\s+Key\b/i.test(value) && !/^\d+\s*[\.\)]/.test(value)) return true;
  return /^(English|General Knowledge|Legal Reasoning|Logical Reasoning|Quantitative techniques|Current Affairs|Reading Comprehension)\b/i.test(
    value,
  );
}

function isNextScholarshipAnswerLine(next) {
  return (
    /^(\d+)\s*\.\s*Answer\s*:/i.test(next) ||
    /^(\d+)Answer\s*:/i.test(next) ||
    /^(\d+)\s*[\.\)]\s*[A-Da-d]\b/.test(next) ||
    /^(\d+)\s+[A-Da-d]\b/.test(next)
  );
}

function collectScholarshipSolutionLines(lines, startIndex) {
  const reasonParts = [];
  const explanationParts = [];
  let mode = 'reason';
  let index = startIndex;
  while (index < lines.length) {
    const raw = lines[index];
    const next = String(raw || '').trim();
    if (!next) {
      index++;
      continue;
    }
    if (isNextScholarshipAnswerLine(next) || isScholarshipAnswerSectionHeader(next)) break;
    const reasonMatch = raw.match(/^\s*(?:Solution|Reason)\s*:\s*([\s\S]*)$/i);
    if (reasonMatch) {
      mode = 'reason';
      if (reasonMatch[1].trim()) reasonParts.push(reasonMatch[1].trim());
      index++;
      continue;
    }
    const explMatch = raw.match(/^\s*Explanation\s*:\s*([\s\S]*)$/i);
    if (explMatch) {
      mode = 'explanation';
      if (explMatch[1].trim()) explanationParts.push(explMatch[1].trim());
      index++;
      continue;
    }
    if (mode === 'explanation') explanationParts.push(next);
    else reasonParts.push(next);
    index++;
  }
  return { reasonParts, explanationParts, nextIndex: index };
}

function parseAnswerKeyText(text) {
  const answers = Object.create(null);
  const lines = normalizeAnswerKeyLayout(text).split('\n');
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line || isScholarshipAnswerSectionHeader(line)) {
      index++;
      continue;
    }
    const detailed =
      line.match(/^(\d+)\s*\.\s*Answer\s*:\s*(.*)$/i) ||
      line.match(/^(\d+)Answer\s*:\s*(.*)$/i);
    if (detailed) {
      const question = Number.parseInt(detailed[1], 10);
      if (question < 1 || question > 199) {
        index++;
        continue;
      }
      const letter = extractCorrectOptionLetter(detailed[2] || '');
      index++;
      const collected = collectScholarshipSolutionLines(lines, index);
      index = collected.nextIndex;
      if (letter) {
        answers[question] = {
          letter,
          solution: collected.reasonParts.join('\n').trim(),
          explanation: collected.explanationParts.join('\n').trim(),
        };
      }
      continue;
    }
    const short =
      lines[index].match(/^\s*(\d{1,3})\s*[\.\)]\s*([A-Da-d])\b/) ||
      lines[index].match(/^\s*(\d{1,3})\s+([A-Da-d])\b/);
    if (short) {
      const question = Number.parseInt(short[1], 10);
      if (question >= 1 && question <= 199) {
        index++;
        const collected = collectScholarshipSolutionLines(lines, index);
        index = collected.nextIndex;
        answers[question] = {
          letter: short[2].toUpperCase(),
          solution: collected.reasonParts.join('\n').trim(),
          explanation: collected.explanationParts.join('\n').trim(),
        };
        continue;
      }
    }
    const loose = line.match(/(?:question|q)\s*\.?\s*(\d+)\s*[:.\)]\s*([A-Da-d])\b/i);
    if (loose) {
      const question = Number.parseInt(loose[1], 10);
      if (question >= 1 && question <= 199) {
        answers[question] = { letter: loose[2].toUpperCase(), solution: '', explanation: '' };
      }
    }
    index++;
  }
  return answers;
}

const normalizeClientAnswerKey = (input) => {
  const result = Object.create(null);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return result;
  for (const [key, value] of Object.entries(input)) {
    const question = Number.parseInt(key, 10);
    const rawLetter = value && typeof value === 'object' ? value.letter : value;
    const letter = String(rawLetter ?? '').trim().toUpperCase();
    if (question >= 1 && question <= 199 && /^[A-D]$/.test(letter)) {
      result[question] = { letter, solution: '' };
    }
  }
  return result;
};

const isZipDocxBuffer = (buffer) =>
  buffer?.length >= 4 &&
  buffer[0] === 0x50 &&
  buffer[1] === 0x4b &&
  buffer[2] === 0x03 &&
  buffer[3] === 0x04;

const isOleDocBuffer = (buffer) =>
  buffer?.length >= 4 &&
  buffer[0] === 0xd0 &&
  buffer[1] === 0xcf &&
  buffer[2] === 0x11 &&
  buffer[3] === 0xe0;

const downloadAnswerKey = async (object) => {
  await s3.headObject({ Bucket: object.bucket, Key: object.key }).promise();
  const signedUrl = await s3.getSignedUrlPromise('getObject', {
    Bucket: object.bucket,
    Key: object.key,
    Expires: 120,
  });
  const download = await fetch(signedUrl);
  if (!download.ok) throw new Error(`Could not download answer key (HTTP ${download.status})`);
  const buffer = Buffer.from(await download.arrayBuffer());
  if (!buffer.length) throw new Error('Answer key file is empty');
  return buffer;
};

const extractAnswerKeyText = async (buffer, key) => {
  const lower = String(key).toLowerCase();
  if (lower.endsWith('.docx') || isZipDocxBuffer(buffer)) {
    if (!isZipDocxBuffer(buffer)) throw new Error('Answer key is not a valid .docx file');
    const result = await mammoth.extractRawText({ buffer });
    return result?.value || '';
  }
  if (lower.endsWith('.doc') || isOleDocBuffer(buffer)) {
    throw new Error('Legacy .doc answer keys are unsupported; upload a .docx file');
  }
  return buffer.toString('utf8');
};

const loadAnswerKey = async (url) => {
  const object = parseOurS3Url(url);
  if (!object || object.bucket !== BUCKET_ANSWERS) {
    throw new Error('Answer key must be stored in the institute answer-key bucket');
  }
  const buffer = await downloadAnswerKey(object);
  return parseAnswerKeyText(await extractAnswerKeyText(buffer, object.key));
};

function letterGrade(percentage) {
  if (percentage >= 90) return 'A';
  if (percentage >= 80) return 'B';
  if (percentage >= 70) return 'C';
  if (percentage >= 60) return 'D';
  return 'F';
}

function evaluateAnswers(answerKey, studentAnswers) {
  const questions = Object.keys(answerKey)
    .map((key) => Number.parseInt(key, 10))
    .filter((number) => number >= 1 && number <= 199);
  let attended = 0;
  let correct = 0;
  for (const value of Object.values(studentAnswers || {})) {
    if (/^[A-D]$/.test(String(value ?? '').trim().toUpperCase())) attended++;
  }
  for (const question of questions) {
    const expected = String(answerKey[question]?.letter ?? answerKey[question] ?? '').toUpperCase();
    const actual = String(studentAnswers[String(question)] ?? studentAnswers[question] ?? '')
      .trim()
      .toUpperCase();
    if (/^[A-D]$/.test(actual) && actual === expected) correct++;
  }
  const percentage =
    questions.length > 0 ? Math.round((correct / questions.length) * 1000) / 10 : 0;
  const grade = questions.length > 0 ? letterGrade(percentage) : '';
  return {
    attended,
    correct,
    totalInKey: questions.length,
    percentage,
    letterGrade: grade,
    totalgrade: questions.length > 0 ? `${percentage}% (${grade})` : 'N/A',
  };
}

const parseAnswersCell = (value) => {
  if (value && typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const parsePctFromTotalGrade = (totalgrade) => {
  const match = String(totalgrade || '').match(/([\d.]+)\s*%/);
  if (!match) return NaN;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : NaN;
};

/** CRM Test Analysis shape (same fields as submit_online_test test_attempts). */
const formatCrmAttempt = (row) => {
  const answers = parseAnswersCell(row.answers);
  const attended = Number(row.attended_queations || 0);
  const correct = Number(row.correctAnswer || 0);
  const wrong = Math.max(0, attended - correct);
  let pct =
    row.percentage != null && row.percentage !== ''
      ? Number(row.percentage)
      : parsePctFromTotalGrade(row.totalgrade);
  if (!Number.isFinite(pct)) pct = null;
  else pct = Math.round(pct * 10) / 10;

  let unanswered =
    row.unanswered_questions != null && Number.isFinite(Number(row.unanswered_questions))
      ? Number(row.unanswered_questions)
      : null;
  const paperTotal =
    row.total_questions_paper != null && Number.isFinite(Number(row.total_questions_paper))
      ? Number(row.total_questions_paper)
      : null;
  const keyTotal =
    row.total_questions_in_key != null && Number.isFinite(Number(row.total_questions_in_key))
      ? Number(row.total_questions_in_key)
      : null;
  if (unanswered == null && paperTotal != null) {
    unanswered = Math.max(0, paperTotal - attended);
  }

  const letter =
    row.letter_grade != null && String(row.letter_grade).trim()
      ? String(row.letter_grade).trim()
      : '';
  const passed = pct != null && pct >= 75;

  return {
    id: row.id,
    test_id: Number(row.test_id),
    title: row.title || '',
    student_name: row.student_name || '',
    batch: null,
    branch: null,
    answers,
    submitted_by: row.submitted_by || '',
    email: row.submitted_by || '',
    attended_queations: attended,
    attended,
    correctAnswer: correct,
    correct,
    wrong,
    unanswered,
    totalgrade: row.totalgrade || '',
    percentage: pct,
    letter_grade: letter || null,
    total_questions_paper: paperTotal,
    total_questions_in_key: keyTotal,
    passed,
    isOmr: false,
    isScholarship: true,
    _scholarship: true,
    kind: 'scholarship',
    created_at: row.created_at,
  };
};

const formatAttempt = (row) => formatCrmAttempt(row);

const submitTest = async (body) => {
  const testId = parseTestId(body.test_id);
  if (!testId) return response(400, { message: 'test_id is required' });
  if (!body.answers || typeof body.answers !== 'object' || Array.isArray(body.answers)) {
    return response(400, { message: 'answers object is required' });
  }
  const phone = normalizePhone(body.phone ?? body.submitted_by);
  if (!phone) {
    return response(400, {
      message: 'A valid 10-digit Indian mobile number is required in phone or submitted_by',
    });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSubmissionSchema(connection);
    await ensureTestSchema(connection);
    const [tests] = await connection.execute(
      `SELECT test_id, title, answer_key_url, isOpen, isClose, queation_count
       FROM ${TABLE_TESTS} WHERE test_id = ? LIMIT 1`,
      [testId],
    );
    if (!tests.length) return response(404, { message: 'Test not found' });
    const test = tests[0];
    if (!isTrue(test.isOpen) || isTrue(test.isClose)) {
      return response(403, { message: 'This scholarship test is not open for submissions' });
    }
    const [attempts] = await connection.execute(
      `SELECT id FROM ${TABLE_SUBMISSIONS} WHERE test_id = ? AND submitted_by = ? LIMIT 1`,
      [testId, phone],
    );
    if (attempts.length) {
      return response(409, { message: 'This phone number has already attempted the test' });
    }

    let studentName = String(body.student_name ?? '').trim().slice(0, 100);
    if (!studentName) {
      const [registrations] = await connection.execute(
        `SELECT name FROM ${TABLE_REGISTRATIONS} WHERE phone = ? LIMIT 1`,
        [phone],
      );
      studentName = String(registrations[0]?.name ?? '').trim().slice(0, 100);
    }
    if (!studentName) {
      return response(400, { message: 'student_name is required' });
    }

    let answerKey = {};
    let gradingWarning = null;
    if (test.answer_key_url && String(test.answer_key_url).trim()) {
      try {
        answerKey = await loadAnswerKey(test.answer_key_url);
        if (!Object.keys(answerKey).length) {
          throw new Error('No answers could be parsed from the stored answer key');
        }
      } catch (error) {
        console.error('Stored answer-key grading failed:', error);
        gradingWarning = error.message;
      }
    }
    if (!Object.keys(answerKey).length) {
      const clientKey = normalizeClientAnswerKey(body.client_answer_key);
      if (Object.keys(clientKey).length) {
        answerKey = clientKey;
        if (gradingWarning) {
          gradingWarning = `${gradingWarning}; graded using client_answer_key`;
        }
      } else if (!gradingWarning) {
        gradingWarning = 'No usable answer key was available; submission was saved without a grade';
      }
    }

    const evaluation = evaluateAnswers(answerKey, body.answers);
    const totalQuestionsRaw = body.total_questions ?? test.queation_count;
    const totalQuestions = Number.parseInt(String(totalQuestionsRaw ?? ''), 10);
    const paperTotal =
      Number.isInteger(totalQuestions) && totalQuestions >= 0 ? totalQuestions : null;
    const unansweredPaper =
      paperTotal != null ? Math.max(0, paperTotal - evaluation.attended) : null;

    const [insert] = await connection.execute(
      `INSERT INTO ${TABLE_SUBMISSIONS}
       (test_id, title, student_name, batch, branch, answers, submitted_by,
        attended_queations, correctAnswer, totalgrade,
        percentage, unanswered_questions, total_questions_paper, total_questions_in_key, letter_grade)
       VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        testId,
        String(test.title ?? '').slice(0, 1000),
        studentName,
        JSON.stringify(body.answers),
        phone,
        evaluation.attended,
        evaluation.correct,
        evaluation.totalgrade,
        evaluation.totalInKey ? evaluation.percentage : null,
        unansweredPaper,
        paperTotal,
        evaluation.totalInKey ? evaluation.totalInKey : null,
        evaluation.letterGrade || null,
      ],
    );
    return response(201, {
      message: 'Scholarship test submitted',
      id: insert.insertId,
      test_id: testId,
      title: test.title,
      student_name: studentName,
      batch: null,
      branch: null,
      submitted_by: phone,
      attended_queations: evaluation.attended,
      correctAnswer: evaluation.correct,
      total_questions: Number.isInteger(totalQuestions) && totalQuestions >= 0 ? totalQuestions : null,
      total_questions_in_key: evaluation.totalInKey,
      percentage: evaluation.totalInKey ? evaluation.percentage : null,
      letter_grade: evaluation.letterGrade || null,
      totalgrade: evaluation.totalgrade,
      grading_warning: gradingWarning,
    });
  } catch (error) {
    console.error('submitTest:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) connection.release();
  }
};

const checkAttempt = async (query) => {
  const testId = parseTestId(query.test_id);
  const phone = normalizePhone(query.phone);
  if (!testId) return response(400, { message: 'test_id is required' });
  if (!phone) return response(400, { message: 'A valid phone number is required' });
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSubmissionSchema(connection);
    const [rows] = await connection.execute(
      `SELECT id, test_id, title, student_name, batch, branch, answers, submitted_by,
              attended_queations, correctAnswer, totalgrade, created_at,
              percentage, unanswered_questions, total_questions_paper, total_questions_in_key, letter_grade
       FROM ${TABLE_SUBMISSIONS}
       WHERE test_id = ? AND submitted_by = ?
       ORDER BY created_at DESC LIMIT 1`,
      [testId, phone],
    );
    if (!rows.length) return response(200, { attempted: false });
    return response(200, { attempted: true, attempt: formatAttempt(rows[0]) });
  } catch (error) {
    console.error('checkAttempt:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) connection.release();
  }
};

const listSubmissions = async (query) => {
  const testId =
    query.test_id === undefined || query.test_id === '' ? null : parseTestId(query.test_id);
  if (query.test_id !== undefined && query.test_id !== '' && !testId) {
    return response(400, { message: 'Invalid test_id' });
  }
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSubmissionSchema(connection);
    let sql =
      `SELECT id, test_id, title, student_name, batch, branch, answers, submitted_by,
              attended_queations, correctAnswer, totalgrade, created_at,
              percentage, unanswered_questions, total_questions_paper, total_questions_in_key, letter_grade
       FROM ${TABLE_SUBMISSIONS}`;
    const params = [];
    if (testId) {
      sql += ' WHERE test_id = ?';
      params.push(testId);
    }
    sql += ' ORDER BY created_at DESC';
    const [rows] = await connection.execute(sql, params);
    return response(200, rows.map(formatAttempt));
  } catch (error) {
    console.error('listSubmissions:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) connection.release();
  }
};

/** Same response shape as online-test test_attempts for CRM Test Analysis. */
const listTestAttempts = async (query) => {
  const testId = parseTestId(query.test_id);
  if (!testId) return response(400, { message: 'test_id is required' });
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSubmissionSchema(connection);
    await ensureTestSchema(connection);
    const [tests] = await connection.execute(
      `SELECT test_id, title FROM ${TABLE_TESTS} WHERE test_id = ? LIMIT 1`,
      [testId],
    );
    const [rows] = await connection.execute(
      `SELECT id, test_id, title, student_name, batch, branch, answers, submitted_by,
              attended_queations, correctAnswer, totalgrade, created_at,
              percentage, unanswered_questions, total_questions_paper, total_questions_in_key, letter_grade
       FROM ${TABLE_SUBMISSIONS}
       WHERE test_id = ?
       ORDER BY created_at DESC`,
      [testId],
    );
    const attempts = rows.map(formatCrmAttempt);
    const title =
      (tests[0] && tests[0].title) ||
      (attempts[0] && attempts[0].title) ||
      null;
    return response(200, {
      test_id: testId,
      title,
      attendee_count: attempts.length,
      attempts,
    });
  } catch (error) {
    console.error('listTestAttempts:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) connection.release();
  }
};

export const handler = async (event) => {
  const method = event?.httpMethod || event?.requestContext?.http?.method || 'GET';
  if (method === 'OPTIONS') return response(200, { ok: true });
  const query = event?.queryStringParameters || {};
  if (method === 'GET') {
    if (query.action === 'check_attempt') return checkAttempt(query);
    if (query.action === 'list') return listSubmissions(query);
    if (query.action === 'test_attempts') return listTestAttempts(query);
    return response(400, {
      message: 'action must be check_attempt, list, or test_attempts',
    });
  }
  if (method === 'POST') {
    const body = parseBody(event);
    if (body === null) return response(400, { message: 'Invalid JSON body' });
    return submitTest(body);
  }
  return response(405, { message: 'Method not allowed' });
};
