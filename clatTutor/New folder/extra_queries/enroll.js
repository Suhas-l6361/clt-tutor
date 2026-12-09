/**
 * Public / CRM enroll leads — Lambda handler + schema.
 * API path: /enroll (extra_quries service)
 *
 * CREATE TABLE enroll (
 *   id INT PRIMARY KEY AUTO_INCREMENT,
 *   name VARCHAR(100),
 *   phone_number BIGINT,
 *   grade VARCHAR(100),
 *   targetYear VARCHAR(10),
 *   known_by VARCHAR(100),
 *   center VARCHAR(100),
 *   school_name VARCHAR(100),
 *   other VARCHAR(100),
 *   isResponded BOOLEAN DEFAULT FALSE,
 *   responseMessage VARCHAR(100),
 *   created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
 * );
 *
 *   POST   — create enrollment lead (public)
 *   GET    — list / filter (?id=&phone_number=)  (public read for CRM screens)
 *   PUT    — update by id (CRM: isResponded / responseMessage)
 *   DELETE — delete by id
 */
import { pool } from './db.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'enroll';
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
const ALLOWED_CENTERS = {
  Malleshwaram: true,
  Jayanagara: true,
  Yelahanka: true,
  Online: true,
};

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

const parseCenter = (value) => {
  const c = trimField(value, 100);
  if (!c || !ALLOWED_CENTERS[c]) return null;
  return c;
};

const parseResponded = (value) => {
  if (value === true || value === 1 || value === '1' || value === 'true') return 1;
  if (value === false || value === 0 || value === '0' || value === 'false') return 0;
  return null;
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
      phone_number BIGINT,
      grade VARCHAR(100),
      targetYear VARCHAR(10),
      known_by VARCHAR(100),
      center VARCHAR(100),
      isResponded BOOLEAN DEFAULT FALSE,
      responseMessage VARCHAR(100),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await ensureColumn(connection, 'center', 'center VARCHAR(100)');
  await ensureColumn(connection, 'school_name', 'school_name VARCHAR(100)');
  await ensureColumn(connection, 'other', 'other VARCHAR(100)');
  await ensureColumn(connection, 'isResponded', 'isResponded BOOLEAN DEFAULT FALSE');
  await ensureColumn(connection, 'responseMessage', 'responseMessage VARCHAR(100)');
};

const mapRow = (row) => {
  const responded = !!(row.isResponded === true || row.isResponded === 1 || row.isResponded === '1');
  const responseMsg = row.responseMessage || '';
  return {
    id: row.id,
    name: row.name || '',
    phone_number: row.phone_number,
    grade: row.grade || '',
    targetYear: row.targetYear || '',
    known_by: row.known_by || '',
    center: row.center || '',
    school_name: row.school_name || '',
    other: row.other || '',
    isResponded: responded ? 1 : 0,
    responseMessage: responseMsg,
    response_message: responseMsg,
    created_at: row.created_at,
  };
};

const SELECT_COLS =
  'id, name, phone_number, grade, targetYear, known_by, center, school_name, other, isResponded, responseMessage, created_at';

