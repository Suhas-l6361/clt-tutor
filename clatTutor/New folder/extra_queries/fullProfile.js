/**
 * Complete user profile — Lambda handler + schema.
 * API path: /fullProfile (extra_quries service)
 * File: fullProfile.js (table: user_complete_profile)
 *
 * GET    ?userId= | ?firebase_uid= | ?email=   one profile
 * GET    (optional q, limit, offset)          list
 * POST   JSON body with userId                 create or upsert
 * PUT    JSON body with userId                 update
 * DELETE ?userId=                              delete
 */
import { pool } from './database.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'user_complete_profile';

const BOOL_COLUMNS = new Set([
  'email_verify',
  'spouse_need_job',
  'accommodation_required',
  'passport_available',
  'full_time_offline',
  'full_time_online',
  'part_time_weekdays_offline',
  'part_time_weekdays_online',
  'part_time_weekends_offline',
  'part_time_weekends_online',
  'part_time_vacations_offline',
  'part_time_vacations_online',
  'school_college_university_offline',
  'school_college_university_online',
  'coaching_institute_offline',
  'coaching_institute_online',
  'Ed_TechCompanies_offline',
  'Ed_TechCompanies_online',
  'Home_Tutor_offline',
  'Home_Tutor_online',
  'Private_Tutor_offline',
  'Private_Tutor_online',
  'Group_Tutor_offline',
  'Group_Tutor_online',
  'Private_Tutions_online_online',
  'full_time_2_offline',
  'full_time_2_online',
  'part_time_weekdays_2_offline',
  'part_time_weekdays_2_online',
  'part_time_weekends_2_offline',
  'part_time_weekends_2_online',
  'part_time_vacations_2_offline',
  'part_time_vacations_2_online',
  'tuitions_2_offline',
  'tuitions_2_online',
]);

const INT_COLUMNS = new Set([
  'userId',
  'total_experience_years',
  'total_experience_months',
  'teaching_experience_years',
  'teaching_experience_months',
  'teaching_exp_fulltime_years',
  'teaching_exp_fulltime_months',
  'teaching_exp_partime_years',
  'teaching_exp_partime_months',
  'administration_fulltime_years',
  'administration_fulltime_months',
  'administration_partime_years',
  'administration_partime_months',
  'administration_parttime_years',
  'administration_parttime_months',
  'anyrole_fulltime_years',
  'anyrole_fulltime_months',
  'anyrole_partime_years',
  'anyrole_parttime_months',
]);

const DATE_COLUMNS = new Set(['dateOfBirth', 'passport_expiry_date']);
const DATETIME_COLUMNS = new Set(['verified_at', 'job_preferences_created_at']);
const DECIMAL_COLUMNS = new Set(['expected_salary']);
const JSON_COLUMNS = new Set(['education_details_json']);

