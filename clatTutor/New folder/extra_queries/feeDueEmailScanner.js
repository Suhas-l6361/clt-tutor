import AWS from 'aws-sdk';
import { pool } from './database.js';
import { requireCrmUser } from './crmJwt.js';
import {
  collectFeeDueReminders,
  todayIsoIst,
  validEmail,
} from './feeDueEmailLogic.js';

const sqs = new AWS.SQS({ region: process.env.AWS_REGION || 'ap-south-1' });
const queueUrl = process.env.FEE_DUE_EMAIL_QUEUE_URL;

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

const ensureSchema = async () => {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS fee_due_notifications (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      student_id VARCHAR(80) NOT NULL,
      student_name VARCHAR(100),
      recipient_email VARCHAR(255),
      branch VARCHAR(50),
      batch VARCHAR(50),
      due_date DATE NOT NULL,
      kind VARCHAR(20) NOT NULL,
      installment_number INT,
      installment_amount VARCHAR(50),
      balance VARCHAR(50),
      status VARCHAR(20) NOT NULL DEFAULT 'pending',
      ses_message_id VARCHAR(255),
      attempts INT NOT NULL DEFAULT 0,
      error_message TEXT,
      sent_at DATETIME,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_fee_due_email (student_id, due_date, kind),
      KEY idx_fee_due_status (status),
      KEY idx_fee_due_student (student_id)
    )
  `);
};

const loadFeeRows = async () => {
  const [rows] = await pool.execute(
    `SELECT id, student_id, name, email, phone, batch, branch,
            tution_fess, amount_paid, installment_plan, payment_history, created_at,
            payment_date, receipt_date
     FROM fees`,
  );
  return rows || [];
};

const loadStudentsById = async (studentIds) => {
  const ids = [...new Set((studentIds || []).map((id) => String(id || '').trim()).filter(Boolean))];
  const map = new Map();
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const placeholders = chunk.map(() => '?').join(',');
    const [rows] = await pool.execute(
      `SELECT student_id, name, email, branch
       FROM student_general_info
       WHERE student_id IN (${placeholders})`,
      chunk,
    );
    for (const row of rows || []) {
      map.set(String(row.student_id), row);
    }
  }
  return map;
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
            `UPDATE fee_due_notifications SET status = 'queue_failed'
             WHERE id IN (?) AND status = 'pending'`,
            [failedIds],
          );
        }
      }
    } catch (error) {
      console.error('Unable to queue fee due notifications:', error);
      failed += ids.length;
      await pool.query(
        `UPDATE fee_due_notifications SET status = 'queue_failed'
         WHERE id IN (?) AND status = 'pending'`,
        [ids],
      );
    }
  }
  return { queued, failed };
};

export const runFeeDueScan = async ({ dryRun = false, todayIso } = {}) => {
  await ensureSchema();
  const day = todayIso || todayIsoIst();
  const feeRows = await loadFeeRows();
  const studentIds = feeRows.map((row) => row.student_id).filter(Boolean);
  const studentById = await loadStudentsById(studentIds);
  const reminders = collectFeeDueReminders(feeRows, studentById, day);

  const counts = { before: 0, due: 0, after: 0, skippedNoEmail: 0, inserted: 0, alreadySent: 0 };
  const toQueue = [];
  const preview = [];

  for (const reminder of reminders) {
    counts[reminder.kind] += 1;
    const hasEmail = validEmail(reminder.recipientEmail);
    if (!hasEmail) counts.skippedNoEmail += 1;

    preview.push({
      studentId: reminder.studentId,
      studentName: reminder.studentName,
      kind: reminder.kind,
      dueDate: reminder.dueIso,
      email: reminder.recipientEmail || null,
    });

    if (dryRun) continue;

    const status = hasEmail ? 'pending' : 'skipped';
    const [insert] = await pool.execute(
      `INSERT IGNORE INTO fee_due_notifications
        (student_id, student_name, recipient_email, branch, batch, due_date, kind,
         installment_number, installment_amount, balance, status, attempts)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        reminder.studentId,
        reminder.studentName,
        reminder.recipientEmail || null,
        reminder.branch || null,
        reminder.batch || null,
        reminder.dueIso,
        reminder.kind,
        reminder.installmentNumber || null,
        reminder.installmentAmount != null ? String(reminder.installmentAmount) : null,
        reminder.balance != null ? String(Math.round(reminder.balance)) : null,
        status,
      ],
    );

    if (insert.affectedRows && status === 'pending') {
      counts.inserted += 1;
      toQueue.push(insert.insertId);
    } else if (!insert.affectedRows) {
      counts.alreadySent += 1;
    }
  }

  const queueResult = dryRun ? { queued: 0, failed: 0 } : await queueNotifications(toQueue);

  return {
    today: day,
    dryRun: !!dryRun,
    matched: reminders.length,
    before: counts.before,
    due: counts.due,
    after: counts.after,
    skippedNoEmail: counts.skippedNoEmail,
    inserted: counts.inserted,
    alreadyQueuedOrSent: counts.alreadySent,
    emailsQueued: queueResult.queued,
    emailsFailedToQueue: queueResult.failed,
    preview: dryRun ? preview : undefined,
  };
};

export const handler = async (event) => {
  if (event?.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });

  try {
    if (event?.httpMethod === 'POST') {
      const user = requireCrmUser(event);
      if (user.userType !== 'admin') {
        return response(403, { message: 'Only a CRM admin can run the fee due email scan' });
      }
      let body = {};
      try {
        body = event.body && typeof event.body === 'object' ? event.body : JSON.parse(event.body || '{}');
      } catch (_) {
        return response(400, { message: 'Invalid JSON body' });
      }
      const result = await runFeeDueScan({
        dryRun: !!body.dryRun,
        todayIso: body.today || body.todayIso || undefined,
      });
      return response(200, {
        message: result.dryRun ? 'Fee due email dry run complete' : 'Fee due emails queued',
        ...result,
      });
    }

    const result = await runFeeDueScan();
    console.log('Fee due email scan', result);
    return result;
  } catch (error) {
    console.error('Fee due email scan failed:', error);
    if (event?.httpMethod) {
      return response(error.statusCode || 500, {
        message: error.statusCode ? error.message : 'Failed to scan fee due emails',
      });
    }
    throw error;
  }
};
