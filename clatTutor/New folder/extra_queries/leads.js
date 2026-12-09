/**
 * CRM leads — Lambda handler + schema.
 * API path: /leads (extra_quries service)
 *
 * CREATE TABLE leads (
 *   id INT PRIMARY KEY AUTO_INCREMENT,
 *   name VARCHAR(100),
 *   email VARCHAR(100),
 *   phone BIGINT,
 *   source VARCHAR(100),
 *   interested VARCHAR(50),
 *   stage VARCHAR(50),
 *   added_by VARCHAR(50),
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

const TABLE_NAME = 'leads';
const STAGES = new Set(['new', 'contacted', 'enrolled', 'lost']);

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

const parsePhone = (value) => {
  if (value === undefined || value === null || value === '') return null;
  let digits = String(value).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  const num = Number(digits);
  return Number.isFinite(num) ? num : null;
};

const parseId = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = parseInt(String(value).trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const actorLabel = (user) => {
  const email = trimField(user?.email, 50);
  const name = trimField(user?.name, 50);
  const sub = trimField(user?.sub, 50);
  return email || name || sub || 'CRM';
};

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      name VARCHAR(100),
      email VARCHAR(100),
      phone BIGINT,
      source VARCHAR(100),
      interested VARCHAR(50),
      stage VARCHAR(50),
      added_by VARCHAR(50),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
};

const mapRow = (row) => ({
  id: row.id,
  name: row.name || '',
  email: row.email || '',
  phone: row.phone != null ? String(row.phone) : '',
  source: row.source || '',
  interested: row.interested || '',
  courseInterest: row.interested || '',
  stage: row.stage || 'new',
  added_by: row.added_by || '',
  created_at: row.created_at,
});

const getLeads = async (event) => {
  const params = event.queryStringParameters || {};
  const id = parseId(params.id);
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    let sql = `
      SELECT id, name, email, phone, source, interested, stage, added_by, created_at
      FROM ${TABLE_NAME}
      WHERE 1 = 1
    `;
    const values = [];
    if (id != null) {
      sql += ' AND id = ?';
      values.push(id);
    }
    const stage = trimField(params.stage, 50);
    if (stage) {
      sql += ' AND stage = ?';
      values.push(stage);
    }
    sql += ' ORDER BY created_at DESC, id DESC';
    const [rows] = await connection.execute(sql, values);
    return response(200, (rows || []).map(mapRow));
  } finally {
    if (connection) connection.release();
  }
};

const createLead = async (event, user) => {
  let body;
  try {
    body = typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
  } catch (_) {
    return response(400, { message: 'Invalid JSON body' });
  }

  const name = trimField(body.name, 100);
  const email = trimField(body.email, 100);
  const source = trimField(body.source, 100) || 'Walk-in';
  const interested = trimField(body.interested ?? body.courseInterest, 50);
  let stage = trimField(body.stage, 50) || 'new';
  stage = stage.toLowerCase();
  if (!STAGES.has(stage)) stage = 'new';
  const phone = parsePhone(body.phone);

  if (!name) return response(400, { message: 'Name is required' });
  if (body.phone && phone == null) {
    return response(400, { message: 'Enter a valid 10-digit mobile starting with 6–9' });
  }

  const addedBy = trimField(body.added_by, 50) || actorLabel(user);

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME}
        (name, email, phone, source, interested, stage, added_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [name, email, phone, source, interested, stage, addedBy],
    );
    const insertId = result && result.insertId;
    const [rows] = await connection.execute(
      `SELECT id, name, email, phone, source, interested, stage, added_by, created_at
       FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [insertId],
    );
    return response(201, {
      message: 'Lead saved successfully',
      lead: rows && rows[0] ? mapRow(rows[0]) : { id: insertId },
    });
  } finally {
    if (connection) connection.release();
  }
};

const updateLead = async (event, user) => {
  let body;
  try {
    body = typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
  } catch (_) {
    return response(400, { message: 'Invalid JSON body' });
  }

  const id = parseId(body.id ?? event.queryStringParameters?.id);
  if (id == null) return response(400, { message: 'Lead id is required' });

  const updates = [];
  const values = [];

  if (body.name !== undefined) {
    const name = trimField(body.name, 100);
    if (!name) return response(400, { message: 'Name cannot be empty' });
    updates.push('name = ?');
    values.push(name);
  }
  if (body.email !== undefined) {
    updates.push('email = ?');
    values.push(trimField(body.email, 100));
  }
  if (body.phone !== undefined) {
    const phone = body.phone === '' || body.phone == null ? null : parsePhone(body.phone);
    if (body.phone && phone == null) {
      return response(400, { message: 'Enter a valid 10-digit mobile starting with 6–9' });
    }
    updates.push('phone = ?');
    values.push(phone);
  }
  if (body.source !== undefined) {
    updates.push('source = ?');
    values.push(trimField(body.source, 100));
  }
  if (body.interested !== undefined || body.courseInterest !== undefined) {
    updates.push('interested = ?');
    values.push(trimField(body.interested ?? body.courseInterest, 50));
  }
  if (body.stage !== undefined) {
    let stage = String(body.stage || '').trim().toLowerCase();
    if (!STAGES.has(stage)) return response(400, { message: 'Invalid stage' });
    updates.push('stage = ?');
    values.push(stage);
  }

  if (!updates.length) return response(400, { message: 'No fields to update' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    values.push(id);
    const [result] = await connection.execute(
      `UPDATE ${TABLE_NAME} SET ${updates.join(', ')} WHERE id = ?`,
      values,
    );
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Lead not found' });
    }
    const [rows] = await connection.execute(
      `SELECT id, name, email, phone, source, interested, stage, added_by, created_at
       FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [id],
    );
    return response(200, {
      message: 'Lead updated successfully',
      lead: rows && rows[0] ? mapRow(rows[0]) : null,
      updated_by: actorLabel(user),
    });
  } finally {
    if (connection) connection.release();
  }
};

const deleteLead = async (event) => {
  const id = parseId(event.queryStringParameters?.id);
  if (id == null) return response(400, { message: 'Lead id is required' });
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Lead not found' });
    }
    return response(200, { message: 'Lead deleted successfully', id });
  } finally {
    if (connection) connection.release();
  }
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  try {
    const user = requireCrmUser(event);
    if (event.httpMethod === 'GET') return await getLeads(event);
    if (event.httpMethod === 'POST') return await createLead(event, user);
    if (event.httpMethod === 'PUT') return await updateLead(event, user);
    if (event.httpMethod === 'DELETE') return await deleteLead(event);
    return response(405, { message: 'Method Not Allowed' });
  } catch (error) {
    console.error('Leads request failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Internal Server Error',
    });
  }
};
