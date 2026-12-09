/**
 * Course fees — Lambda handler + schema.
 * API path: /coursesFee (extra_quries service)
 * File: coursesFee.js (table: courseFee)
 *
 * CREATE TABLE courseFee (
 *   id INT PRIMARY KEY AUTO_INCREMENT,
 *   clat_2027_online BIGINT,
 *   clat_2027_offline BIGINT,
 *   clat_2028_offline BIGINT,
 *   clat_2027_offline_crash BIGINT,
 *   clat_2027_offline_repeater BIGINT,
 *   added_by VARCHAR(30),
 *   created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 *   productDetails JSON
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

const TABLE_NAME = 'courseFee';
const FEE_KEYS = [
  'clat_2027_online',
  'clat_2027_offline',
  'clat_2028_offline',
  'clat_2027_offline_crash',
  'clat_2027_offline_repeater',
];
const SELECT_COLUMNS = `id, ${FEE_KEYS.join(', ')}, added_by, created_at, productDetails`;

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

const parseFee = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(String(value).trim().replace(/,/g, ''));
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return undefined;
  return n;
};

const parseBody = (event) => {
  try {
    const raw = typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
    return raw && typeof raw === 'object' ? raw : {};
  } catch (_) {
    return null;
  }
};

const actorLabel = (user) => {
  const email = trimField(user?.email, 30);
  const name = trimField(user?.name, 30);
  const sub = trimField(user?.sub, 30);
  return email || name || sub || 'CRM';
};

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      clat_2027_online BIGINT,
      clat_2027_offline BIGINT,
      clat_2028_offline BIGINT,
      clat_2027_offline_crash BIGINT,
      clat_2027_offline_repeater BIGINT,
      added_by VARCHAR(30),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  const [cols] = await connection.execute(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'productDetails'`,
    [TABLE_NAME],
  );
  if (!cols || !cols.length) {
    await connection.execute(`ALTER TABLE ${TABLE_NAME} ADD COLUMN productDetails JSON NULL`);
  }
};

const parseProductDetails = (value) => {
  let raw = value;
  if (raw == null || raw === '') return {};
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch (_) {
      return {};
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  FEE_KEYS.forEach((key) => {
    if (!Array.isArray(raw[key])) return;
    const items = raw[key]
      .map((item) => String(item == null ? '' : item).trim())
      .filter(Boolean)
      .slice(0, 40);
    if (items.length) out[key] = items;
  });
  return out;
};

const normalizeProductItems = (value) => {
  if (!Array.isArray(value)) return null;
  return value
    .map((item) => String(item == null ? '' : item).trim().slice(0, 400))
    .filter(Boolean)
    .slice(0, 40);
};

const toFeeNumber = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const mapRow = (row) => ({
  id: row.id,
  clat_2027_online: toFeeNumber(row.clat_2027_online),
  clat_2027_offline: toFeeNumber(row.clat_2027_offline),
  clat_2028_offline: toFeeNumber(row.clat_2028_offline),
  clat_2027_offline_crash: toFeeNumber(row.clat_2027_offline_crash),
  clat_2027_offline_repeater: toFeeNumber(row.clat_2027_offline_repeater),
  added_by: row.added_by || '',
  created_at: row.created_at,
  productDetails: parseProductDetails(row.productDetails),
});

const readFeesFromBody = (body, { partial }) => {
  const fees = {};
  for (let i = 0; i < FEE_KEYS.length; i += 1) {
    const key = FEE_KEYS[i];
    if (partial && body[key] === undefined) continue;
    const parsed = parseFee(body[key]);
    if (parsed === undefined) {
      return { error: `${key} must be a whole number (rupees), 0 or more` };
    }
    fees[key] = parsed;
  }
  return { fees };
};

const getCourseFees = async (event) => {
  const params = event.queryStringParameters || {};
  const id = parseId(params.id);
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
    sql += ' ORDER BY created_at DESC, id DESC';
    const [rows] = await connection.execute(sql, values);
    return response(200, (rows || []).map(mapRow));
  } finally {
    if (connection) connection.release();
  }
};

const getSingletonId = async (connection) => {
  const [rows] = await connection.execute(
    `SELECT id FROM ${TABLE_NAME} ORDER BY id ASC LIMIT 1`,
  );
  return rows && rows[0] ? rows[0].id : null;
};

const saveCourseFee = async (event, user, { partial }) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const parsed = readFeesFromBody(body, { partial });
  if (parsed.error) return response(400, { message: parsed.error });

  const hasValue = FEE_KEYS.some((key) => parsed.fees[key] != null);
  if (!hasValue && !partial) return response(400, { message: 'At least one course fee is required' });

  const addedBy = trimField(body.added_by, 30) || actorLabel(user);

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const existingId = await getSingletonId(connection);
    if (existingId) {
      const fields = [];
      const values = [];
      FEE_KEYS.forEach((key) => {
        if (parsed.fees[key] === undefined) return;
        fields.push(`${key} = ?`);
        values.push(parsed.fees[key]);
      });
      fields.push('added_by = ?');
      values.push(addedBy);
      values.push(existingId);
      await connection.execute(
        `UPDATE ${TABLE_NAME} SET ${fields.join(', ')} WHERE id = ?`,
        values,
      );
      const [rows] = await connection.execute(
        `SELECT ${SELECT_COLUMNS} FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
        [existingId],
      );
      return response(200, {
        message: 'Course fee updated successfully',
        courseFee: rows && rows[0] ? mapRow(rows[0]) : { id: existingId, ...parsed.fees, added_by: addedBy },
      });
    }

    if (partial && !hasValue) return response(400, { message: 'No fields to update' });

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME} (
        clat_2027_online, clat_2027_offline, clat_2028_offline,
        clat_2027_offline_crash, clat_2027_offline_repeater, added_by
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        parsed.fees.clat_2027_online ?? null,
        parsed.fees.clat_2027_offline ?? null,
        parsed.fees.clat_2028_offline ?? null,
        parsed.fees.clat_2027_offline_crash ?? null,
        parsed.fees.clat_2027_offline_repeater ?? null,
        addedBy,
      ],
    );
    const insertId = result && result.insertId;
    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLUMNS} FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [insertId],
    );
    return response(201, {
      message: 'Course fee created successfully',
      courseFee: rows && rows[0] ? mapRow(rows[0]) : { id: insertId, ...parsed.fees, added_by: addedBy },
    });
  } finally {
    if (connection) connection.release();
  }
};

const createCourseFee = async (event, user) => saveCourseFee(event, user, { partial: false });

const updateCourseFee = async (event, user) => saveCourseFee(event, user, { partial: true });

const deleteCourseFee = async (event) => {
  const body = parseBody(event) || {};
  const id = parseId(event.queryStringParameters?.id ?? body.id);
  if (id == null) return response(400, { message: 'id is required' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Course fee not found' });
    }
    return response(200, { message: 'Course fee deleted successfully', id });
  } finally {
    if (connection) connection.release();
  }
};

const saveProductDetails = async (user, body) => {
  if (!body) return response(400, { message: 'Invalid JSON body' });
  const course = String(body.course || '').trim();
  if (!FEE_KEYS.includes(course)) return response(400, { message: 'Select a course' });
  const items = normalizeProductItems(body.items);
  if (items == null) return response(400, { message: 'Product details must be a list of text' });
  if (!items.length) return response(400, { message: 'Enter at least one product detail' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const existingId = await getSingletonId(connection);
    let current = {};
    if (existingId) {
      const [existingRows] = await connection.execute(
        `SELECT productDetails FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
        [existingId],
      );
      current = parseProductDetails(existingRows && existingRows[0] ? existingRows[0].productDetails : null);
    }
    current[course] = items;
    const json = JSON.stringify(current);

    let id = existingId;
    if (existingId) {
      await connection.execute(
        `UPDATE ${TABLE_NAME} SET productDetails = ? WHERE id = ?`,
        [json, existingId],
      );
    } else {
      const [result] = await connection.execute(
        `INSERT INTO ${TABLE_NAME} (productDetails, added_by) VALUES (?, ?)`,
        [json, actorLabel(user)],
      );
      id = result && result.insertId;
    }

    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLUMNS} FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [id],
    );
    return response(200, {
      message: 'Product details saved',
      courseFee: rows && rows[0] ? mapRow(rows[0]) : { id, productDetails: current },
    });
  } finally {
    if (connection) connection.release();
  }
};

const PRODUCT_DETAIL_EDITORS = new Set([
  'niraj.clatutor@gmai.com',
  'niraj.clatutor@gmail.com',
]);

const requireProductDetailEditor = (user) => {
  const email = String(user?.email || '').trim().toLowerCase();
  const sub = String(user?.sub || '').trim().toLowerCase();
  if (PRODUCT_DETAIL_EDITORS.has(email) || PRODUCT_DETAIL_EDITORS.has(sub)) return user;
  const error = new Error('Only authorised staff can update product details');
  error.statusCode = 403;
  throw error;
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  try {
    if (event.httpMethod === 'GET') return await getCourseFees(event);
    const user = requireCrmUser(event);
    if (event.httpMethod === 'PUT') {
      const body = parseBody(event);
      if (body && body.action === 'product_details') {
        requireProductDetailEditor(user);
        return await saveProductDetails(user, body);
      }
      return await updateCourseFee(event, user);
    }
    if (event.httpMethod === 'POST') return await createCourseFee(event, user);
    if (event.httpMethod === 'DELETE') return await deleteCourseFee(event);
    return response(405, { message: 'Method Not Allowed' });
  } catch (error) {
    console.error('coursesFee request failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Internal Server Error',
    });
  }
};
