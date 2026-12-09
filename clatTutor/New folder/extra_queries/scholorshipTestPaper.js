import { pool } from './db.js';
import AWS from 'aws-sdk';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE = 'scholorship_test_paper';
const S3_REGION = 'us-east-1';
const BUCKET_QUESTIONS = 'clututor-onlinetest-queations';
const BUCKET_ANSWERS = 'clututor-onlinetest-keyanswer';
const QUESTION_PREFIX = 'question-papers/scholorship/';
const ANSWER_PREFIX = 'answer-keys/scholorship/';
const BOOL_COLUMNS = ['isClose', 'isScholorshipTest', 'isOpen'];
const SELECT_COLUMNS =
  'test_id, title, question_paper_url, answer_key_url, scheduled, selected_branch, added_by, created_at, isClose, isScholorshipTest, isOpen, queation_count';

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

const parseBool = (value, fallback = false) => {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes'].includes(normalized)) return true;
  if (['false', '0', 'no', ''].includes(normalized)) return false;
  return fallback;
};

const parseQuestionCount = (data, required = false) => {
  const raw = data.queation_count ?? data.question_count;
  if (raw === undefined || raw === null || raw === '') {
    return required ? { error: 'queation_count must be an integer from 1 to 200' } : { value: undefined };
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 200) {
    return { error: 'queation_count must be an integer from 1 to 200' };
  }
  return { value };
};

