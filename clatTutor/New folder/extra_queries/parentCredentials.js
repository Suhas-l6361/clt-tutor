/**
 * Parent credentials — Lambda handler + schema.
 * API path: /parentCredentials (extra_quries service)
 * File: parentCredentials.js (table: parent_credentials)
 *
 * CREATE TABLE parent_credentials (
 *   id INT AUTO_INCREMENT PRIMARY KEY,
 *   student_id VARCHAR(30),
 *   branch VARCHAR(30),
 *   parents_id VARCHAR(30),
 *   password VARCHAR(30),
 *   added_by VARCHAR(30),
 *   created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
 * );
 *
 * POST with { student_id, branch } (or action: "generate") auto-creates
 * unique crypto parents_id + password. Never reuses either for another parent.
 */
import crypto from 'crypto';
import { pool } from './db.js';
import { requireCrmUser } from './crmJwt.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'parent_credentials';
const PASSWORD_LENGTH = 10;
const ID_RANDOM_LENGTH = 10;
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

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

const actorLabel = (user) => {
  const email = trimField(user?.email, 30);
  const name = trimField(user?.name, 30);
  const sub = trimField(user?.sub, 30);
  return email || name || sub || 'CRM';
};

const randomFromAlphabet = (length) => {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += PASSWORD_ALPHABET[bytes[i] % PASSWORD_ALPHABET.length];
  }
  return out;
};

/** Prefer P-{student_id}; fall back to crypto code if too long / taken. */
const buildPreferredParentsId = (studentId) => {
  const preferred = `P-${studentId}`;
  if (preferred.length <= 30) return preferred;
  return `PR${randomFromAlphabet(ID_RANDOM_LENGTH)}`.slice(0, 30);
};

const generateUniqueParentsId = async (connection, studentId) => {
  for (let attempt = 0; attempt < 40; attempt++) {
    const candidate =
      attempt === 0
        ? buildPreferredParentsId(studentId)
        : `PR${randomFromAlphabet(ID_RANDOM_LENGTH)}`.slice(0, 30);
    const [rows] = await connection.execute(
      `SELECT id FROM ${TABLE_NAME} WHERE parents_id = ? LIMIT 1`,
      [candidate],
    );
    if (!Array.isArray(rows) || !rows.length) return candidate;
  }
  throw Object.assign(new Error('Unable to generate a unique parents_id'), { statusCode: 500 });
};

const generateUniquePassword = async (connection) => {
  for (let attempt = 0; attempt < 40; attempt++) {
    const candidate = randomFromAlphabet(PASSWORD_LENGTH);
    const [rows] = await connection.execute(
      `SELECT id FROM ${TABLE_NAME} WHERE password = ? LIMIT 1`,
      [candidate],
    );
    if (!Array.isArray(rows) || !rows.length) return candidate;
  }
  throw Object.assign(new Error('Unable to generate a unique password'), { statusCode: 500 });
};

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INT AUTO_INCREMENT PRIMARY KEY,
      student_id VARCHAR(30),
      branch VARCHAR(30),
      parents_id VARCHAR(30),
      password VARCHAR(30),
      added_by VARCHAR(30),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
};

const mapRow = (row) => ({
  id: row.id,
  student_id: row.student_id || '',
  branch: row.branch || '',
  parents_id: row.parents_id || '',
  password: row.password || '',
  added_by: row.added_by || '',
  created_at: row.created_at,
});

