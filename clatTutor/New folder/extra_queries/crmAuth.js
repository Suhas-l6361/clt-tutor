import { pool } from './database.js';
import { issueCrmToken } from './crmJwt.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST',
  'Content-Type': 'application/json',
};

const response = (statusCode, body) => ({
  statusCode,
  headers: corsHeaders,
  body: JSON.stringify(body),
});

const parseAccess = (value) => {
  if (value == null) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch (_) {
    return null;
  }
};

const login = async (body) => {
  let data;
  try {
    data = typeof body === 'string' ? JSON.parse(body) : body;
  } catch (_) {
    return response(400, { message: 'Invalid JSON body' });
  }

  const loginId = String(data?.login ?? data?.email ?? data?.user_id ?? '').trim();
  const password = String(data?.password || '');
  if (!loginId || !password) {
    return response(400, { message: 'Email / User ID and password are required' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    let user;

    if (/^\d+$/.test(loginId)) {
      const [rows] = await connection.execute(
        `SELECT user_id, name, branch, access, isDrop
         FROM add_counceler
         WHERE user_id = ? AND password = ?
         LIMIT 1`,
        [Number(loginId), password],
      );
      if (rows.length) {
        const row = rows[0];
        if (row.isDrop === 1 || row.isDrop === true) {
          return response(403, {
            message: 'Your counceler account has been dropped. Please contact the institute.',
          });
        }
        user = {
          id: row.user_id,
          user_id: row.user_id,
          name: row.name || 'Counceler',
          email: null,
          branch: row.branch || null,
          access: parseAccess(row.access),
          userType: 'counceler',
          isCounceler: true,
        };
      }
    } else {
      const [rows] = await connection.execute(
        `SELECT admin_id, name, email, branch
         FROM admin
         WHERE LOWER(email) = LOWER(?) AND password = ?
         LIMIT 1`,
        [loginId, password],
      );
      if (rows.length) {
        const row = rows[0];
        user = {
          id: row.admin_id,
          admin_id: row.admin_id,
          name: row.name || 'CRM Staff',
          email: row.email || loginId,
          branch: row.branch || null,
          access: null,
          userType: 'admin',
          isCounceler: false,
        };
      }
    }

    if (!user) return response(401, { message: 'Invalid email / User ID or password' });

    const token = issueCrmToken(user);
    const { userType, ...publicUser } = user;
    return response(200, {
      message: 'Login successful',
      token,
      expiresIn: 604800,
      user: publicUser,
    });
  } catch (error) {
    console.error('CRM login failed:', error);
    return response(500, { message: 'Unable to sign in right now' });
  } finally {
    if (connection) connection.release();
  }
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  if (event.httpMethod !== 'POST') return response(405, { message: 'Method Not Allowed' });
  return login(event.body);
};
