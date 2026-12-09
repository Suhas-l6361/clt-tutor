import AWS from 'aws-sdk';
import { pool } from './database.js';
import { buildAttendanceEmail } from './attendanceEmailTemplate.js';

const ses = new AWS.SES({ region: 'us-east-1' });
const fromEmail = process.env.ATTENDANCE_FROM_EMAIL || 'info@clatutor.com';

const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

const processNotification = async (notificationId) => {
  const [claim] = await pool.execute(
    `UPDATE attendance_notifications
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
      `SELECT n.*, a.status AS current_attendance_status
       FROM attendance_notifications n
       LEFT JOIN attendance a
         ON a.attendance_date = n.attendance_date
        AND a.batch = n.batch
        AND a.branch = n.branch
        AND a.target_year = n.target_year
        AND a.student_id = n.student_id
       WHERE n.id = ?
       LIMIT 1`,
      [notificationId],
    );
    const notification = rows[0];
    if (!notification) return;

    if (!['present', 'absent'].includes(notification.current_attendance_status)) {
      await pool.execute(
        `UPDATE attendance_notifications
         SET status = 'cancelled', error_message = 'Attendance record is no longer available'
         WHERE id = ?`,
        [notificationId],
      );
      return;
    }

    if (!validEmail(notification.recipient_email)) {
      await pool.execute(
        `UPDATE attendance_notifications
         SET status = 'skipped', error_message = 'No valid student email'
         WHERE id = ?`,
        [notificationId],
      );
      return;
    }

    const message = buildAttendanceEmail({
      studentName: notification.student_name,
      batch: notification.batch,
      branch: notification.branch,
      attendanceDate: notification.attendance_date,
      status: notification.current_attendance_status,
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
      `UPDATE attendance_notifications
       SET status = 'sent', ses_message_id = ?, sent_at = NOW(), error_message = NULL
       WHERE id = ?`,
      [result.MessageId || null, notificationId],
    );
  } catch (error) {
    await pool.execute(
      `UPDATE attendance_notifications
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
