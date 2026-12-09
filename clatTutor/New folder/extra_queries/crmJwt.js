import crypto from 'crypto';

const ISSUER = 'clatutor';
const AUDIENCE = 'clatutor-crm';

const jwtSecret = () => {
  const secret = String(process.env.JWT_SECRET || '').trim();
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 characters');
  }
  return secret;
};

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

const sign = (input) => crypto.createHmac('sha256', jwtSecret()).update(input).digest('base64url');

const verifyToken = (token) => {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('Malformed token');
  const input = `${parts[0]}.${parts[1]}`;
  const expected = Buffer.from(sign(input));
  const supplied = Buffer.from(parts[2]);
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
    throw new Error('Invalid signature');
  }

  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== 'HS256' || header.typ !== 'JWT') throw new Error('Invalid token type');
  if (payload.iss !== ISSUER || payload.aud !== AUDIENCE) throw new Error('Invalid token audience');
  if (!payload.exp || payload.exp <= now) throw new Error('Expired token');
  return payload;
};

/** CRM session lifetime (7 days). */
const TOKEN_TTL_SEC = 7 * 24 * 60 * 60;

export const issueCrmToken = (user) => {
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({
    sub: String(user.id),
    iss: ISSUER,
    aud: AUDIENCE,
    iat: now,
    exp: now + TOKEN_TTL_SEC,
    jti: crypto.randomUUID(),
    role: 'crm',
    userType: user.userType,
    name: user.name,
    email: user.email || null,
    branch: user.branch || null,
    access: user.access || null,
  });
  const input = `${header}.${payload}`;
  return `${input}.${sign(input)}`;
};

export const CRM_TOKEN_TTL_SEC = TOKEN_TTL_SEC;

const headerValue = (headers, name) => {
  if (!headers || typeof headers !== 'object') return '';
  const want = String(name || '').toLowerCase();
  for (const key of Object.keys(headers)) {
    if (String(key).toLowerCase() === want) {
      const val = headers[key];
      if (Array.isArray(val)) return String(val[0] || '');
      return String(val || '');
    }
  }
  return '';
};

const parseEventBody = (event) => {
  try {
    if (event?.body == null || event.body === '') return {};
    let raw = event.body;
    if (event.isBase64Encoded && typeof raw === 'string') {
      raw = Buffer.from(raw, 'base64').toString('utf8');
    }
    if (typeof raw === 'string') return JSON.parse(raw || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (_) {
    return {};
  }
};

const asBearer = (value) => {
  const s = String(value || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/^"|"$/g, '');
  if (!s) return '';
  if (/^Bearer\s+/i.test(s)) return s;
  return `Bearer ${s}`;
};

const pickAuthorization = (event) => {
  const headers = event?.headers || {};
  const multi = event?.multiValueHeaders || {};
  let raw =
    headerValue(headers, 'Authorization') ||
    headerValue(headers, 'X-Authorization') ||
    headerValue(headers, 'X-Crm-Authorization') ||
    headerValue(multi, 'Authorization') ||
    headerValue(multi, 'X-Authorization') ||
    '';

  const qs = event?.queryStringParameters || {};
  if (!raw) raw = asBearer(qs.access_token || qs.token || qs.authorization);

  if (!raw) {
    const body = parseEventBody(event);
    raw = asBearer(
      body.access_token || body.crm_token || body.authorization || body.token || '',
    );
  }

  return asBearer(raw);
};

export const requireCrmUser = (event) => {
  const authorization = pickAuthorization(event);
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    const error = new Error('Authentication required');
    error.statusCode = 401;
    throw error;
  }

  try {
    const token = match[1].trim().replace(/^"|"$/g, '');
    const payload = verifyToken(token);
    if (payload.role !== 'crm' || !['admin', 'counceler'].includes(payload.userType)) {
      const error = new Error('CRM access required');
      error.statusCode = 403;
      throw error;
    }
    return payload;
  } catch (error) {
    if (error.statusCode) throw error;
    const reason = String(error.message || '');
    let message = 'Invalid or expired session. Please log out and log in again.';
    if (reason === 'Expired token') {
      message = 'Session expired. Please log out and log in again.';
    } else if (reason.includes('JWT_SECRET')) {
      message = 'Server auth configuration error';
    }
    const authError = new Error(message);
    authError.statusCode = 401;
    authError.reason = reason;
    throw authError;
  }
};
