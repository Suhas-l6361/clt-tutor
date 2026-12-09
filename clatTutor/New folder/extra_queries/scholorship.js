/**
 * Scholarship test registrations — Lambda handler + schema.
 * API path: /scholorship (extra_quries service)
 *
 * CREATE TABLE scholorship_test (
 *   id INT PRIMARY KEY AUTO_INCREMENT,
 *   name VARCHAR(100),
 *   city VARCHAR(100),
 *   phone BIGINT,
 *   class VARCHAR(100),
 *   other_class VARCHAR(100),
 *   responded_message VARCHAR(100),
 *   created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
 * );
 *
 *   POST — create registration (public)
 *   GET  — list / filter (?id=&phone=) for CRM
 *   PUT  — update responded_message by id (CRM)
 */
import { pool } from './db.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'scholorship_test';
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;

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
  } catch (_) {
    return null;
  }
};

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

const normalizeIndianMobile = (value) => {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
};

const parsePhone = (value) => {
  const digits = normalizeIndianMobile(value);
  if (!INDIAN_MOBILE_RE.test(digits)) return null;
  return Number(digits);
};

const ensureColumn = async (connection, columnName, ddl) => {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [TABLE_NAME, columnName],
  );
  if (Number(rows[0]?.cnt) > 0) return;
  await connection.execute(`ALTER TABLE ${TABLE_NAME} ADD COLUMN ${ddl}`);
};

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      name VARCHAR(100),
      city VARCHAR(100),
      phone BIGINT,
      \`class\` VARCHAR(100),
      other_class VARCHAR(100),
      responded_message VARCHAR(100),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await ensureColumn(connection, 'city', 'city VARCHAR(100)');
  await ensureColumn(connection, 'phone', 'phone BIGINT');
  await ensureColumn(connection, 'class', '`class` VARCHAR(100)');
  await ensureColumn(connection, 'other_class', 'other_class VARCHAR(100)');
  await ensureColumn(connection, 'responded_message', 'responded_message VARCHAR(100)');
  await ensureColumn(connection, 'created_at', 'created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
};

const mapRow = (row) => ({
  id: row.id,
  name: row.name || '',
  city: row.city || '',
  phone: row.phone,
  class: row.class || '',
  other_class: row.other_class || '',
  responded_message: row.responded_message || '',
  created_at: row.created_at,
});

const SELECT_COLS =
  'id, name, city, phone, `class`, other_class, responded_message, created_at';

const listScholorship = async (qs) => {
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const id = parseId(qs?.id);
    const phoneDigits = qs?.phone != null ? normalizeIndianMobile(qs.phone) : '';
    let sql = `SELECT ${SELECT_COLS} FROM ${TABLE_NAME} WHERE 1=1`;
    const params = [];
    if (id) {
      sql += ' AND id = ?';
      params.push(id);
    }
    if (phoneDigits) {
      sql += ' AND phone = ?';
      params.push(Number(phoneDigits));
    }
    sql += ' ORDER BY created_at DESC, id DESC';
    const [rows] = await connection.execute(sql, params);
    const mapped = rows.map(mapRow);
    if (id) {
      if (!mapped.length) return response(404, { message: 'Record not found' });
      return response(200, mapped[0]);
    }
    return response(200, mapped);
  } catch (error) {
    console.error('listScholorship:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

const createScholorship = async (body) => {
  let connection;
  try {
    if (body.website || body._hp || body.url) {
      return response(400, { message: 'Invalid submission' });
    }

    const name = trimField(body.name, 100);
    const city = trimField(body.city, 100);
    const phone = parsePhone(body.phone ?? body.phone_number ?? body.phoneNumber);
    const studentClass = trimField(
      body.class ?? body.studentClass ?? body.student_class,
      100,
    );
    let otherClass = trimField(
      body.other_class ?? body.otherClass ?? body.other,
      100,
    );

    if (!name) return response(400, { message: 'name is required' });
    if (!city) return response(400, { message: 'city is required' });
    if (phone == null) {
      return response(400, {
        message: 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
      });
    }
    if (!studentClass) return response(400, { message: 'class is required' });

    if (String(studentClass).toLowerCase() === 'other') {
      if (!otherClass) {
        return response(400, { message: 'Please specify your class (other_class).' });
      }
    } else {
      otherClass = null;
    }

    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME} (name, city, phone, \`class\`, other_class)
       VALUES (?, ?, ?, ?, ?)`,
      [name, city, phone, studentClass, otherClass],
    );

    return response(201, {
      message: 'Scholarship test registration submitted successfully',
      id: result.insertId,
      name,
      city,
      phone,
      class: studentClass,
      other_class: otherClass,
      responded_message: '',
    });
  } catch (error) {
    console.error('createScholorship:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

const updateScholorship = async (body) => {
  let connection;
  try {
    const id = parseId(body.id);
    if (!id) return response(400, { message: 'id is required' });

    const hasMessage =
      body.responded_message !== undefined ||
      body.respondedMessage !== undefined ||
      body.response_message !== undefined ||
      body.responseMessage !== undefined;

    if (!hasMessage) {
      return response(400, { message: 'responded_message is required' });
    }

    const message = trimField(
      body.responded_message ??
        body.respondedMessage ??
        body.response_message ??
        body.responseMessage,
      100,
    );

    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [existing] = await connection.execute(
      `SELECT id FROM ${TABLE_NAME} WHERE id = ?`,
      [id],
    );
    if (!existing.length) return response(404, { message: 'Record not found' });

    await connection.execute(
      `UPDATE ${TABLE_NAME} SET responded_message = ? WHERE id = ?`,
      [message, id],
    );

    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLS} FROM ${TABLE_NAME} WHERE id = ?`,
      [id],
    );
    return response(200, {
      message: 'Response saved',
      ...mapRow(rows[0]),
    });
  } catch (error) {
    console.error('updateScholorship:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

export const handler = async (event) => {
  if (event?.httpMethod === 'OPTIONS' || event?.requestContext?.http?.method === 'OPTIONS') {
    return response(200, { ok: true });
  }

  const method = event?.httpMethod || event?.requestContext?.http?.method || 'GET';
  const qs = event?.queryStringParameters || {};

  try {
    if (method === 'GET') return await listScholorship(qs);

    const body = parseBody(event);
    if (body == null) return response(400, { message: 'Invalid JSON body' });

    if (method === 'POST') return await createScholorship(body);
    if (method === 'PUT') return await updateScholorship(body);
    return response(405, { message: 'Method not allowed' });
  } catch (error) {
    return response(500, { message: error?.message || 'Internal Server Error' });
  }
};
