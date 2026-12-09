import AWS from 'aws-sdk';
import { pool } from './database.js';
import { buildFeeDueEmail } from './feeDueEmailTemplate.js';
import {
  FEE_DUE_KINDS,
  isInstallmentStillUnpaid,
  validEmail,
} from './feeDueEmailLogic.js';

const ses = new AWS.SES({ region: 'us-east-1' });
const fromEmail = process.env.ATTENDANCE_FROM_EMAIL || 'info@clatutor.com';

const loadStudentReceipts = async (studentId) => {
  const sid = String(studentId || '').trim();
  if (!sid) return [];
  if (sid.startsWith('n:')) {
    const name = sid.slice(2);
    const [rows] = await pool.execute(
      `SELECT id, student_id, name, email, batch, branch, tution_fess, amount_paid,
              installment_plan, payment_history, created_at, payment_date, receipt_date
       FROM fees WHERE LOWER(TRIM(name)) = ?`,
      [name],
    );
    return rows || [];
  }
  const [rows] = await pool.execute(
    `SELECT id, student_id, name, email, batch, branch, tution_fess, amount_paid,
            installment_plan, payment_history, created_at, payment_date, receipt_date
     FROM fees WHERE student_id = ?`,
    [sid],
  );
  return rows || [];
};

const processNotification = async (notificationId) => {
  const [claim] = await pool.execute(
    `UPDATE fee_due_notifications
     SET status = 'processing', attempts = attempts + 1, error_message = NULL
     WHERE id = ?
       AND (
         status IN ('pending', 'failed', 'queue_failed')
         OR (status = 'processing' AND updated_at < DATE_SUB(NOW(), INTERVAL 2 MINUTE))
       )`,
    [notificationId],
  );
  if (!claim.affectedRows) return;

  try {
    const [rows] = await pool.execute(
      `SELECT * FROM fee_due_notifications WHERE id = ? LIMIT 1`,
      [notificationId],
    );
    const notification = rows[0];
    if (!notification) return;

    if (!FEE_DUE_KINDS.includes(notification.kind)) {
      await pool.execute(
        `UPDATE fee_due_notifications
         SET status = 'cancelled', error_message = 'Unknown reminder kind'
         WHERE id = ?`,
        [notificationId],
      );
      return;
    }

    const receipts = await loadStudentReceipts(notification.student_id);
    if (!isInstallmentStillUnpaid(receipts, notification.due_date)) {
      await pool.execute(
        `UPDATE fee_due_notifications
         SET status = 'cancelled', error_message = 'Fees already cleared for this installment'
         WHERE id = ?`,
        [notificationId],
      );
      return;
    }

    if (!validEmail(notification.recipient_email)) {
      await pool.execute(
        `UPDATE fee_due_notifications
         SET status = 'skipped', error_message = 'No valid student email'
         WHERE id = ?`,
        [notificationId],
      );
      return;
    }

    const message = buildFeeDueEmail({
      kind: notification.kind,
      studentName: notification.student_name,
      batch: notification.batch,
      branch: notification.branch,
      dueDate: notification.due_date,
      installmentNumber: notification.installment_number,
      installmentAmount: notification.installment_amount,
      balance: notification.balance,
      fromEmail,
    });

    const result = await ses
      .sendEmail({
        Source: fromEmail,
        ReplyToAddresses: [fromEmail],
        Destination: { ToAddresses: [notification.recipient_email] },
        Message: {
          Subject: { Data: message.subject, Charset: 'UTF-8' },
          Body: {
            Text: { Data: message.text, Charset: 'UTF-8' },
            Html: { Data: message.html, Charset: 'UTF-8' },
          },
        },
      })
      .promise();

    await pool.execute(
      `UPDATE fee_due_notifications
       SET status = 'sent', ses_message_id = ?, sent_at = NOW(), error_message = NULL
       WHERE id = ?`,
      [result.MessageId || null, notificationId],
    );
  } catch (error) {
    await pool.execute(
      `UPDATE fee_due_notifications
       SET status = 'failed', error_message = ?
       WHERE id = ?`,
      [String(error.message || error).slice(0, 2000), notificationId],
    );
    throw error;
  }
};

export const handler = async (event) => {
  for (const record of event.Records || []) {
    const data = JSON.parse(record.body || '{}');
    const notificationId = Number(data.notificationId);
    if (!Number.isFinite(notificationId) || notificationId <= 0) continue;
    await processNotification(notificationId);
  }
  return { processed: event.Records?.length || 0 };
};
