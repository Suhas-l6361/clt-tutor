import { pool } from './db.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'mockReg_Sep';
const GMAIL_RE = /^[a-z0-9](?:[a-z0-9._%+-]*[a-z0-9])?@gmail\.com$/i;
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;

const cleanParam = (param) => {
  if (param === undefined || param === null) return null;
  return String(param).replace(/^['"]+|['"]+$/g, '').trim();
};

const trimField = (value, maxLen) => {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.slice(0, maxLen);
};

const parseBigInt = (value) => {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const n = Number(String(value).trim());
  if (!Number.isFinite(n)) return undefined;
  return n;
};

const normalizeIndianMobile = (value) => {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
};

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      name VARCHAR(100),
      mobile_number BIGINT,
      whatsapp_number BIGINT,
      email VARCHAR(100),
      \`class\` VARCHAR(20),
      prefeered_location VARCHAR(50),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
};

const json = (statusCode, payload) => ({
  statusCode,
  headers: corsHeaders,
  body: JSON.stringify(payload),
});

const getMockRegs = async (queryStringParameters) => {
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const params = queryStringParameters || {};
    const id = params.id != null ? cleanParam(params.id) : null;
    const email = params.email != null ? cleanParam(params.email) : null;
    const mobile = params.mobile_number != null ? cleanParam(params.mobile_number) : null;

    let query = `
      SELECT id, name, mobile_number, whatsapp_number, email, \`class\`, prefeered_location, created_at
      FROM ${TABLE_NAME}
      WHERE 1=1
    `;
    const queryParams = [];

    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id, 10));
    }
    if (email) {
      query += ' AND email = ?';
      queryParams.push(email);
    }
    if (mobile) {
      query += ' AND mobile_number = ?';
      queryParams.push(Number(mobile));
    }

    query += ' ORDER BY created_at DESC';
    const [rows] = await connection.execute(query, queryParams);
    return json(200, rows);
  } catch (error) {
    console.error('Error in getMockRegs:', error);
    return json(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_) {}
    }
  }
};

