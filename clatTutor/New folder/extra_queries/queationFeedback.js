/**
 * CRM question feedback — Lambda handler + schema.
 * API path: /queationFeedback (extra_quries service)
 * File: queationFeedback.js (table: queationFeedback)
 *
 * CREATE TABLE queationFeedback (
 *   id INT PRIMARY KEY AUTO_INCREMENT,
 *   paperCode VARCHAR(30),
 *   queationNumber BIGINT,
 *   feedBack VARCHAR(300),
 *   added_by VARCHAR(50),
 *   solved BOOL DEFAULT FALSE,
 *   createAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
 * );
 */
import { pool } from './database.js';
import { requireCrmUser } from './crmJwt.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'queationFeedback';

const response = (statusCode, body) => ({
  statusCode,
  headers: corsHeaders,
  body: JSON.stringify(body),
});

const trimField = (value, maxLen) => {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.slice(0, maxLen);
};

const parseId = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = parseInt(String(value).trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const parseQueationNumber = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return n;
};

const actorLabel = (user) => {
  const email = trimField(user?.email, 50);
  const name = trimField(user?.name, 50);
  const sub = trimField(user?.sub, 50);
  return email || name || sub || 'CRM';
};

const parseBody = (event) => {
  try {
    return typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
  } catch (_) {
    return null;
  }
};

const SELECT_COLUMNS = 'id, paperCode, queationNumber, feedBack, added_by, solved, createAt';
let schemaReady = false;

const isTransientDbError = (error) => {
  const code = String(error?.code || '');
  const errno = Number(error?.errno);
  return (
    code === 'PROTOCOL_CONNECTION_LOST' ||
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'EPIPE' ||
    code === 'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR' ||
    code === 'PROTOCOL_ENQUEUE_AFTER_QUIT' ||
    errno === 1213 ||
    errno === 1205
  );
};

/** A warm Lambda can hand back a MySQL socket the server already closed. Drop it and try once more. */
const withConnection = async (work) => {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let connection;
    let finished = false;
    try {
      connection = await pool.getConnection();
      const result = await work(connection);
      finished = true;
      connection.release();
      return result;
    } catch (error) {
      lastError = error;
      if (connection && !finished) connection.destroy();
      if (attempt === 0 && isTransientDbError(error)) continue;
      throw error;
    }
  }
  throw lastError;
};

const isSolvedValue = (value) => {
  if (Buffer.isBuffer(value)) return value.length > 0 && value[0] === 1;
  return value === true || value === 1 || value === '1';
};

const parseSolved = (value) => {
  if (value === true || value === 1 || value === '1' || value === 'true') return 1;
  if (value === false || value === 0 || value === '0' || value === 'false') return 0;
  return null;
};

const ensureSchema = async (connection) => {
  if (schemaReady) return;
  try {
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
        id INT PRIMARY KEY AUTO_INCREMENT,
        paperCode VARCHAR(30),
        queationNumber BIGINT,
        feedBack VARCHAR(300),
        added_by VARCHAR(50),
        solved BOOL DEFAULT FALSE,
        createAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    const [rows] = await connection.execute(
      `
        SELECT COUNT(*) AS cnt
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = ?
          AND COLUMN_NAME = 'solved'
      `,
      [TABLE_NAME],
    );
    if (Array.isArray(rows) && rows[0] && Number(rows[0].cnt) === 0) {
      await connection.execute(`ALTER TABLE ${TABLE_NAME} ADD COLUMN solved BOOL DEFAULT FALSE`);
    }
    schemaReady = true;
  } catch (error) {
    if (error?.code === 'ER_DUP_FIELDNAME' || Number(error?.errno) === 1060) {
      schemaReady = true;
      return;
    }
    throw error;
  }
};

const mapRow = (row) => ({
  id: row.id,
  paperCode: row.paperCode || '',
  queationNumber: row.queationNumber == null ? null : Number(row.queationNumber),
  feedBack: row.feedBack || '',
  added_by: row.added_by || '',
  solved: isSolvedValue(row.solved),
  createAt: row.createAt,
});

const getFeedback = async (event) => {
  const params = event.queryStringParameters || {};
  const id = parseId(params.id);
  const paperCode = trimField(params.paperCode ?? params.paper_code, 30);
  const queationNumber = parseQueationNumber(
    params.queationNumber ?? params.questionNumber ?? params.queation_number,
  );

  return withConnection(async (connection) => {
    await ensureSchema(connection);
    let sql = `
      SELECT ${SELECT_COLUMNS}
      FROM ${TABLE_NAME}
      WHERE 1 = 1
    `;
    const values = [];
    if (id != null) {
      sql += ' AND id = ?';
      values.push(id);
    }
    if (paperCode) {
      sql += ' AND paperCode = ?';
      values.push(paperCode);
    }
    if (queationNumber != null) {
      sql += ' AND queationNumber = ?';
      values.push(queationNumber);
    }
    sql += ' ORDER BY createAt DESC, id DESC';
    const [rows] = await connection.execute(sql, values);
    return response(200, (rows || []).map(mapRow));
  });
};

