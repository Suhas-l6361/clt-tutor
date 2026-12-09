import AWS from 'aws-sdk';
import { pool } from './database.js';
import { requireCrmUser } from './crmJwt.js';

const sqs = new AWS.SQS({ region: process.env.AWS_REGION || 'ap-south-1' });
const queueUrl = process.env.ATTENDANCE_EMAIL_QUEUE_URL;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT',
  'Content-Type': 'application/json',
};

const response = (statusCode, body) => ({
  statusCode,
  headers: corsHeaders,
  body: JSON.stringify(body),
});

const clean = (value) => {
  const text = String(value ?? '').trim();
  return text || null;
};

const dateOnly = (value) => {
  const text = clean(value);
  if (!text) return null;
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
};

const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

const parseBody = (body) => {
  if (body && typeof body === 'object') return body;
  return JSON.parse(body || '{}');
};

const enforceBranch = (user, requestedBranch) => {
  const branch = clean(requestedBranch);
  if (!branch) return null;
  if (user.userType === 'counceler') {
    const assigned = clean(user.branch);
    if (!assigned || assigned.toLowerCase() !== branch.toLowerCase()) {
      const error = new Error('You can submit attendance only for your assigned branch');
      error.statusCode = 403;
      throw error;
    }
  }
  return branch;
};

const getAttendance = async (event, user) => {
  const params = event.queryStringParameters || {};
  const requestedBranch = clean(params.branch);
  const branch =
    user.userType === 'counceler' && !requestedBranch ? clean(user.branch) : enforceBranch(user, requestedBranch);
  const filters = {
    batch: clean(params.batch),
    branch,
    targetYear: clean(params.targetYear ?? params.target_year),
    studentId: clean(params.student_id ?? params.studentId),
    status: clean(params.status)?.toLowerCase(),
    attendanceDate: dateOnly(params.attendance_date ?? params.attendanceDate),
    fromDate: dateOnly(params.from_date ?? params.fromDate),
    toDate: dateOnly(params.to_date ?? params.toDate),
  };

  let sql = `
    SELECT id, batch, branch, target_year, attendance_date, student_id, name,
           status, added_by, created_at
    FROM attendance
    WHERE 1 = 1
  `;
  const values = [];
  const clauses = [
    ['batch', filters.batch],
    ['branch', filters.branch],
    ['target_year', filters.targetYear],
    ['student_id', filters.studentId],
    ['attendance_date', filters.attendanceDate],
  ];
  clauses.forEach(([column, value]) => {
    if (value) {
      sql += ` AND ${column} = ?`;
      values.push(value);
    }
  });
  if (filters.fromDate) {
    sql += ' AND attendance_date >= ?';
    values.push(filters.fromDate);
  }
  if (filters.toDate) {
    sql += ' AND attendance_date <= ?';
    values.push(filters.toDate);
  }
  if (['present', 'absent'].includes(filters.status)) {
    sql += ' AND status = ?';
    values.push(filters.status);
  }
  sql += ' ORDER BY attendance_date DESC, batch, branch, student_id';

  const [rows] = await pool.execute(sql, values);
  return response(200, rows);
};

