/**
 * Public parent login — same pattern as crmAuth.js (no CRM JWT).
 * API path: /parentAuth
 */
import { pool } from './db.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,GET,POST',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'parent_credentials';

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

const parseBody = (raw) => {
  try {
    if (raw == null || raw === '') return {};
    if (typeof raw === 'string') return JSON.parse(raw);
    return raw && typeof raw === 'object' ? raw : {};
  } catch (_) {
    return null;
  }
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

const login = async (rawBody) => {
  const data = parseBody(rawBody);
  if (!data) return response(400, { message: 'Invalid JSON body' });

  const parentsId = trimField(data.parents_id ?? data.login ?? data.parent_id, 30);
  const password = trimField(data.password, 30);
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
  } catch (error) {
    console.error('Parent login failed:', error);
    return response(500, { message: 'Unable to sign in right now' });
  } finally {
    if (connection) connection.release();
  }
};

/** Parent portal attendance (public, verifies parents_id + password). */
const childAttendance = async (rawBody) => {
  const data = parseBody(rawBody);
  if (!data) return response(400, { message: 'Invalid JSON body' });

  const parentsId = trimField(data.parents_id ?? data.login, 30);
  const password = trimField(data.password, 30);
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
  } catch (error) {
    console.error('Parent attendance failed:', error);
    return response(500, { message: 'Unable to load attendance right now' });
  } finally {
    if (connection) connection.release();
  }
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  if (event.httpMethod !== 'POST') return response(405, { message: 'Method Not Allowed' });

  let body = event.body;
  if (event.isBase64Encoded && typeof body === 'string') {
    try {
      body = Buffer.from(body, 'base64').toString('utf8');
    } catch (_) {}
  }

  const parsed = parseBody(body) || {};
  const action = String(parsed.action || '').trim().toLowerCase();
  if (action === 'child_attendance' || action === 'portal_attendance') {
    return childAttendance(body);
  }
  // Default: login (same idea as crmAuth — POST body only)
  return login(body);
};