const createMockReg = async (body) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return json(400, { message: 'Invalid request body' });
    }

    const name = trimField(data.name, 100);
    const email = String(trimField(data.email, 100) || '').toLowerCase();
    const studentClass = trimField(data.class, 20);
    const location = trimField(
      data.prefeered_location != null ? data.prefeered_location : data.preferred_location,
      50,
    );
    const mobileDigits = normalizeIndianMobile(data.mobile_number);
    const whatsappRaw =
      data.whatsapp_number != null ? data.whatsapp_number : data.whatsapp;
    const whatsappDigits =
      whatsappRaw == null || String(whatsappRaw).trim() === ''
        ? ''
        : normalizeIndianMobile(whatsappRaw);
    const mobileNumber = Number(mobileDigits);
    const whatsappNumber = whatsappDigits ? Number(whatsappDigits) : null;

    if (!INDIAN_MOBILE_RE.test(mobileDigits)) {
      return json(400, {
        message: 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
      });
    }
    if (whatsappDigits && !INDIAN_MOBILE_RE.test(whatsappDigits)) {
      return json(400, {
        message: 'Enter a valid 10-digit WhatsApp number starting with 6, 7, 8, or 9.',
      });
    }
    if (!GMAIL_RE.test(email)) {
      return json(400, { message: 'Enter a valid email address ending with @gmail.com.' });
    }
    if (!name || !email || mobileNumber == null || !studentClass || !location) {
      return json(400, {
        message: 'name, mobile_number, email, class, and prefeered_location are required',
      });
    }

    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [existingRows] = await connection.execute(
      `SELECT
         EXISTS(SELECT 1 FROM ${TABLE_NAME} WHERE mobile_number = ?) AS same_mobile,
         EXISTS(SELECT 1 FROM ${TABLE_NAME} WHERE LOWER(TRIM(email)) = ?) AS same_email`,
      [mobileNumber, email],
    );
    const sameMobile = Number(existingRows[0]?.same_mobile) === 1;
    const sameEmail = Number(existingRows[0]?.same_email) === 1;
    if (sameMobile || sameEmail) {
      let message = 'You are already registered for the mock-test programme.';
      if (sameMobile && sameEmail) {
        message = 'This mobile number and Gmail address are already registered.';
      } else if (sameMobile) {
        message = 'This mobile number is already registered.';
      } else if (sameEmail) {
        message = 'This Gmail address is already registered.';
      }
      return json(409, { message, alreadyRegistered: true });
    }

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME}
        (name, mobile_number, whatsapp_number, email, \`class\`, prefeered_location)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [name, mobileNumber, whatsappNumber, email, studentClass, location],
    );

    return json(201, { message: 'Mock registration submitted successfully', id: result.insertId });
  } catch (error) {
    console.error('Error in createMockReg:', error);
    return json(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_) {}
    }
  }
};

const updateMockReg = async (body) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return json(400, { message: 'Invalid request body' });
    }

    const id = data.id != null ? parseInt(data.id, 10) : null;
    if (id == null || Number.isNaN(id)) {
      return json(400, { message: 'id is required' });
    }

    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [existing] = await connection.execute(`SELECT id FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!existing.length) {
      return json(404, { message: 'Record not found' });
    }

    const updateFields = [];
    const updateParams = [];

    if (data.name !== undefined) {
      updateFields.push('name = ?');
      updateParams.push(trimField(data.name, 100));
    }
    if (data.email !== undefined) {
      updateFields.push('email = ?');
      updateParams.push(trimField(data.email, 100));
    }
    if (data.mobile_number !== undefined) {
      const mobileNumber = parseBigInt(data.mobile_number);
      if (mobileNumber === undefined) {
        return json(400, { message: 'mobile_number must be a number' });
      }
      updateFields.push('mobile_number = ?');
      updateParams.push(mobileNumber);
    }
    if (data.whatsapp_number !== undefined || data.whatsapp !== undefined) {
      const whatsappNumber = parseBigInt(
        data.whatsapp_number !== undefined ? data.whatsapp_number : data.whatsapp,
      );
      if (whatsappNumber === undefined) {
        return json(400, { message: 'whatsapp_number must be a number' });
      }
      updateFields.push('whatsapp_number = ?');
      updateParams.push(whatsappNumber);
    }
    if (data.class !== undefined) {
      updateFields.push('`class` = ?');
      updateParams.push(trimField(data.class, 20));
    }
    if (data.prefeered_location !== undefined || data.preferred_location !== undefined) {
      updateFields.push('prefeered_location = ?');
      updateParams.push(
        trimField(
          data.prefeered_location !== undefined ? data.prefeered_location : data.preferred_location,
          50,
        ),
      );
    }

    if (!updateFields.length) {
      return json(400, { message: 'No fields to update' });
    }

    updateParams.push(id);
    await connection.execute(
      `UPDATE ${TABLE_NAME} SET ${updateFields.join(', ')} WHERE id = ?`,
      updateParams,
    );
    return json(200, { message: 'Mock registration updated successfully' });
  } catch (error) {
    console.error('Error in updateMockReg:', error);
    return json(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_) {}
    }
  }
};

const deleteMockReg = async (queryStringParameters, body) => {
  let connection;
  try {
    const params = queryStringParameters || {};
    const data = body && typeof body === 'object' ? body : {};
    const idRaw = params.id != null ? params.id : data.id;
    const id = idRaw != null ? parseInt(cleanParam(idRaw), 10) : null;
    if (id == null || Number.isNaN(id)) {
      return json(400, { message: 'id is required' });
    }

    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!result.affectedRows) {
      return json(404, { message: 'Record not found' });
    }
    return json(200, { message: 'Mock registration deleted successfully' });
  } catch (error) {
    console.error('Error in deleteMockReg:', error);
    return json(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_) {}
    }
  }
};

export const handler = async (event) => {
  const { httpMethod, body, queryStringParameters } = event;

  let parsedBody = null;
  if (body) {
    try {
      parsedBody = typeof body === 'string' ? JSON.parse(body) : body;
    } catch (e) {
      console.error('Error parsing body:', e);
    }
  }

  if (httpMethod === 'OPTIONS') {
    return json(200, { message: 'CORS OK' });
  }

  try {
    switch (httpMethod) {
      case 'GET':
        return await getMockRegs(queryStringParameters);
      case 'POST':
        return await createMockReg(parsedBody || body);
      case 'PUT':
        return await updateMockReg(parsedBody || body);
      case 'DELETE':
        return await deleteMockReg(queryStringParameters, parsedBody || body);
      default:
        return json(405, { message: 'Method Not Allowed' });
    }
  } catch (error) {
    console.error('Error handling mockReg_Sep request:', error);
    return json(500, { message: 'Internal Server Error', error: error.message });
  }
};