const createFeedback = async (event, user) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const paperCode = trimField(body.paperCode ?? body.paper_code, 30);
  const queationNumber = parseQueationNumber(
    body.queationNumber ?? body.questionNumber ?? body.queation_number,
  );
  const feedBack = trimField(body.feedBack ?? body.feedback, 300);
  if (!paperCode) return response(400, { message: 'paperCode is required' });
  if (queationNumber == null) {
    return response(400, { message: 'queationNumber must be a positive whole number' });
  }
  if (!feedBack) return response(400, { message: 'feedBack is required' });

  const addedBy = trimField(body.added_by ?? body.addedBy, 50) || (user ? actorLabel(user) : null);
  if (!addedBy) return response(400, { message: 'added_by is required' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME} (paperCode, queationNumber, feedBack, added_by)
       VALUES (?, ?, ?, ?)`,
      [paperCode, queationNumber, feedBack, addedBy],
    );
    const insertId = result && result.insertId;
    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLUMNS}
       FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [insertId],
    );
    return response(201, {
      message: 'Question feedback saved',
      feedback: rows && rows[0]
        ? mapRow(rows[0])
        : {
            id: insertId,
            paperCode,
            queationNumber,
            feedBack,
            added_by: addedBy,
            solved: false,
          },
    });
  } finally {
    if (connection) connection.release();
  }
};

const updateFeedback = async (event) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const id = parseId(body.id ?? event.queryStringParameters?.id);
  if (id == null) return response(400, { message: 'A valid feedback id is required' });

  const paperCode = trimField(body.paperCode ?? body.paper_code, 30);
  const queationNumber = parseQueationNumber(
    body.queationNumber ?? body.questionNumber ?? body.queation_number,
  );
  const feedBack = trimField(body.feedBack ?? body.feedback, 300);
  if (!paperCode) return response(400, { message: 'paperCode is required' });
  if (queationNumber == null) {
    return response(400, { message: 'queationNumber must be a positive whole number' });
  }
  if (!feedBack) return response(400, { message: 'feedBack is required' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(
      `UPDATE ${TABLE_NAME}
       SET paperCode = ?, queationNumber = ?, feedBack = ?
       WHERE id = ?`,
      [paperCode, queationNumber, feedBack, id],
    );
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Feedback not found' });
    }
    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLUMNS}
       FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [id],
    );
    return response(200, {
      message: 'Question feedback updated',
      feedback: rows && rows[0] ? mapRow(rows[0]) : null,
    });
  } finally {
    if (connection) connection.release();
  }
};

const updateSolved = async (event) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const id = parseId(body.id ?? event.queryStringParameters?.id);
  const solved = parseSolved(body.solved);
  if (id == null) return response(400, { message: 'A valid feedback id is required' });
  if (solved == null) return response(400, { message: 'solved must be true or false' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [existing] = await connection.execute(
      `SELECT id FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [id],
    );
    if (!existing || !existing.length) {
      return response(404, { message: 'Feedback not found' });
    }
    await connection.execute(`UPDATE ${TABLE_NAME} SET solved = ? WHERE id = ?`, [solved, id]);
    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLUMNS} FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [id],
    );
    return response(200, {
      message: solved ? 'Marked as solved' : 'Marked as not solved',
      feedback: rows && rows[0] ? mapRow(rows[0]) : null,
    });
  } finally {
    if (connection) connection.release();
  }
};

const deleteFeedback = async (event) => {
  const id = parseId(event.queryStringParameters?.id);
  if (id == null) return response(400, { message: 'Feedback id is required' });
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Feedback not found' });
    }
    return response(200, { message: 'Feedback deleted successfully', id });
  } finally {
    if (connection) connection.release();
  }
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  try {
    // Students submit from the online test page and do not have a CRM session.
    if (event.httpMethod === 'POST') return await createFeedback(event, null);
    const user = requireCrmUser(event);
    if (event.httpMethod === 'GET') return await getFeedback(event);
    if (event.httpMethod === 'PUT') {
      const body = parseBody(event) || {};
      const solvedOnly =
        body.solved !== undefined && body.feedBack == null && body.feedback == null;
      if (solvedOnly) return await updateSolved(event);
      return await updateFeedback(event);
    }
    if (event.httpMethod === 'DELETE') return await deleteFeedback(event);
    return response(405, { message: 'Method Not Allowed' });
  } catch (error) {
    console.error('Question feedback request failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Internal Server Error',
    });
  }
};