const WRITABLE_COLUMNS = [
  'userId',
  'firebase_uid',
  'fullName',
  'email',
  'gender',
  'dateOfBirth',
  'callingNumber',
  'whatsappNumber',
  'email_verify',
  'verified_at',
  'permanent_country_name',
  'permanent_state_name',
  'permanent_city_name',
  'house_no_and_street',
  'pincode',
  'present_country_name',
  'present_state_name',
  'present_city_name',
  'languages',
  'computer_skills',
  'accounting_knowledge',
  'projects',
  'accomplishments',
  'certifications',
  'research_publications',
  'patents',
  'marital_status',
  'spouse_need_job',
  'spouse_name',
  'spouse_qualification',
  'spouse_work_experience',
  'spouse_expertise',
  'accommodation_required',
  'religion',
  'differently_abled',
  'health_issues',
  'aadhaar_number',
  'citizenship',
  'preferable_timings',
  'passport_available',
  'passport_expiry_date',
  'work_permit_details',
  'criminal_charges',
  'additional_info',
  'facebook',
  'linkedin',
  'profile_image_id',
  'profile_video_id',
  'resume_id',
  'full_time_offline',
  'full_time_online',
  'part_time_weekdays_offline',
  'part_time_weekdays_online',
  'part_time_weekends_offline',
  'part_time_weekends_online',
  'part_time_vacations_offline',
  'part_time_vacations_online',
  'school_college_university_offline',
  'school_college_university_online',
  'coaching_institute_offline',
  'coaching_institute_online',
  'Ed_TechCompanies_offline',
  'Ed_TechCompanies_online',
  'Home_Tutor_offline',
  'Home_Tutor_online',
  'Private_Tutor_offline',
  'Private_Tutor_online',
  'Group_Tutor_offline',
  'Group_Tutor_online',
  'Private_Tutions_online_online',
  'full_time_2_offline',
  'full_time_2_online',
  'part_time_weekdays_2_offline',
  'part_time_weekdays_2_online',
  'part_time_weekends_2_offline',
  'part_time_weekends_2_online',
  'part_time_vacations_2_offline',
  'part_time_vacations_2_online',
  'tuitions_2_offline',
  'tuitions_2_online',
  'Job_Type',
  'expected_salary',
  'teaching_designations',
  'teaching_curriculum',
  'teaching_subjects',
  'teaching_grades',
  'teaching_coreExpertise',
  'administrative_designations',
  'administrative_curriculum',
  'teaching_administrative_designations',
  'teaching_administrative_curriculum',
  'teaching_administrative_subjects',
  'teaching_administrative_grades',
  'teaching_administrative_coreExpertise',
  'preferred_country',
  'preferred_state',
  'preferred_city',
  'notice_period',
  'job_preferences_created_at',
  'education_details_json',
  'total_experience_years',
  'total_experience_months',
  'teaching_experience_years',
  'teaching_experience_months',
  'teaching_exp_fulltime_years',
  'teaching_exp_fulltime_months',
  'teaching_exp_partime_years',
  'teaching_exp_partime_months',
  'administration_fulltime_years',
  'administration_fulltime_months',
  'administration_partime_years',
  'administration_partime_months',
  'administration_parttime_years',
  'administration_parttime_months',
  'anyrole_fulltime_years',
  'anyrole_fulltime_months',
  'anyrole_partime_years',
  'anyrole_parttime_months',
  'Ed_Tech_Company',
  'on_line',
  'coaching_tuitions_center',
  'group_tuitions',
  'private_tuitions',
  'home_tuitions',
];

const COLUMN_ALIASES = {
  user_id: 'userId',
  firebaseUid: 'firebase_uid',
  full_name: 'fullName',
  date_of_birth: 'dateOfBirth',
  calling_number: 'callingNumber',
  whatsapp_number: 'whatsappNumber',
  emailVerified: 'email_verify',
  email_verified: 'email_verify',
  verifiedAt: 'verified_at',
  jobType: 'Job_Type',
  job_type: 'Job_Type',
  expectedSalary: 'expected_salary',
  educationDetails: 'education_details_json',
  education_details: 'education_details_json',
  jobPreferencesCreatedAt: 'job_preferences_created_at',
};

const response = (statusCode, body) => ({
  statusCode,
  headers: corsHeaders,
  body: JSON.stringify(body),
});

const httpMethodOf = (event) =>
  String(
    event?.httpMethod ||
      event?.requestContext?.http?.method ||
      event?.requestContext?.httpMethod ||
      '',
  ).toUpperCase();

const parseBody = (event) => {
  try {
    if (event.body == null || event.body === '') return {};
    let raw = event.body;
    if (event.isBase64Encoded && typeof raw === 'string') {
      raw = Buffer.from(raw, 'base64').toString('utf8');
    }
    if (typeof raw === 'string') return JSON.parse(raw || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (_) {
    return null;
  }
};

const trimStr = (value, maxLen) => {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return maxLen ? s.slice(0, maxLen) : s;
};

const parseUserId = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(String(value).trim());
  return Number.isInteger(n) && n > 0 ? n : null;
};

const parseBool = (value) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'boolean') return value;
  const s = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y'].includes(s)) return true;
  if (['0', 'false', 'no', 'n'].includes(s)) return false;
  return null;
};

const parseIntValue = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = parseInt(String(value).trim(), 10);
  return Number.isFinite(n) ? n : null;
};

const parseDecimal = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
};

const parseDate = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const s = String(value).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return null;
};

const parseDateTime = (value) => {
  if (value === undefined || value === null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 19).replace('T', ' ');
  }
  const s = String(value).trim().replace('T', ' ');
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s)) return s.slice(0, 19);
  const dateOnly = parseDate(s);
  return dateOnly ? `${dateOnly} 00:00:00` : null;
};

const parseJsonText = (value) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return null;
    try {
      JSON.parse(s);
      return s;
    } catch (_) {
      return s;
    }
  }
  try {
    return JSON.stringify(value);
  } catch (_) {
    return null;
  }
};

