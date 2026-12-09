/**
 * Today's birthdays and CRM birthday-wish email.
 * GET  /birthdayWish  — public, name / branch / photo / dob only
 * POST /birthdayWish  — CRM JWT, { student_id } sends the wish
 */
import AWS from 'aws-sdk';
import { pool } from './database.js';
import { requireCrmUser } from './crmJwt.js';
import { buildBirthdayEmail } from './birthdayEmailTemplate.js';

const ses = new AWS.SES({ region: 'us-east-1' });
const fromEmail = process.env.ATTENDANCE_FROM_EMAIL || 'info@clatutor.com';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const response = (statusCode, body) => ({
  statusCode,
  headers: corsHeaders,
  body: JSON.stringify(body),
});

const parseBody = (event) => {
  try {
    const raw = typeof event.body === 'string' ? JSON.parse(event.body || '{}') : event.body || {};
    return raw && typeof raw === 'object' ? raw : {};
  } catch (_) {
    return null;
  }
};

const istToday = () => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const pick = (type) => Number(parts.find((part) => part.type === type)?.value || 0);
  return { year: pick('year'), month: pick('month'), day: pick('day') };
};

const isDropped = (value) => {
  if (value === true || value === 1) return true;
  const text = String(value == null ? '' : value).trim().toLowerCase();
  return text === '1' || text === 'true' || text === 'yes';
};

const photoValue = (value) => {
  if (value == null || value === '') return '';
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const dobDate = (value) => {
  if (!value) return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, '0');
    const d = String(value.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const text = String(value).trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : '';
};

const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

const mapPublic = (row, today) => ({
  student_id: row.student_id,
  name: row.name || '',
  branch: row.branch || '',
  batch: row.batch || '',
  img_url: photoValue(row.img_url),
  dob: dobDate(row.dob),
  birthday: `${String(today.day).padStart(2, '0')} ${new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, today.month - 1, today.day)))}`,
});

const listBirthdays = async () => {
  const today = istToday();
  const [rows] = await pool.execute(
    `SELECT student_id, name, branch, batch, img_url, dob, isDrop
     FROM student_general_info
     WHERE dob IS NOT NULL
       AND MONTH(dob) = ?
       AND DAY(dob) = ?
     ORDER BY name ASC, student_id ASC`,
    [today.month, today.day],
  );
  const people = (rows || []).filter((row) => !isDropped(row.isDrop)).map((row) => mapPublic(row, today));
  return response(200, { date: today, birthdays: people });
};

const sendWish = async (event) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });
  const studentId = parseInt(String(body.student_id || '').trim(), 10);
  if (!Number.isFinite(studentId) || studentId <= 0) {
    return response(400, { message: 'student_id is required' });
  }

  const today = istToday();
  const [rows] = await pool.execute(
    `SELECT student_id, name, email, branch, batch, dob, isDrop
     FROM student_general_info
     WHERE student_id = ?
     LIMIT 1`,
    [studentId],
  );
  const student = rows && rows[0];
  if (!student || isDropped(student.isDrop)) {
    return response(404, { message: 'Student not found' });
  }
  const born = dobDate(student.dob);
  const parts = born.split('-');
  if (Number(parts[1]) !== today.month || Number(parts[2]) !== today.day) {
    return response(400, { message: 'This student does not have a birthday today' });
  }
  const email = String(student.email || '').trim();
  if (!validEmail(email)) {
    return response(400, { message: 'This student does not have an email address' });
  }

  const message = buildBirthdayEmail({
    studentName: student.name,
    branch: student.branch,
    fromEmail,
  });
  await ses
    .sendEmail({
      Source: fromEmail,
      ReplyToAddresses: [fromEmail],
      Destination: { ToAddresses: [email] },
      Message: {
        Subject: { Data: message.subject, Charset: 'UTF-8' },
        Body: {
          Text: { Data: message.text, Charset: 'UTF-8' },
          Html: { Data: message.html, Charset: 'UTF-8' },
        },
      },
    })
    .promise();

  return response(200, {
    message: `Birthday wish sent to ${student.name || 'the student'}`,
    student_id: student.student_id,
  });
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  try {
    if (event.httpMethod === 'GET') return await listBirthdays();
    if (event.httpMethod === 'POST') {
      requireCrmUser(event);
      return await sendWish(event);
    }
    return response(405, { message: 'Method Not Allowed' });
  } catch (error) {
    console.error('birthdayWish request failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Could not send the birthday wish',
    });
  }
};
