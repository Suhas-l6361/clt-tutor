/**
 * Assign student — Lambda handler + schema.
 * API path: /assignStudent (extra_quries service)
 * File: assignStudent.js (table: assignStudent)
 *
 * CREATE TABLE assignStudent (
 *   id INT PRIMARY KEY AUTO_INCREMENT,
 *   student_id VARCHAR(50),
 *   student_name VARCHAR(100),
 *   batch VARCHAR(100),
 *   branch VARCHAR(100),
 *   added_by VARCHAR(100),
 *   created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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

const TABLE_NAME = 'assignStudent';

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
  const email = trimField(user?.email, 100);
  const name = trimField(user?.name, 100);
  const sub = trimField(user?.sub, 100);
  return email || name || sub || 'CRM';
};

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      student_id VARCHAR(50),
      student_name VARCHAR(100),
      batch VARCHAR(100),
      branch VARCHAR(100),
      added_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
};

const mapRow = (row) => ({
  id: row.id,
  student_id: row.student_id || '',
  student_name: row.student_name || '',
  batch: row.batch || '',
  branch: row.branch || '',
  added_by: row.added_by || '',
  created_at: row.created_at,
});

const parseBody = (event) => {
  try {
    return typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
  } catch (_) {
    return null;
  }
};

const getAssignments = async (event) => {
  const params = event.queryStringParameters || {};
  const id = parseId(params.id);
  const studentId = trimField(params.student_id, 50);
  const batch = trimField(params.batch, 100);
  const branch = trimField(params.branch, 100);

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    let sql = `
      SELECT id, student_id, student_name, batch, branch, added_by, created_at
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
    if (batch) {
      sql += ' AND batch = ?';
      values.push(batch);
    }
    if (branch) {
      sql += ' AND branch = ?';
      values.push(branch);
    }
    sql += ' ORDER BY created_at DESC, id DESC';

    const [rows] = await connection.execute(sql, values);
    return response(200, (rows || []).map(mapRow));
  } finally {
    if (connection) connection.release();
  }
};

const createAssignment = async (event, user) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const studentId = trimField(body.student_id, 50);
  const studentName = trimField(body.student_name, 100);
  const batch = trimField(body.batch, 100);
  const branch = trimField(body.branch, 100);
  const addedBy = trimField(body.added_by, 100) || actorLabel(user);

  if (!studentId) return response(400, { message: 'student_id is required' });
  if (!studentName) return response(400, { message: 'student_name is required' });
  if (!batch) return response(400, { message: 'batch is required' });
  if (!branch) return response(400, { message: 'branch is required' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [dup] = await connection.execute(
      `SELECT id FROM ${TABLE_NAME}
       WHERE student_id = ? AND branch = ? AND LOWER(batch) = LOWER(?)
       LIMIT 1`,
      [studentId, branch, batch],
    );
    if (Array.isArray(dup) && dup.length) {
      return response(409, {
        message: 'This student is already assigned to that batch',
      });
    }

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME}
        (student_id, student_name, batch, branch, added_by)
       VALUES (?, ?, ?, ?, ?)`,
      [studentId, studentName, batch, branch, addedBy],
    );
    const insertId = result && result.insertId;
    const [rows] = await connection.execute(
      `SELECT id, student_id, student_name, batch, branch, added_by, created_at
       FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [insertId],
    );
    return response(201, {
      message: 'Student assigned successfully',
      assignment: rows && rows[0] ? mapRow(rows[0]) : {
        id: insertId,
        student_id: studentId,
        student_name: studentName,
        batch,
        branch,
        added_by: addedBy,
      },
    });
  } finally {
    if (connection) connection.release();
  }
};

const updateAssignment = async (event) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const id = parseId(body.id ?? event.queryStringParameters?.id);
  if (id == null) return response(400, { message: 'id is required' });

  const fields = [];
  const values = [];

  if (body.student_id !== undefined) {
    const studentId = trimField(body.student_id, 50);
    if (!studentId) return response(400, { message: 'student_id cannot be empty' });
    fields.push('student_id = ?');
    values.push(studentId);
  }
  if (body.student_name !== undefined) {
    const studentName = trimField(body.student_name, 100);
    if (!studentName) return response(400, { message: 'student_name cannot be empty' });
    fields.push('student_name = ?');
    values.push(studentName);
  }
  if (body.batch !== undefined) {
    const batch = trimField(body.batch, 100);
    if (!batch) return response(400, { message: 'batch cannot be empty' });
    fields.push('batch = ?');
    values.push(batch);
  }
  if (body.branch !== undefined) {
    const branch = trimField(body.branch, 100);
    if (!branch) return response(400, { message: 'branch cannot be empty' });
    fields.push('branch = ?');
    values.push(branch);
  }
  if (body.added_by !== undefined) {
    fields.push('added_by = ?');
    values.push(trimField(body.added_by, 100));
  }

  if (!fields.length) {
    return response(400, { message: 'No fields to update' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    values.push(id);
    const [result] = await connection.execute(
      `UPDATE ${TABLE_NAME} SET ${fields.join(', ')} WHERE id = ?`,
      values,
    );
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Assignment not found' });
    }

    const [rows] = await connection.execute(
      `SELECT id, student_id, student_name, batch, branch, added_by, created_at
       FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [id],
    );
    return response(200, {
      message: 'Assignment updated successfully',
      assignment: rows && rows[0] ? mapRow(rows[0]) : { id },
    });
  } finally {
    if (connection) connection.release();
  }
};

const deleteAssignment = async (event) => {
  const id = parseId(event.queryStringParameters?.id);
  if (id == null) return response(400, { message: 'id is required' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Assignment not found' });
    }
    return response(200, { message: 'Assignment deleted successfully', id });
  } finally {
    if (connection) connection.release();
  }
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  try {
    const user = requireCrmUser(event);
    if (event.httpMethod === 'GET') return await getAssignments(event);
    if (event.httpMethod === 'POST') return await createAssignment(event, user);
    if (event.httpMethod === 'PUT') return await updateAssignment(event);
    if (event.httpMethod === 'DELETE') return await deleteAssignment(event);
    return response(405, { message: 'Method Not Allowed' });
  } catch (error) {
    console.error('assignStudent request failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Internal Server Error',
    });
  }
};