const resolveColumn = (key) => {
  if (WRITABLE_COLUMNS.includes(key)) return key;
  if (COLUMN_ALIASES[key]) return COLUMN_ALIASES[key];
  return null;
};

const coerceColumnValue = (column, raw) => {
  if (raw === undefined) return undefined;
  if (BOOL_COLUMNS.has(column)) {
    const b = parseBool(raw);
    return b == null ? null : b ? 1 : 0;
  }
  if (INT_COLUMNS.has(column)) return parseIntValue(raw);
  if (DECIMAL_COLUMNS.has(column)) return parseDecimal(raw);
  if (DATE_COLUMNS.has(column)) return parseDate(raw);
  if (DATETIME_COLUMNS.has(column)) return parseDateTime(raw);
  if (JSON_COLUMNS.has(column)) return parseJsonText(raw);
  if (raw === null) return null;
  const s = String(raw);
  return s.trim() === '' ? null : s;
};

const fieldsFromBody = (body, { includeUserId = false } = {}) => {
  const out = {};
  if (!body || typeof body !== 'object') return out;
  for (const [key, raw] of Object.entries(body)) {
    if (key === 'action') continue;
    const column = resolveColumn(key);
    if (!column) continue;
    if (column === 'userId' && !includeUserId) continue;
    const value = coerceColumnValue(column, raw);
    if (value === undefined) continue;
    out[column] = value;
  }
  return out;
};