const parseBody = (event) => {
  try {
    if (event.body == null || event.body === '') return {};
    let raw = event.body;
    if (event.isBase64Encoded && typeof raw === 'string') {
      raw = Buffer.from(raw, 'base64').toString('utf8');
    }
    if (typeof raw === 'string') return JSON.parse(raw || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (_) {
    return null;
  }
};

const hasBearer = (event) => {
  const headers = event?.headers || {};
  const auth = headers.Authorization || headers.authorization || '';
  return /^Bearer\s+\S+/i.test(String(auth));
};

const resolveAction = (event, body) => {
  const fromQuery = event.queryStringParameters?.action;
  const fromBody = body && body.action;
  const raw = fromQuery != null && String(fromQuery).trim() !== '' ? fromQuery : fromBody;
  return raw != null ? String(raw).trim().toLowerCase() : '';
};

const httpMethodOf = (event) =>
  String(
    event?.httpMethod ||
      event?.requestContext?.http?.method ||
      event?.requestContext?.httpMethod ||
      '',
  ).toUpperCase();

const getParentCredentials = async (event, body = {}) => {
  const params = event.queryStringParameters || {};
  const id = parseId(params.id ?? body.id);
  const studentId = trimField(params.student_id ?? body.student_id, 30);
  const branch = trimField(params.branch ?? body.branch, 30);
  const parentsId = trimField(params.parents_id ?? body.parents_id, 30);

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    let sql = `
      SELECT id, student_id, branch, parents_id, password, added_by, created_at
      FROM ${TABLE_NAME}
      WHERE 1 = 1
    `;
    const values = [];
    if (id != null) {
      sql += ' AND id = ?';
      values.push(id);
    }
    if (studentId) {
      sql += ' AND student_id = ?';
      values.push(studentId);
    }
    if (branch) {
      sql += ' AND branch = ?';
      values.push(branch);
    }
    if (parentsId) {
      sql += ' AND parents_id = ?';
      values.push(parentsId);
    }
    sql += ' ORDER BY created_at DESC, id DESC';

    const [rows] = await connection.execute(sql, values);
    return response(200, (rows || []).map(mapRow));
  } finally {
    if (connection) connection.release();
  }
};

const createParentCredential = async (event, user) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const studentId = trimField(body.student_id, 30);
  const branch = trimField(body.branch, 30);
  const addedBy = trimField(body.added_by, 30) || actorLabel(user);
  const autoGenerate =
    body.action === 'generate' ||
    body.auto_generate === true ||
    (!trimField(body.parents_id, 30) && !trimField(body.password, 30));

  if (!studentId) return response(400, { message: 'student_id is required' });
  if (!branch) return response(400, { message: 'branch is required' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [dupStudent] = await connection.execute(
      `SELECT id FROM ${TABLE_NAME} WHERE student_id = ? LIMIT 1`,
      [studentId],
    );
    if (Array.isArray(dupStudent) && dupStudent.length) {
      return response(409, { message: 'Parent credentials already exist for this student_id' });
    }

    let parentsId;
    let password;

    if (autoGenerate) {
      parentsId = await generateUniqueParentsId(connection, studentId);
      password = await generateUniquePassword(connection);
    } else {
      parentsId = trimField(body.parents_id, 30);
      password = trimField(body.password, 30);
      if (!parentsId) return response(400, { message: 'parents_id is required' });
      if (!password) return response(400, { message: 'password is required' });

      const [dupParents] = await connection.execute(
        `SELECT id FROM ${TABLE_NAME} WHERE parents_id = ? LIMIT 1`,
        [parentsId],
      );
      if (Array.isArray(dupParents) && dupParents.length) {
        return response(409, { message: 'This parents_id already exists' });
      }

      const [dupPassword] = await connection.execute(
        `SELECT id FROM ${TABLE_NAME} WHERE password = ? LIMIT 1`,
        [password],
      );
      if (Array.isArray(dupPassword) && dupPassword.length) {
        return response(409, { message: 'This password already exists for another parent' });
      }
    }

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME}
        (student_id, branch, parents_id, password, added_by)
       VALUES (?, ?, ?, ?, ?)`,
      [studentId, branch, parentsId, password, addedBy],
    );
    const insertId = result && result.insertId;
    const [rows] = await connection.execute(
      `SELECT id, student_id, branch, parents_id, password, added_by, created_at
       FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [insertId],
    );
    return response(201, {
      message: 'Parent credentials created successfully',
      credential: rows && rows[0] ? mapRow(rows[0]) : {
        id: insertId,
        student_id: studentId,
        branch,
        parents_id: parentsId,
        password,
        added_by: addedBy,
      },
    });
  } finally {
    if (connection) connection.release();
  }
};

