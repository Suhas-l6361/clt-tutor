/**
 * Class schedule — Lambda handler + schema.
 * API path: /scheduleClass (extra_quries service)
 * File: scheduleClass.js (table: classSchedule)
 *
 * CREATE TABLE classSchedule (
 *   id INT PRIMARY KEY AUTO_INCREMENT,
 *   date BIGINT,
 *   month VARCHAR(30),
 *   week BIGINT,
 *   day VARCHAR(30),
 *   center VARCHAR(30),
 *   batches VARCHAR(30),
 *   targetYear VARCHAR(30),
 *   timeings VARCHAR(30),
 *   sheetYr VARCHAR(30),
 *   subject VARCHAR(30),
 *   number VARCHAR(30),
 *   faculty VARCHAR(30)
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

const TABLE_NAME = 'classSchedule';
const SELECT_COLUMNS = `
  id, date, month, week, day, center, batches, targetYear,
  timeings, sheetYr, subject, number, faculty
`;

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

const parseBigIntField = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(String(value).trim());
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
};

const timingsFrom = (source) => trimField(source?.timeings ?? source?.timings, 30);

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      date BIGINT,
      month VARCHAR(30),
      week BIGINT,
      day VARCHAR(30),
      center VARCHAR(30),
      batches VARCHAR(30),
      targetYear VARCHAR(30),
      timeings VARCHAR(30),
      sheetYr VARCHAR(30),
      subject VARCHAR(30),
      number VARCHAR(30),
      faculty VARCHAR(30)
    )
  `);
};

const mapRow = (row) => ({
  id: row.id,
  date: row.date,
  month: row.month || '',
  week: row.week,
  day: row.day || '',
  center: row.center || '',
  batches: row.batches || '',
  targetYear: row.targetYear || '',
  timeings: row.timeings || '',
  timings: row.timeings || '',
  sheetYr: row.sheetYr || '',
  subject: row.subject || '',
  number: row.number || '',
  faculty: row.faculty || '',
});

const parseBody = (event) => {
  try {
    return typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
  } catch (_) {
    return null;
  }
};

const getSchedules = async (event) => {
  const params = event.queryStringParameters || {};
  const id = parseId(params.id);
  const date = parseBigIntField(params.date);
  const month = trimField(params.month, 30);
  const week = parseBigIntField(params.week);
  const day = trimField(params.day, 30);
  const center = trimField(params.center, 30);
  const batches = trimField(params.batches, 30);
  const targetYear = trimField(params.targetYear, 30);
  const timeings = timingsFrom(params);
  const sheetYr = trimField(params.sheetYr, 30);
  const subject = trimField(params.subject, 30);
  const number = trimField(params.number, 30);
  const faculty = trimField(params.faculty, 30);

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    let sql = `SELECT ${SELECT_COLUMNS} FROM ${TABLE_NAME} WHERE 1 = 1`;
    const values = [];

    if (id != null) {
      sql += ' AND id = ?';
      values.push(id);
    }
    if (date != null) {
      sql += ' AND date = ?';
      values.push(date);
    }
    if (month) {
      sql += ' AND month = ?';
      values.push(month);
    }
    if (week != null) {
      sql += ' AND week = ?';
      values.push(week);
    }
    if (day) {
      sql += ' AND day = ?';
      values.push(day);
    }
    if (center) {
      sql += ' AND center = ?';
      values.push(center);
    }
    if (batches) {
      sql += ' AND batches = ?';
      values.push(batches);
    }
    if (targetYear) {
      sql += ' AND targetYear = ?';
      values.push(targetYear);
    }
    if (timeings) {
      sql += ' AND timeings = ?';
      values.push(timeings);
    }
    if (sheetYr) {
      sql += ' AND sheetYr = ?';
      values.push(sheetYr);
    }
    if (subject) {
      sql += ' AND subject = ?';
      values.push(subject);
    }
    if (number) {
      sql += ' AND number = ?';
      values.push(number);
    }
    if (faculty) {
      sql += ' AND faculty = ?';
      values.push(faculty);
    }

    sql += ' ORDER BY date DESC, id DESC';
    const [rows] = await connection.execute(sql, values);
    return response(200, (rows || []).map(mapRow));
  } finally {
    if (connection) connection.release();
  }
};

const createSchedule = async (event) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const date = parseBigIntField(body.date);
  const month = trimField(body.month, 30);
  const week = parseBigIntField(body.week);
  const day = trimField(body.day, 30);
  const center = trimField(body.center, 30);
  const batches = trimField(body.batches, 30);
  const targetYear = trimField(body.targetYear, 30);
  const timeings = timingsFrom(body);
  const sheetYr = trimField(body.sheetYr, 30);
  const subject = trimField(body.subject, 30);
  const number = trimField(body.number, 30);
  const faculty = trimField(body.faculty, 30);

  if (date == null) return response(400, { message: 'date is required' });
  if (!center) return response(400, { message: 'center is required' });
  if (!batches) return response(400, { message: 'batches is required' });
  if (!subject) return response(400, { message: 'subject is required' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME}
        (date, month, week, day, center, batches, targetYear, timeings, sheetYr, subject, number, faculty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [date, month, week, day, center, batches, targetYear, timeings, sheetYr, subject, number, faculty],
    );
    const insertId = result && result.insertId;
    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLUMNS} FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [insertId],
    );
    return response(201, {
      message: 'Class scheduled successfully',
      schedule: rows && rows[0] ? mapRow(rows[0]) : { id: insertId },
    });
  } finally {
    if (connection) connection.release();
  }
};

const updateSchedule = async (event) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const id = parseId(body.id ?? event.queryStringParameters?.id);
  if (id == null) return response(400, { message: 'id is required' });

  const fields = [];
  const values = [];

  if (body.date !== undefined) {
    const date = parseBigIntField(body.date);
    if (date == null) return response(400, { message: 'date cannot be empty' });
    fields.push('date = ?');
    values.push(date);
  }
  if (body.month !== undefined) {
    fields.push('month = ?');
    values.push(trimField(body.month, 30));
  }
  if (body.week !== undefined) {
    fields.push('week = ?');
    values.push(parseBigIntField(body.week));
  }
  if (body.day !== undefined) {
    fields.push('day = ?');
    values.push(trimField(body.day, 30));
  }
  if (body.center !== undefined) {
    const center = trimField(body.center, 30);
    if (!center) return response(400, { message: 'center cannot be empty' });
    fields.push('center = ?');
    values.push(center);
  }
  if (body.batches !== undefined) {
    const batches = trimField(body.batches, 30);
    if (!batches) return response(400, { message: 'batches cannot be empty' });
    fields.push('batches = ?');
    values.push(batches);
  }
  if (body.targetYear !== undefined) {
    fields.push('targetYear = ?');
    values.push(trimField(body.targetYear, 30));
  }
  if (body.timeings !== undefined || body.timings !== undefined) {
    fields.push('timeings = ?');
    values.push(timingsFrom(body));
  }
  if (body.sheetYr !== undefined) {
    fields.push('sheetYr = ?');
    values.push(trimField(body.sheetYr, 30));
  }
  if (body.subject !== undefined) {
    const subject = trimField(body.subject, 30);
    if (!subject) return response(400, { message: 'subject cannot be empty' });
    fields.push('subject = ?');
    values.push(subject);
  }
  if (body.number !== undefined) {
    fields.push('number = ?');
    values.push(trimField(body.number, 30));
  }
  if (body.faculty !== undefined) {
    fields.push('faculty = ?');
    values.push(trimField(body.faculty, 30));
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
      return response(404, { message: 'Schedule not found' });
    }

    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLUMNS} FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [id],
    );
    return response(200, {
      message: 'Class schedule updated successfully',
      schedule: rows && rows[0] ? mapRow(rows[0]) : { id },
    });
  } finally {
    if (connection) connection.release();
  }
};

const deleteSchedule = async (event) => {
  const body = parseBody(event) || {};
  const id = parseId(event.queryStringParameters?.id ?? body.id);
  if (id == null) return response(400, { message: 'id is required' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Schedule not found' });
    }
    return response(200, { message: 'Class schedule deleted successfully', id });
  } finally {
    if (connection) connection.release();
  }
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  try {
    if (event.httpMethod === 'GET') return await getSchedules(event);
    requireCrmUser(event);
    if (event.httpMethod === 'POST') return await createSchedule(event);
    if (event.httpMethod === 'PUT') return await updateSchedule(event);
    if (event.httpMethod === 'DELETE') return await deleteSchedule(event);
    return response(405, { message: 'Method Not Allowed' });
  } catch (error) {
    console.error('scheduleClass request failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Internal Server Error',
    });
  }
};