const formatRow = (row) => {
  if (!row) return null;
  const out = { ...row };
  for (const col of BOOL_COLUMNS) {
    if (col in out) out[col] = Boolean(Number(out[col]));
  }
  if (out.expected_salary != null) out.expected_salary = Number(out.expected_salary);
  if (out.education_details_json && typeof out.education_details_json === 'string') {
    try {
      out.education_details = JSON.parse(out.education_details_json);
    } catch (_) {
      out.education_details = null;
    }
  }
  return out;
};

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      userId BIGINT NOT NULL,
      firebase_uid VARCHAR(255),
      fullName VARCHAR(255),
      email VARCHAR(255),
      gender VARCHAR(50),
      dateOfBirth DATE,
      callingNumber VARCHAR(50),
      whatsappNumber VARCHAR(50),
      email_verify BOOLEAN DEFAULT FALSE,
      verified_at DATETIME,
      permanent_country_name VARCHAR(100),
      permanent_state_name VARCHAR(100),
      permanent_city_name VARCHAR(100),
      house_no_and_street VARCHAR(500),
      pincode VARCHAR(20),
      present_country_name VARCHAR(100),
      present_state_name VARCHAR(100),
      present_city_name VARCHAR(100),
      languages TEXT,
      computer_skills TEXT,
      accounting_knowledge TEXT,
      projects TEXT,
      accomplishments TEXT,
      certifications TEXT,
      research_publications TEXT,
      patents TEXT,
      marital_status VARCHAR(50),
      spouse_need_job BOOLEAN DEFAULT FALSE,
      spouse_name VARCHAR(255),
      spouse_qualification TEXT,
      spouse_work_experience TEXT,
      spouse_expertise TEXT,
      accommodation_required BOOLEAN DEFAULT FALSE,
      religion VARCHAR(100),
      differently_abled VARCHAR(100),
      health_issues TEXT,
      aadhaar_number VARCHAR(50),
      citizenship VARCHAR(100),
      preferable_timings VARCHAR(255),
      passport_available BOOLEAN DEFAULT FALSE,
      passport_expiry_date DATE,
      work_permit_details TEXT,
      criminal_charges TEXT,
      additional_info TEXT,
      facebook VARCHAR(500),
      linkedin VARCHAR(500),
      profile_image_id VARCHAR(255),
      profile_video_id VARCHAR(255),
      resume_id VARCHAR(255),
      full_time_offline BOOLEAN DEFAULT FALSE,
      full_time_online BOOLEAN DEFAULT FALSE,
      part_time_weekdays_offline BOOLEAN DEFAULT FALSE,
      part_time_weekdays_online BOOLEAN DEFAULT FALSE,
      part_time_weekends_offline BOOLEAN DEFAULT FALSE,
      part_time_weekends_online BOOLEAN DEFAULT FALSE,
      part_time_vacations_offline BOOLEAN DEFAULT FALSE,
      part_time_vacations_online BOOLEAN DEFAULT FALSE,
      school_college_university_offline BOOLEAN DEFAULT FALSE,
      school_college_university_online BOOLEAN DEFAULT FALSE,
      coaching_institute_offline BOOLEAN DEFAULT FALSE,
      coaching_institute_online BOOLEAN DEFAULT FALSE,
      Ed_TechCompanies_offline BOOLEAN DEFAULT FALSE,
      Ed_TechCompanies_online BOOLEAN DEFAULT FALSE,
      Home_Tutor_offline BOOLEAN DEFAULT FALSE,
      Home_Tutor_online BOOLEAN DEFAULT FALSE,
      Private_Tutor_offline BOOLEAN DEFAULT FALSE,
      Private_Tutor_online BOOLEAN DEFAULT FALSE,
      Group_Tutor_offline BOOLEAN DEFAULT FALSE,
      Group_Tutor_online BOOLEAN DEFAULT FALSE,
      Private_Tutions_online_online BOOLEAN DEFAULT FALSE,
      full_time_2_offline BOOLEAN DEFAULT FALSE,
      full_time_2_online BOOLEAN DEFAULT FALSE,
      part_time_weekdays_2_offline BOOLEAN DEFAULT FALSE,
      part_time_weekdays_2_online BOOLEAN DEFAULT FALSE,
      part_time_weekends_2_offline BOOLEAN DEFAULT FALSE,
      part_time_weekends_2_online BOOLEAN DEFAULT FALSE,
      part_time_vacations_2_offline BOOLEAN DEFAULT FALSE,
      part_time_vacations_2_online BOOLEAN DEFAULT FALSE,
      tuitions_2_offline BOOLEAN DEFAULT FALSE,
      tuitions_2_online BOOLEAN DEFAULT FALSE,
      Job_Type VARCHAR(100),
      expected_salary DECIMAL(12,2),
      teaching_designations TEXT,
      teaching_curriculum TEXT,
      teaching_subjects TEXT,
      teaching_grades TEXT,
      teaching_coreExpertise TEXT,
      administrative_designations TEXT,
      administrative_curriculum TEXT,
      teaching_administrative_designations TEXT,
      teaching_administrative_curriculum TEXT,
      teaching_administrative_subjects TEXT,
      teaching_administrative_grades TEXT,
      teaching_administrative_coreExpertise TEXT,
      preferred_country VARCHAR(100),
      preferred_state VARCHAR(100),
      preferred_city VARCHAR(100),
      notice_period VARCHAR(100),
      job_preferences_created_at DATETIME,
      education_details_json LONGTEXT,
      total_experience_years INT DEFAULT 0,
      total_experience_months INT DEFAULT 0,
      teaching_experience_years INT DEFAULT 0,
      teaching_experience_months INT DEFAULT 0,
      teaching_exp_fulltime_years INT DEFAULT 0,
      teaching_exp_fulltime_months INT DEFAULT 0,
      teaching_exp_partime_years INT DEFAULT 0,
      teaching_exp_partime_months INT DEFAULT 0,
      administration_fulltime_years INT DEFAULT 0,
      administration_fulltime_months INT DEFAULT 0,
      administration_partime_years INT DEFAULT 0,
      administration_partime_months INT DEFAULT 0,
      administration_parttime_years INT DEFAULT 0,
      administration_parttime_months INT DEFAULT 0,
      anyrole_fulltime_years INT DEFAULT 0,
      anyrole_fulltime_months INT DEFAULT 0,
      anyrole_partime_years INT DEFAULT 0,
      anyrole_parttime_months INT DEFAULT 0,
      Ed_Tech_Company TEXT,
      on_line TEXT,
      coaching_tuitions_center TEXT,
      group_tuitions TEXT,
      private_tuitions TEXT,
      home_tuitions TEXT,
      PRIMARY KEY (userId),
      INDEX idx_firebase_uid (firebase_uid),
      INDEX idx_email (email)
    )
  `);
};

const fetchByUserId = async (connection, userId) => {
  const [rows] = await connection.execute(
    `SELECT * FROM ${TABLE_NAME} WHERE userId = ? LIMIT 1`,
    [userId],
  );
  return rows && rows[0] ? formatRow(rows[0]) : null;
};

const getProfiles = async (event) => {
  const params = event.queryStringParameters || {};
  const userId = parseUserId(params.userId ?? params.user_id ?? params.id);
  const firebaseUid = trimStr(params.firebase_uid ?? params.firebaseUid, 255);
  const email = trimStr(params.email, 255);
  const q = trimStr(params.q ?? params.search, 120);
  const limit = Math.min(Math.max(parseIntValue(params.limit) || 50, 1), 200);
  const offset = Math.max(parseIntValue(params.offset) || 0, 0);

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    if (userId) {
      const profile = await fetchByUserId(connection, userId);
      if (!profile) return response(404, { message: 'Profile not found' });
      return response(200, { profile });
    }

    let sql = `SELECT * FROM ${TABLE_NAME} WHERE 1 = 1`;
    const values = [];
    if (firebaseUid) {
      sql += ' AND firebase_uid = ?';
      values.push(firebaseUid);
    }
    if (email) {
      sql += ' AND email = ?';
      values.push(email);
    }
    if (q) {
      sql += ' AND (fullName LIKE ? OR email LIKE ? OR callingNumber LIKE ?)';
      const like = `%${q}%`;
      values.push(like, like, like);
    }
    sql += ` ORDER BY fullName ASC, userId ASC LIMIT ${limit} OFFSET ${offset}`;

    const [rows] = await connection.execute(sql, values);
    const profiles = (rows || []).map(formatRow);
    if ((firebaseUid || email) && profiles.length === 1) {
      return response(200, { profile: profiles[0] });
    }
    return response(200, { count: profiles.length, limit, offset, profiles });
  } finally {
    if (connection) connection.release();
  }
};

const upsertProfile = async (event, { requireExisting = false } = {}) => {
  const body = parseBody(event);
  if (body == null) return response(400, { message: 'Invalid JSON body' });

  const params = event.queryStringParameters || {};
  const userId = parseUserId(body.userId ?? body.user_id ?? params.userId ?? params.user_id);
  if (!userId) return response(400, { message: 'userId is required' });

  const fields = fieldsFromBody(body, { includeUserId: false });
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const existing = await fetchByUserId(connection, userId);

    if (!existing) {
      if (requireExisting) return response(404, { message: 'Profile not found' });
      const insertCols = ['userId', ...Object.keys(fields)];
      const insertVals = [userId, ...Object.values(fields)];
      const placeholders = insertCols.map(() => '?').join(', ');
      const colSql = insertCols.map((col) => `\`${col}\``).join(', ');
      await connection.execute(
        `INSERT INTO ${TABLE_NAME} (${colSql}) VALUES (${placeholders})`,
        insertVals,
      );
      const profile = await fetchByUserId(connection, userId);
      return response(201, { message: 'Profile created', profile });
    }

    const updateKeys = Object.keys(fields);
    if (!updateKeys.length) {
      return response(200, { message: 'No fields to update', profile: existing });
    }
    const setSql = updateKeys.map((col) => `\`${col}\` = ?`).join(', ');
    await connection.execute(`UPDATE ${TABLE_NAME} SET ${setSql} WHERE userId = ?`, [
      ...updateKeys.map((col) => fields[col]),
      userId,
    ]);
    const profile = await fetchByUserId(connection, userId);
    return response(200, { message: 'Profile updated', profile });
  } finally {
    if (connection) connection.release();
  }
};

