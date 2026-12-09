import AWS from 'aws-sdk';
import { requireCrmUser } from './crmJwt.js';
import { buildFeeDueEmail } from './feeDueEmailTemplate.js';
import { FEE_DUE_KINDS, formatDisplayDate, validEmail } from './feeDueEmailLogic.js';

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

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });
  if (event.httpMethod !== 'POST') return response(405, { message: 'Method Not Allowed' });

  try {
    const user = requireCrmUser(event);
    if (user.userType !== 'admin') {
      return response(403, { message: 'Only a CRM admin can send test fee emails' });
    }

    let data;
    try {
      data = JSON.parse(event.body || '{}');
    } catch (_) {
      return response(400, { message: 'Invalid JSON body' });
    }

    const to = String(data.email || data.to || '').trim();
    const kind = String(data.kind || 'due').trim().toLowerCase();
    const studentName = String(data.name || 'Test Student').trim().slice(0, 100);
    const batch = String(data.batch || 'CLAT 2027').trim().slice(0, 50);
    const branch = String(data.branch || 'Malleshwaram').trim().slice(0, 50);
    const dueDate = data.due_date || data.dueDate;
    const displayDate = formatDisplayDate(dueDate);

    if (!validEmail(to)) return response(400, { message: 'A valid email is required' });
    if (!FEE_DUE_KINDS.includes(kind)) {
      return response(400, { message: 'kind must be before, due, or after' });
    }
    if (!displayDate) {
      return response(400, { message: 'due_date (YYYY-MM-DD) is required' });
    }

    const message = buildFeeDueEmail({
      kind,
      studentName,
      batch,
      branch,
      dueDate,
      installmentNumber: data.installmentNumber || 1,
      installmentAmount: data.amount || data.installmentAmount || 25000,
      balance: data.balance || 25000,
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
      message: `Fee ${kind} email sent successfully`,
      to,
      from: fromEmail,
      kind,
      messageId: result.MessageId || null,
    });
  } catch (error) {
    console.error('Fee due email test failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Failed to send test fee email',
    });
  }
};
