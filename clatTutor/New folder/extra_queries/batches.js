/**
 * CRM batches — Lambda handler + schema.
 * API path: /batches (extra_quries service)
 * File: batches.js (table: batches)
 *
 * CREATE TABLE batches (
 *   id INT PRIMARY KEY AUTO_INCREMENT,
 *   branch VARCHAR(50),
 *   batch VARCHAR(30),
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

const TABLE_NAME = 'batches';
const ALLOWED_BRANCHES = new Set(['Malleshwaram', 'Jayanagara', 'Yelahanka']);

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

const normalizeBranch = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const key = raw.toLowerCase().replace(/[^a-z]/g, '');
  if (key.indexOf('malle') === 0) return 'Malleshwaram';
  if (key.indexOf('jayan') === 0) return 'Jayanagara';
  if (key.indexOf('yel') === 0 || key.indexOf('yal') === 0) return 'Yelahanka';
  if (ALLOWED_BRANCHES.has(raw)) return raw;
  return null;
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
      branch VARCHAR(50),
      batch VARCHAR(30),
      added_by VARCHAR(50),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
};

const mapRow = (row) => ({
  id: row.id,
  branch: row.branch || '',
  batch: row.batch || '',
  added_by: row.added_by || '',
  created_at: row.created_at,
});

const getBatches = async (event) => {
  const params = event.queryStringParameters || {};
  const id = parseId(params.id);
  const branch = normalizeBranch(params.branch);
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    let sql = `
      SELECT id, branch, batch, added_by, created_at
      FROM ${TABLE_NAME}
      WHERE 1 = 1
    `;
    const values = [];
    if (id != null) {
      sql += ' AND id = ?';
      values.push(id);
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

const createBatch = async (event, user) => {
  let body;
  try {
    body = typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
  } catch (_) {
    return response(400, { message: 'Invalid JSON body' });
  }

  const branch = normalizeBranch(body.branch);
  const batch = trimField(body.batch, 30);
  if (!branch || !ALLOWED_BRANCHES.has(branch)) {
    return response(400, {
      message: 'Select a valid branch: Malleshwaram, Jayanagara, or Yelahanka',
    });
  }
  if (!batch) return response(400, { message: 'Batch name is required' });

  const addedBy = trimField(body.added_by, 50) || actorLabel(user);

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [dup] = await connection.execute(
      `SELECT id FROM ${TABLE_NAME}
       WHERE branch = ? AND LOWER(batch) = LOWER(?)
       LIMIT 1`,
      [branch, batch],
    );
    if (Array.isArray(dup) && dup.length) {
      return response(409, { message: 'This batch already exists for that branch' });
    }

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME} (branch, batch, added_by) VALUES (?, ?, ?)`,
      [branch, batch, addedBy],
    );
    const insertId = result && result.insertId;
    const [rows] = await connection.execute(
      `SELECT id, branch, batch, added_by, created_at
       FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [insertId],
    );
    return response(201, {
      message: 'Batch created successfully',
      batch: rows && rows[0] ? mapRow(rows[0]) : { id: insertId, branch, batch, added_by: addedBy },
    });
  } finally {
    if (connection) connection.release();
  }
};

const deleteBatch = async (event) => {
  const id = parseId(event.queryStringParameters?.id);
  if (id == null) return response(400, { message: 'Batch id is required' });
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Batch not found' });
    }
    return response(200, { message: 'Batch deleted successfully', id });
  } finally {
    if (connection) connection.release();
  }
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  try {
    const user = requireCrmUser(event);
    if (event.httpMethod === 'GET') return await getBatches(event);
    if (event.httpMethod === 'POST') return await createBatch(event, user);
    if (event.httpMethod === 'DELETE') return await deleteBatch(event);
    return response(405, { message: 'Method Not Allowed' });
  } catch (error) {
    console.error('Batches request failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Internal Server Error',
    });
  }
};