const updateAttendance = async (event, user) => {
  let data;
  try {
    data = parseBody(event.body);
  } catch (_) {
    return response(400, { message: 'Invalid JSON body' });
  }

  const attendanceId = Number(data.id ?? data.attendance_id);
  const nextStatus = clean(data.status)?.toLowerCase();
  const reason = clean(data.reason) || 'Manual correction from attendance history';
  if (!Number.isInteger(attendanceId) || attendanceId <= 0) {
    return response(400, { message: 'A valid attendance id is required' });
  }
  if (!['present', 'absent'].includes(nextStatus)) {
    return response(400, { message: 'status must be present or absent' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT id, attendance_date, batch, branch, target_year, student_id, name, status
       FROM attendance WHERE id = ? FOR UPDATE`,
      [attendanceId],
    );
    const record = rows[0];
    if (!record) {
      await connection.rollback();
      return response(404, { message: 'Attendance record not found' });
    }
    enforceBranch(user, record.branch);
    if (record.status === nextStatus) {
      await connection.rollback();
      return response(200, { message: 'Attendance status is already up to date', record });
    }

    await connection.execute(`UPDATE attendance SET status = ? WHERE id = ?`, [nextStatus, attendanceId]);
    await connection.execute(
      `INSERT INTO attendance_change_log
        (attendance_id, attendance_date, student_id, student_name, batch, branch, target_year,
         old_status, new_status, reason, changed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        attendanceId,
        record.attendance_date,
        record.student_id,
        record.name,
        record.batch,
        record.branch,
        record.target_year,
        record.status,
        nextStatus,
        reason,
        user.email || user.name || user.sub,
      ],
    );
    await connection.commit();
    return response(200, {
      message: `Attendance corrected to ${nextStatus}`,
      record: { ...record, status: nextStatus },
    });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const queueNotifications = async (notificationIds) => {
  if (!notificationIds.length) return { queued: 0, failed: 0 };
  if (!queueUrl) return { queued: 0, failed: notificationIds.length };

  let queued = 0;
  let failed = 0;
  for (let i = 0; i < notificationIds.length; i += 10) {
    const ids = notificationIds.slice(i, i + 10);
    try {
      const result = await sqs
        .sendMessageBatch({
          QueueUrl: queueUrl,
          Entries: ids.map((id) => ({
            Id: String(id),
            MessageBody: JSON.stringify({ notificationId: id }),
          })),
        })
        .promise();
      queued += result.Successful?.length || 0;
      failed += result.Failed?.length || 0;
      if (result.Failed?.length) {
        const failedIds = result.Failed.map((item) => Number(item.Id)).filter(Number.isFinite);
        if (failedIds.length) {
          await pool.query(
            `UPDATE attendance_notifications SET status = 'queue_failed'
             WHERE id IN (?) AND status = 'pending'`,
            [failedIds],
          );
        }
      }
    } catch (error) {
      console.error('Unable to queue attendance notifications:', error);
      failed += ids.length;
      await pool.query(
        `UPDATE attendance_notifications SET status = 'queue_failed'
         WHERE id IN (?) AND status = 'pending'`,
        [ids],
      );
    }
  }
  return { queued, failed };
};

const saveAttendance = async (event, user) => {
  let data;
  try {
    data = parseBody(event.body);
  } catch (_) {
    return response(400, { message: 'Invalid JSON body' });
  }

  const batch = clean(data.batch);
  const branch = enforceBranch(user, data.branch);
  const targetYear = clean(data.targetYear ?? data.target_year);
  const attendanceDate = dateOnly(data.attendance_date ?? data.attendanceDate);
  const records = Array.isArray(data.records) ? data.records : [];
  if (!batch || !branch || !targetYear || !attendanceDate) {
    return response(400, { message: 'batch, branch, targetYear, and attendance_date are required' });
  }
  if (!records.length || records.length > 200) {
    return response(400, { message: 'Provide between 1 and 200 attendance records' });
  }

  const normalized = [];
  const seen = new Set();
  for (const record of records) {
    const studentId = clean(record.student_id ?? record.studentId);
    const status = clean(record.status)?.toLowerCase();
    if (!studentId || seen.has(studentId) || !['present', 'absent'].includes(status)) {
      return response(400, { message: 'Every student must be marked exactly once as present or absent' });
    }
    seen.add(studentId);
    normalized.push({ studentId, name: clean(record.name), status });
  }

  const connection = await pool.getConnection();
  const notificationsToQueue = [];
  let skipped = 0;
  try {
    await connection.beginTransaction();
    await connection.execute(
      `DELETE FROM attendance
       WHERE attendance_date = ? AND batch = ? AND branch = ? AND target_year = ?`,
      [attendanceDate, batch, branch, targetYear],
    );

    for (const record of normalized) {
      await connection.execute(
        `INSERT INTO attendance
          (batch, branch, target_year, attendance_date, student_id, name, status, added_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          batch,
          branch,
          targetYear,
          attendanceDate,
          record.studentId,
          record.name,
          record.status,
          user.email || user.name || user.sub,
        ],
      );
    }

    if (normalized.length) {
      const placeholders = normalized.map(() => '?').join(',');
      const [students] = await connection.execute(
        `SELECT student_id, name, email
         FROM student_general_info
         WHERE student_id IN (${placeholders})`,
        normalized.map((record) => record.studentId),
      );
      const studentsById = new Map(students.map((student) => [String(student.student_id), student]));

      for (const record of normalized) {
        const student = studentsById.get(record.studentId);
        const recipient = clean(student?.email);
        const notificationStatus = validEmail(recipient) ? 'pending' : 'skipped';
        const [insert] = await connection.execute(
          `INSERT IGNORE INTO attendance_notifications
            (attendance_date, batch, branch, target_year, student_id, student_name,
             recipient_email, status, attempts)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
          [
            attendanceDate,
            batch,
            branch,
            targetYear,
            record.studentId,
            clean(student?.name) || record.name,
            recipient,
            notificationStatus,
          ],
        );

        if (insert.affectedRows && notificationStatus === 'pending') {
          notificationsToQueue.push(insert.insertId);
        } else if (insert.affectedRows && notificationStatus === 'skipped') {
          skipped += 1;
        } else {
          const [existing] = await connection.execute(
            `SELECT id, status FROM attendance_notifications
             WHERE attendance_date = ? AND batch = ? AND branch = ?
               AND target_year = ? AND student_id = ? LIMIT 1`,
            [attendanceDate, batch, branch, targetYear, record.studentId],
          );
          if (
            existing[0] &&
            (['failed', 'queue_failed'].includes(existing[0].status) ||
              (existing[0].status === 'skipped' && notificationStatus === 'pending'))
          ) {
            await connection.execute(
              `UPDATE attendance_notifications
               SET status = 'pending', recipient_email = ?, student_name = ?, error_message = NULL
               WHERE id = ?`,
              [recipient, clean(student?.name) || record.name, existing[0].id],
            );
            notificationsToQueue.push(existing[0].id);
          }
        }
      }
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  const queueResult = await queueNotifications(notificationsToQueue);
  const presentCount = normalized.filter((record) => record.status === 'present').length;
  const absentCount = normalized.length - presentCount;
  return response(200, {
    message:
      queueResult.failed > 0
        ? 'Attendance saved, but some email notifications could not be queued'
        : 'Attendance saved successfully',
    savedCount: normalized.length,
    presentCount,
    absentCount,
    emailsQueued: queueResult.queued,
    emailsSkipped: skipped,
    emailsFailedToQueue: queueResult.failed,
  });
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  try {
    const user = requireCrmUser(event);
    if (event.httpMethod === 'GET') return await getAttendance(event, user);
    if (event.httpMethod === 'POST') return await saveAttendance(event, user);
    if (event.httpMethod === 'PUT') return await updateAttendance(event, user);
    return response(405, { message: 'Method Not Allowed' });
  } catch (error) {
    console.error('Attendance request failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Internal Server Error',
    });
  }
};