const listEnroll = async (qs) => {
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const id = parseId(qs?.id);
    const phone = qs?.phone_number != null ? normalizeIndianMobile(qs.phone_number) : '';
    let sql = `SELECT ${SELECT_COLS} FROM ${TABLE_NAME} WHERE 1=1`;
    const params = [];
    if (id) {
      sql += ' AND id = ?';
      params.push(id);
    }
    if (phone) {
      sql += ' AND phone_number = ?';
      params.push(Number(phone));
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
    console.error('listEnroll:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

const createEnroll = async (body) => {
  let connection;
  try {
    if (body.website || body._hp || body.url) {
      return response(400, { message: 'Invalid submission' });
    }

    const name = trimField(body.name, 100);
    const phoneNumber = parsePhone(body.phone_number ?? body.phoneNumber ?? body.phone);
    const grade = trimField(body.grade, 100);
    const targetYear = trimField(body.targetYear ?? body.target_year, 10);
    const knownBy = trimField(body.known_by ?? body.knownBy ?? body.how_know, 100);
    const center = parseCenter(body.center ?? body.branch);
    const schoolName = trimField(body.school_name ?? body.schoolName ?? body.school, 100);
    let otherDetail = trimField(body.other ?? body.other_detail ?? body.otherDetail, 100);

    if (!name) return response(400, { message: 'name is required' });
    if (phoneNumber == null) {
      return response(400, {
        message: 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
      });
    }
    if (!grade) return response(400, { message: 'grade is required' });
    if (!targetYear) return response(400, { message: 'targetYear is required' });
    if (!center) {
      return response(400, {
        message: 'center is required (Malleshwaram, Jayanagara, Yelahanka, or Online).',
      });
    }
    if (!schoolName) return response(400, { message: 'school_name is required' });
    if (!knownBy) return response(400, { message: 'known_by is required' });
    if (String(knownBy).toLowerCase() === 'other') {
      if (!otherDetail) {
        return response(400, { message: 'Please specify how you heard about us (other).' });
      }
    } else {
      otherDetail = null;
    }

    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [dup] = await connection.execute(
      `SELECT id FROM ${TABLE_NAME} WHERE phone_number = ? ORDER BY id DESC LIMIT 1`,
      [phoneNumber],
    );
    if (dup.length) {
      return response(409, {
        message: 'This phone number is already enrolled / registered.',
        alreadyRegistered: true,
        id: dup[0].id,
      });
    }

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME}
        (name, phone_number, grade, targetYear, known_by, center, school_name, other, isResponded)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, FALSE)`,
      [name, phoneNumber, grade, targetYear, knownBy, center, schoolName, otherDetail],
    );

    return response(201, {
      message: 'Enrollment submitted successfully',
      id: result.insertId,
      name,
      phone_number: phoneNumber,
      grade,
      targetYear,
      known_by: knownBy,
      center,
      school_name: schoolName,
      other: otherDetail,
      isResponded: 0,
    });
  } catch (error) {
    console.error('createEnroll:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

const updateEnroll = async (body) => {
  let connection;
  try {
    const id = parseId(body.id);
    if (!id) return response(400, { message: 'id is required' });

    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [existing] = await connection.execute(`SELECT id FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!existing.length) return response(404, { message: 'Record not found' });

    const fields = [];
    const params = [];

    if (body.name !== undefined) {
      const name = trimField(body.name, 100);
      if (!name) return response(400, { message: 'name cannot be empty' });
      fields.push('name = ?');
      params.push(name);
    }
    if (body.phone_number !== undefined || body.phoneNumber !== undefined || body.phone !== undefined) {
      const phoneNumber = parsePhone(body.phone_number ?? body.phoneNumber ?? body.phone);
      if (phoneNumber == null) {
        return response(400, { message: 'Enter a valid 10-digit Indian mobile number.' });
      }
      fields.push('phone_number = ?');
      params.push(phoneNumber);
    }
    if (body.grade !== undefined) {
      fields.push('grade = ?');
      params.push(trimField(body.grade, 100));
    }
    if (body.targetYear !== undefined || body.target_year !== undefined) {
      fields.push('targetYear = ?');
      params.push(trimField(body.targetYear ?? body.target_year, 10));
    }
    if (body.known_by !== undefined || body.knownBy !== undefined) {
      fields.push('known_by = ?');
      params.push(trimField(body.known_by ?? body.knownBy, 100));
    }
    if (body.center !== undefined || body.branch !== undefined) {
      const center = parseCenter(body.center ?? body.branch);
      if (!center) {
        return response(400, {
          message: 'center must be Malleshwaram, Jayanagara, Yelahanka, or Online.',
        });
      }
      fields.push('center = ?');
      params.push(center);
    }
    if (
      body.school_name !== undefined ||
      body.schoolName !== undefined ||
      body.school !== undefined
    ) {
      const schoolName = trimField(body.school_name ?? body.schoolName ?? body.school, 100);
      if (!schoolName) return response(400, { message: 'school_name cannot be empty' });
      fields.push('school_name = ?');
      params.push(schoolName);
    }
    if (
      body.other !== undefined ||
      body.other_detail !== undefined ||
      body.otherDetail !== undefined
    ) {
      fields.push('other = ?');
      params.push(trimField(body.other ?? body.other_detail ?? body.otherDetail, 100));
    }
    if (body.isResponded !== undefined) {
      const responded = parseResponded(body.isResponded);
      if (responded == null) return response(400, { message: 'isResponded must be true/false' });
      fields.push('isResponded = ?');
      params.push(responded);
    }
    if (body.responseMessage !== undefined || body.response_message !== undefined) {
      const msg = trimField(body.responseMessage ?? body.response_message, 100);
      fields.push('responseMessage = ?');
      params.push(msg);
    }

    if (!fields.length) return response(400, { message: 'No fields to update' });
    params.push(id);
    await connection.execute(`UPDATE ${TABLE_NAME} SET ${fields.join(', ')} WHERE id = ?`, params);

    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLS} FROM ${TABLE_NAME} WHERE id = ?`,
      [id],
    );
    return response(200, { message: 'Enrollment updated', ...mapRow(rows[0]) });
  } catch (error) {
    console.error('updateEnroll:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

const deleteEnroll = async (qs, body) => {
  let connection;
  try {
    const id = parseId(qs?.id ?? body?.id);
    if (!id) return response(400, { message: 'id is required' });
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!result.affectedRows) return response(404, { message: 'Record not found' });
    return response(200, { message: 'Enrollment deleted', id });
  } catch (error) {
    console.error('deleteEnroll:', error);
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
    if (method === 'GET') return await listEnroll(qs);

    const body = parseBody(event);
    if (body == null) return response(400, { message: 'Invalid JSON body' });

    if (method === 'POST') return await createEnroll(body);
    if (method === 'PUT') return await updateEnroll(body);
    if (method === 'DELETE') return await deleteEnroll(qs, body);
    return response(405, { message: 'Method not allowed' });
  } catch (error) {
    return response(500, { message: error?.message || 'Internal Server Error' });
  }
};
