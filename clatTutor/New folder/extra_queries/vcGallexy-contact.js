import { pool } from './db.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'vcGAllery_contact';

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

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      name VARCHAR(30),
      phone BIGINT,
      email VARCHAR(40),
      plat_size VARCHAR(50),
      message VARCHAR(100),
      created_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const ensureColumn = async (columnName, ddl) => {
    const [rows] = await connection.execute(
      `
        SELECT COUNT(*) AS cnt
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = ?
          AND COLUMN_NAME = ?
      `,
      [TABLE_NAME, columnName],
    );
    if (Array.isArray(rows) && rows[0] && Number(rows[0].cnt) === 0) {
      await connection.execute(`ALTER TABLE ${TABLE_NAME} ADD COLUMN ${ddl}`);
    }
  };

  await ensureColumn('name', 'name VARCHAR(30)');
  await ensureColumn('phone', 'phone BIGINT');
  await ensureColumn('email', 'email VARCHAR(40)');
  await ensureColumn('plat_size', 'plat_size VARCHAR(50)');
  await ensureColumn('message', 'message VARCHAR(100)');
  await ensureColumn('created_At', 'created_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
};

const getVcGalleryContacts = async (queryStringParameters) => {
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const params = queryStringParameters || {};
    const id = params.id != null ? cleanParam(params.id) : null;
    const email = params.email != null ? cleanParam(params.email) : null;
    const phone = params.phone != null ? cleanParam(params.phone) : null;

    let query = `SELECT id, name, phone, email, plat_size, message, created_At FROM ${TABLE_NAME} WHERE 1=1`;
    const queryParams = [];

    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id, 10));
    }
    if (email) {
      query += ' AND email = ?';
      queryParams.push(email);
    }
    if (phone) {
      query += ' AND phone = ?';
      queryParams.push(Number(phone));
    }

    query += ' ORDER BY created_At DESC';
    const [rows] = await connection.execute(query, queryParams);
    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify(rows) };
  } catch (error) {
    console.error('Error in getVcGalleryContacts:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_) {}
    }
  }
};

const createVcGalleryContact = async (body) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'Invalid request body' }) };
    }

    const name = trimField(data.name, 30);
    const email = trimField(data.email, 40);
    const phoneRaw = data.phone != null ? String(data.phone).trim() : '';
    const platSize = trimField(
      data.plat_size != null ? data.plat_size : data.plot_size,
      50,
    );
    const message = trimField(data.message, 100);

    if (!name || !email || !phoneRaw) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'name, email, and phone are required' }),
      };
    }

    const phone = Number(phoneRaw);
    if (!Number.isFinite(phone)) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'phone must be a number' }) };
    }

    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME} (name, phone, email, plat_size, message) VALUES (?, ?, ?, ?, ?)`,
      [name, phone, email, platSize, message],
    );

    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Contact request submitted successfully',
        id: result.insertId,
      }),
    };
  } catch (error) {
    console.error('Error in createVcGalleryContact:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_) {}
    }
  }
};

const updateVcGalleryContact = async (body) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'Invalid request body' }) };
    }

    const id = data.id != null ? parseInt(data.id, 10) : null;
    if (id == null || Number.isNaN(id)) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'id is required' }) };
    }

    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [existing] = await connection.execute(`SELECT id FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!existing.length) {
      return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ message: 'Record not found' }) };
    }

    const updateFields = [];
    const updateParams = [];

    if (data.name !== undefined) {
      updateFields.push('name = ?');
      updateParams.push(trimField(data.name, 30));
    }
    if (data.email !== undefined) {
      updateFields.push('email = ?');
      updateParams.push(trimField(data.email, 40));
    }
    if (data.phone !== undefined) {
      const p = data.phone == null || String(data.phone).trim() === '' ? null : Number(String(data.phone).trim());
      if (p === null || Number.isFinite(p)) {
        updateFields.push('phone = ?');
        updateParams.push(p);
      }
    }
    if (data.plat_size !== undefined || data.plot_size !== undefined) {
      updateFields.push('plat_size = ?');
      updateParams.push(trimField(data.plat_size != null ? data.plat_size : data.plot_size, 50));
    }
    if (data.message !== undefined) {
      updateFields.push('message = ?');
      updateParams.push(trimField(data.message, 100));
    }

    if (!updateFields.length) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'No fields to update' }) };
    }

    updateParams.push(id);
    await connection.execute(
      `UPDATE ${TABLE_NAME} SET ${updateFields.join(', ')} WHERE id = ?`,
      updateParams,
    );

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Contact record updated', id }),
    };
  } catch (error) {
    console.error('Error in updateVcGalleryContact:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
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
    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ message: 'CORS OK' }) };
  }

  try {
    switch (httpMethod) {
      case 'GET':
        return await getVcGalleryContacts(queryStringParameters);
      case 'POST':
        return await createVcGalleryContact(parsedBody || body);
      case 'PUT':
        return await updateVcGalleryContact(parsedBody || body);
      default:
        return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ message: 'Method Not Allowed' }) };
    }
  } catch (error) {
    console.error('Error handling request:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  }
};