const deleteProfile = async (event) => {
  const params = event.queryStringParameters || {};
  const body = parseBody(event) || {};
  const userId = parseUserId(params.userId ?? params.user_id ?? params.id ?? body.userId ?? body.user_id);
  if (!userId) return response(400, { message: 'userId is required' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE userId = ?`, [userId]);
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Profile not found' });
    }
    return response(200, { message: 'Profile deleted', userId });
  } finally {
    if (connection) connection.release();
  }
};

function requireWriteAuth(event) {
  const headers = event?.headers || {};
  const auth = String(headers.Authorization || headers.authorization || '').trim();
  if (!/^Bearer\s+\S+/i.test(auth)) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }
}

export const handler = async (event) => {
  const method = httpMethodOf(event);
  if (method === 'OPTIONS') return response(200, { message: 'CORS OK' });
  try {
    if (method === 'GET') return await getProfiles(event);
    if (method === 'POST') return await upsertProfile(event, { requireExisting: false });
    requireWriteAuth(event);
    if (method === 'PUT') return await upsertProfile(event, { requireExisting: true });
    if (method === 'DELETE') return await deleteProfile(event);
    return response(405, { message: 'Method Not Allowed' });
  } catch (error) {
    console.error('fullProfile request failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Internal Server Error',
    });
  }
};
