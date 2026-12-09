import AWS from 'aws-sdk';
import { requireCrmUser } from './crmJwt.js';
import { buildAttendanceEmail, formatAttendanceDate } from './attendanceEmailTemplate.js';

const ses = new AWS.SES({ region: 'us-east-1' });
const fromEmail = process.env.ATTENDANCE_FROM_EMAIL || 'info@clatutor.com';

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

const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  if (event.httpMethod !== 'POST') return response(405, { message: 'Method Not Allowed' });

  try {
    const user = requireCrmUser(event);
    if (user.userType !== 'admin') {
      return response(403, { message: 'Only a CRM admin can send test emails' });
    }

    let data;
    try {
      data = JSON.parse(event.body || '{}');
    } catch (_) {
      return response(400, { message: 'Invalid JSON body' });
    }

    const to = String(data.email || data.to || '').trim();
    const studentName = String(data.name || 'Test Student').trim().slice(0, 100);
    const batch = String(data.batch || '').trim().slice(0, 50);
    const branch = String(data.branch || '').trim().slice(0, 50);
    const status = String(data.status || 'absent').trim().toLowerCase();
    const attendanceDate = formatAttendanceDate(data.attendance_date);
    if (!validEmail(to)) return response(400, { message: 'A valid email is required' });
    if (!['present', 'absent'].includes(status)) {
      return response(400, { message: 'status must be present or absent' });
    }
    if (!batch || !branch || !attendanceDate) {
      return response(400, {
        message: 'batch, branch, and attendance_date (YYYY-MM-DD) are required',
      });
    }

    const message = buildAttendanceEmail({
      studentName,
      batch,
      branch,
      attendanceDate: data.attendance_date,
      status,
      fromEmail,
    });

    const result = await ses
      .sendEmail({
        Source: fromEmail,
        ReplyToAddresses: [fromEmail],
        Destination: { ToAddresses: [to] },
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
      message: `Attendance ${status} email sent successfully`,
      to,
      from: fromEmail,
      messageId: result.MessageId || null,
    });
  } catch (error) {
    console.error('Attendance email test failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Failed to send test email',
    });
  }
};