const updateParentCredential = async (event) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const id = parseId(body.id ?? event.queryStringParameters?.id);
  if (id == null) return response(400, { message: 'id is required' });

  const fields = [];
  const values = [];

  if (body.student_id !== undefined) {
    const studentId = trimField(body.student_id, 30);
    if (!studentId) return response(400, { message: 'student_id cannot be empty' });
    fields.push('student_id = ?');
    values.push(studentId);
  }
  if (body.branch !== undefined) {
    const branch = trimField(body.branch, 30);
    if (!branch) return response(400, { message: 'branch cannot be empty' });
    fields.push('branch = ?');
    values.push(branch);
  }
  if (body.parents_id !== undefined) {
    const parentsId = trimField(body.parents_id, 30);
    if (!parentsId) return response(400, { message: 'parents_id cannot be empty' });
    fields.push('parents_id = ?');
    values.push(parentsId);
  }
  if (body.password !== undefined) {
    const password = trimField(body.password, 30);
    if (!password) return response(400, { message: 'password cannot be empty' });
    fields.push('password = ?');
    values.push(password);
  }
  if (body.added_by !== undefined) {
    fields.push('added_by = ?');
    values.push(trimField(body.added_by, 30));
  }

  if (!fields.length) {
    return response(400, { message: 'No fields to update' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    if (body.parents_id !== undefined) {
      const parentsId = trimField(body.parents_id, 30);
      const [dupParents] = await connection.execute(
        `SELECT id FROM ${TABLE_NAME} WHERE parents_id = ? AND id <> ? LIMIT 1`,
        [parentsId, id],
      );
      if (Array.isArray(dupParents) && dupParents.length) {
        return response(409, { message: 'This parents_id already exists' });
      }
    }

    if (body.password !== undefined) {
      const password = trimField(body.password, 30);
      const [dupPassword] = await connection.execute(
        `SELECT id FROM ${TABLE_NAME} WHERE password = ? AND id <> ? LIMIT 1`,
        [password, id],
      );
      if (Array.isArray(dupPassword) && dupPassword.length) {
        return response(409, { message: 'This password already exists for another parent' });
      }
    }

    if (body.student_id !== undefined) {
      const studentId = trimField(body.student_id, 30);
      const [dupStudent] = await connection.execute(
        `SELECT id FROM ${TABLE_NAME} WHERE student_id = ? AND id <> ? LIMIT 1`,
        [studentId, id],
      );
      if (Array.isArray(dupStudent) && dupStudent.length) {
        return response(409, { message: 'Parent credentials already exist for this student_id' });
      }
    }

    values.push(id);
    const [result] = await connection.execute(
      `UPDATE ${TABLE_NAME} SET ${fields.join(', ')} WHERE id = ?`,
      values,
    );
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Parent credentials not found' });
    }

    const [rows] = await connection.execute(
      `SELECT id, student_id, branch, parents_id, password, added_by, created_at
       FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [id],
    );
    return response(200, {
      message: 'Parent credentials updated successfully',
      credential: rows && rows[0] ? mapRow(rows[0]) : { id },
    });
  } finally {
    if (connection) connection.release();
  }
};

const deleteParentCredential = async (event) => {
  const id = parseId(event.queryStringParameters?.id);
  if (id == null) return response(400, { message: 'id is required' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Parent credentials not found' });
    }
    return response(200, { message: 'Parent credentials deleted successfully', id });
  } finally {
    if (connection) connection.release();
  }
};

const fetchStudentProfile = async (connection, studentId) => {
  try {
    const [rows] = await connection.execute(
      `SELECT student_id, name, email, phone, branch, batch, img_url, targetYear, isDrop
       FROM student_general_info
       WHERE student_id = ?
       LIMIT 1`,
      [studentId],
    );
    if (Array.isArray(rows) && rows[0]) {
      const s = rows[0];
      return {
        student_id: String(s.student_id),
        name: s.name || 'Student',
        email: s.email || '',
        phone: s.phone != null ? String(s.phone) : '',
        branch: s.branch || '',
        batch: s.batch || '',
        img_url: s.img_url || null,
        targetYear: s.targetYear || null,
        isDrop: !!s.isDrop,
      };
    }
  } catch (err) {
    console.warn('student_general_info lookup skipped:', err.message);
  }
  return {
    student_id: String(studentId),
    name: 'Student',
    email: '',
    phone: '',
    branch: '',
    batch: '',
    img_url: null,
    targetYear: null,
    isDrop: false,
  };
};

const loginParent = async (event) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const parentsId = trimField(body.parents_id ?? body.login ?? body.parent_id, 30);
  const password = trimField(body.password, 30);
  if (!parentsId || !password) {
    return response(400, { message: 'Parent ID and password are required' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [rows] = await connection.execute(
      `SELECT id, student_id, branch, parents_id, added_by, created_at
       FROM ${TABLE_NAME}
       WHERE parents_id = ? AND password = ?
       LIMIT 1`,
      [parentsId, password],
    );
    if (!Array.isArray(rows) || !rows.length) {
      return response(401, { message: 'Invalid Parent ID or password' });
    }

    const cred = rows[0];
    const student = await fetchStudentProfile(connection, cred.student_id);
    if (student.isDrop) {
      return response(403, {
        message: 'This student enrollment has been dropped. Please contact the institute.',
      });
    }

    return response(200, {
      message: 'Login successful',
      parent: {
        id: cred.id,
        parents_id: cred.parents_id,
        student_id: String(cred.student_id),
        branch: cred.branch || student.branch || '',
        name: student.name ? `Parent of ${student.name}` : 'Parent',
        student_name: student.name,
        student_email: student.email,
        student_phone: student.phone,
        student_batch: student.batch,
        student_img: student.img_url,
        targetYear: student.targetYear,
      },
      student,
    });
  } finally {
    if (connection) connection.release();
  }
};

/** Parent portal: attendance for linked student (verify parents_id + password). */
const getChildAttendance = async (event) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const parentsId = trimField(body.parents_id ?? body.login, 30);
  const password = trimField(body.password, 30);
  if (!parentsId || !password) {
    return response(400, { message: 'Parent ID and password are required' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [credRows] = await connection.execute(
      `SELECT student_id, branch FROM ${TABLE_NAME}
       WHERE parents_id = ? AND password = ? LIMIT 1`,
      [parentsId, password],
    );
    if (!Array.isArray(credRows) || !credRows.length) {
      return response(401, { message: 'Invalid Parent ID or password' });
    }

    const studentId = String(credRows[0].student_id);
    let attendance = [];
    try {
      const [attRows] = await connection.execute(
        `SELECT id, batch, branch, target_year, attendance_date, student_id, name,
                status, added_by, created_at
         FROM attendance
         WHERE student_id = ?
         ORDER BY attendance_date DESC, id DESC
         LIMIT 500`,
        [studentId],
      );
      attendance = Array.isArray(attRows) ? attRows : [];
    } catch (err) {
      console.warn('attendance lookup failed:', err.message);
    }

    const student = await fetchStudentProfile(connection, studentId);
    return response(200, {
      student_id: studentId,
      student,
      attendance,
    });
  } finally {
    if (connection) connection.release();
  }
};

export const handler = async (event) => {
  const method = httpMethodOf(event);
  if (method === 'OPTIONS') return response(200, { message: 'CORS OK' });
  try {
    const body = parseBody(event) || {};
    const action = resolveAction(event, body);

    // Public parent routes — never require CRM JWT
    if (method === 'POST') {
      const isPublicLogin =
        action === 'login' ||
        (!hasBearer(event) &&
          !action &&
          (body.parents_id || body.parent_id || body.login) &&
          body.password &&
          !body.student_id &&
          body.auto_generate !== true &&
          body.action !== 'generate');
      if (isPublicLogin || action === 'login') {
        return await loginParent(event);
      }
      if (action === 'child_attendance' || action === 'portal_attendance') {
        return await getChildAttendance(event);
      }
    }

    const user = requireCrmUser(event);
    if (method === 'GET' || action === 'list' || action === 'history') {
      return await getParentCredentials(event, body);
    }
    if (method === 'POST') return await createParentCredential(event, user);
    if (method === 'PUT') return await updateParentCredential(event);
    if (method === 'DELETE') return await deleteParentCredential(event);
    return response(405, { message: 'Method Not Allowed' });
  } catch (error) {
    console.error('parentCredentials request failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Internal Server Error',
    });
  }
};