const parseDate = (value) => {
  if (value === undefined) return { value: undefined };
  if (value === null || String(value).trim() === '') return { value: null };
  const input = String(value).trim();
  const match = input.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return { error: 'scheduled must be a valid date' };
  const normalized = `${match[1]}-${match[2]}-${match[3]}`;
  const date = new Date(`${normalized}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== normalized) {
    return { error: 'scheduled must be a valid date' };
  }
  return { value: normalized };
};

const ensureColumn = async (connection, columnName, ddl) => {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [TABLE, columnName],
  );
  if (Number(rows[0]?.cnt) === 0) {
    await connection.execute(`ALTER TABLE ${TABLE} ADD COLUMN ${ddl}`);
  }
};

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE}(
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

  await ensureColumn(connection, 'test_id', 'test_id BIGINT PRIMARY KEY AUTO_INCREMENT');
  await ensureColumn(connection, 'title', 'title VARCHAR(1000)');
  await ensureColumn(connection, 'question_paper_url', 'question_paper_url VARCHAR(1000)');
  await ensureColumn(connection, 'answer_key_url', 'answer_key_url VARCHAR(1000)');
  await ensureColumn(connection, 'scheduled', 'scheduled DATE');
  await ensureColumn(connection, 'selected_branch', 'selected_branch JSON');
  await ensureColumn(connection, 'added_by', 'added_by VARCHAR(100)');
  await ensureColumn(connection, 'created_at', 'created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
  await ensureColumn(connection, 'isClose', 'isClose BOOL DEFAULT FALSE');
  await ensureColumn(connection, 'isScholorshipTest', 'isScholorshipTest BOOL DEFAULT FALSE');
  await ensureColumn(connection, 'isOpen', 'isOpen BOOL DEFAULT FALSE');
  await ensureColumn(connection, 'queation_count', 'queation_count BIGINT');
};

const formatRow = (row) => {
  if (!row) return row;
  const formatted = { ...row };
  for (const column of BOOL_COLUMNS) {
    formatted[column] = parseBool(formatted[column], false);
  }
  if (typeof formatted.selected_branch === 'string') {
    try {
      formatted.selected_branch = JSON.parse(formatted.selected_branch);
    } catch {
      // Preserve an existing malformed value rather than hiding it.
    }
  }
  return formatted;
};

const publicObjectUrl = (bucket, key) =>
  `https://${bucket}.s3.amazonaws.com/${key.split('/').map(encodeURIComponent).join('/')}`;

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

const contentTypeForKey = (key) => {
  const lower = String(key).toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.doc')) return 'application/msword';
  return 'application/octet-stream';
};

const presignDownload = async (testId, role) => {
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const column = role === 'paper' ? 'question_paper_url' : 'answer_key_url';
    const expectedBucket = role === 'paper' ? BUCKET_QUESTIONS : BUCKET_ANSWERS;
    const [rows] = await connection.execute(
      `SELECT test_id, title, ${column} FROM ${TABLE} WHERE test_id = ? LIMIT 1`,
      [testId],
    );
    if (!rows.length) return response(404, { message: 'Test not found' });
    const object = parseOurS3Url(rows[0][column]);
    if (!object || object.bucket !== expectedBucket) {
      return response(400, { message: `${role === 'paper' ? 'Question paper' : 'Answer key'} is not stored in the expected bucket` });
    }
    const fileName = object.key.split('/').pop() || role;
    const downloadUrl = await s3.getSignedUrlPromise('getObject', {
      Bucket: object.bucket,
      Key: object.key,
      Expires: 300,
      ResponseContentType: contentTypeForKey(object.key),
      ResponseContentDisposition: `inline; filename="${fileName.replace(/[^\w.\-()+ ]/g, '_')}"`,
    });
    return response(200, {
      test_id: rows[0].test_id,
      title: rows[0].title,
      download_url: downloadUrl,
      content_type: contentTypeForKey(object.key),
      file_name: fileName,
    });
  } catch (error) {
    console.error('presignDownload:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) connection.release();
  }
};

const listTests = async (query) => {
  const testIdRaw = query?.test_id;
  if (testIdRaw !== undefined) {
    const testId = parseTestId(testIdRaw);
    if (!testId) return response(400, { message: 'Invalid test_id' });
    if (parseBool(query.paper)) return presignDownload(testId, 'paper');
    if (parseBool(query.answer)) return presignDownload(testId, 'answer');
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    if (testIdRaw !== undefined) {
      const [rows] = await connection.execute(
        `SELECT ${SELECT_COLUMNS} FROM ${TABLE} WHERE test_id = ? LIMIT 1`,
        [parseTestId(testIdRaw)],
      );
      if (!rows.length) return response(404, { message: 'Test not found' });
      return response(200, formatRow(rows[0]));
    }
    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLUMNS} FROM ${TABLE} ORDER BY created_at DESC`,
    );
    return response(200, rows.map(formatRow));
  } catch (error) {
    console.error('listTests:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) connection.release();
  }
};

const presignUpload = async (body) => {
  const role = String(body.file_role ?? '').trim();
  const fileName = String(body.file_name ?? '').trim();
  const contentType = String(body.content_type ?? '').trim();
  if (!['question_paper', 'answer_key'].includes(role)) {
    return response(400, { message: 'file_role must be question_paper or answer_key' });
  }
  if (!fileName || !contentType) {
    return response(400, { message: 'file_name and content_type are required' });
  }
  const bucket = role === 'question_paper' ? BUCKET_QUESTIONS : BUCKET_ANSWERS;
  const prefix = role === 'question_paper' ? QUESTION_PREFIX : ANSWER_PREFIX;
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const key = `${prefix}${Date.now()}-${safeName}`;
  try {
    const uploadUrl = await s3.getSignedUrlPromise('putObject', {
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      Expires: 300,
    });
    return response(200, {
      upload_url: uploadUrl,
      object_url: publicObjectUrl(bucket, key),
    });
  } catch (error) {
    console.error('presignUpload:', error);
    return response(500, { message: 'Failed to generate upload URL', error: error.message });
  }
};

const createTest = async (body) => {
  const title = String(body.title ?? '').trim();
  if (!title) return response(400, { message: 'title is required' });
  const count = parseQuestionCount(body, true);
  if (count.error) return response(400, { message: count.error });
  const scheduled = parseDate(body.scheduled);
  if (scheduled.error) return response(400, { message: scheduled.error });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const questionPaperUrl = String(body.question_paper_url ?? '').trim() || null;
    const answerKeyUrl = String(body.answer_key_url ?? '').trim() || null;
    const addedBy = String(body.added_by ?? '').trim().slice(0, 100) || null;
    const [result] = await connection.execute(
      `INSERT INTO ${TABLE}
       (title, question_paper_url, answer_key_url, scheduled, selected_branch, added_by,
        isClose, isScholorshipTest, isOpen, queation_count)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 1, ?, ?)`,
      [
        title,
        questionPaperUrl,
        answerKeyUrl,
        scheduled.value ?? null,
        addedBy,
        parseBool(body.isClose) ? 1 : 0,
        parseBool(body.isOpen) ? 1 : 0,
        count.value,
      ],
    );
    return response(201, {
      message: 'Scholarship test created',
      test_id: result.insertId,
      question_paper_url: questionPaperUrl,
      answer_key_url: answerKeyUrl,
    });
  } catch (error) {
    console.error('createTest:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) connection.release();
  }
};

const updateTest = async (body) => {
  const testId = parseTestId(body.test_id);
  if (!testId) return response(400, { message: 'test_id is required' });

  const fields = ['selected_branch = NULL'];
  const params = [];
  if (body.title !== undefined) {
    const title = String(body.title ?? '').trim();
    if (!title) return response(400, { message: 'title cannot be empty' });
    fields.push('title = ?');
    params.push(title);
  }
  if (body.question_paper_url !== undefined) {
    fields.push('question_paper_url = ?');
    params.push(String(body.question_paper_url ?? '').trim() || null);
  }
  if (body.answer_key_url !== undefined) {
    fields.push('answer_key_url = ?');
    params.push(String(body.answer_key_url ?? '').trim() || null);
  }
  const count = parseQuestionCount(body);
  if (count.error) return response(400, { message: count.error });
  if (count.value !== undefined) {
    fields.push('queation_count = ?');
    params.push(count.value);
  }
  const scheduled = parseDate(body.scheduled);
  if (scheduled.error) return response(400, { message: scheduled.error });
  if (scheduled.value !== undefined) {
    fields.push('scheduled = ?');
    params.push(scheduled.value);
  }
  for (const column of BOOL_COLUMNS) {
    if (body[column] !== undefined) {
      fields.push(`${column} = ?`);
      params.push(parseBool(body[column]) ? 1 : 0);
    }
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [existing] = await connection.execute(
      `SELECT test_id FROM ${TABLE} WHERE test_id = ? LIMIT 1`,
      [testId],
    );
    if (!existing.length) return response(404, { message: 'Test not found' });
    params.push(testId);
    await connection.execute(
      `UPDATE ${TABLE} SET ${fields.join(', ')} WHERE test_id = ?`,
      params,
    );
    return response(200, { message: 'Scholarship test updated', test_id: testId });
  } catch (error) {
    console.error('updateTest:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) connection.release();
  }
};

const deleteObjectIfOwned = async (url) => {
  const object = parseOurS3Url(url);
  if (!object) return;
  try {
    await s3.deleteObject({ Bucket: object.bucket, Key: object.key }).promise();
  } catch (error) {
    console.warn('S3 object delete failed:', error.message);
  }
};

const deleteTest = async (query, body) => {
  const testId = parseTestId(body?.test_id ?? query?.test_id);
  if (!testId) return response(400, { message: 'test_id is required' });
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [rows] = await connection.execute(
      `SELECT question_paper_url, answer_key_url FROM ${TABLE} WHERE test_id = ? LIMIT 1`,
      [testId],
    );
    if (!rows.length) return response(404, { message: 'Test not found' });
    await deleteObjectIfOwned(rows[0].question_paper_url);
    await deleteObjectIfOwned(rows[0].answer_key_url);
    await connection.execute(`DELETE FROM ${TABLE} WHERE test_id = ?`, [testId]);
    return response(200, { message: 'Scholarship test deleted', test_id: testId });
  } catch (error) {
    console.error('deleteTest:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) connection.release();
  }
};

export const handler = async (event) => {
  const method = event?.httpMethod || event?.requestContext?.http?.method || 'GET';
  if (method === 'OPTIONS') return response(200, { ok: true });
  const query = event?.queryStringParameters || {};

  if (method === 'GET') return listTests(query);
  const body = parseBody(event);
  if (body === null) return response(400, { message: 'Invalid JSON body' });
  if (method === 'POST' && body.action === 'presign_upload') return presignUpload(body);
  if (method === 'POST') return createTest(body);
  if (method === 'PUT') return updateTest(body);
  if (method === 'DELETE') return deleteTest(query, body);
  return response(405, { message: 'Method not allowed' });
};
