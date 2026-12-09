const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

export const formatAttendanceDate = (value) => {
  const raw =
    value instanceof Date
      ? value.toISOString().slice(0, 10)
      : String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return '';
  const date = new Date(`${raw}T00:00:00Z`);
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

export const buildAttendanceEmail = ({
  studentName,
  batch,
  branch,
  attendanceDate,
  status = 'absent',
  fromEmail = 'info@clatutor.com',
}) => {
  const name = String(studentName || 'Student').trim();
  const date = formatAttendanceDate(attendanceDate);
  const isPresent = String(status).toLowerCase() === 'present';
  const statusLabel = isPresent ? 'Present' : 'Absent';
  const statusLower = statusLabel.toLowerCase();
  const statusBackground = isPresent ? '#f0fdf4' : '#fff5f5';
  const statusBorder = isPresent ? '#bbf7d0' : '#fecaca';
  const statusAccent = isPresent ? '#16a34a' : '#dc2626';
  const statusText = isPresent ? '#15803d' : '#c81e1e';
  const statusMuted = isPresent ? '#166534' : '#9f1239';
  const safeName = escapeHtml(name);
  const safeBatch = escapeHtml(batch);
  const safeBranch = escapeHtml(branch);
  const safeDate = escapeHtml(date);
  const safeFrom = escapeHtml(fromEmail);
  const subject = `Attendance Update: ${statusLabel} on ${date}`;

  const text = [
    `Dear ${name},`,
    '',
    `ATTENDANCE STATUS: ${statusLabel.toUpperCase()}`,
    '',
    `Date: ${date}`,
    `Batch: ${batch}`,
    `Branch: ${branch}`,
    '',
    `Our records show that ${name} was marked ${statusLower} for this session.`,
    'If you believe this was recorded incorrectly, please contact CLATutor.',
    '',
    'Regards,',
    'CLATutor Student Support',
    fromEmail,
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(subject)}</title>
  <style>
    @media only screen and (max-width: 520px) {
      .email-outer { padding: 0 !important; }
      .email-card { border-radius: 0 !important; border-left: 0 !important; border-right: 0 !important; }
      .email-header { padding: 18px 20px !important; }
      .header-meta { display: none !important; }
      .content-pad { padding-left: 20px !important; padding-right: 20px !important; }
      .hero-title { font-size: 24px !important; line-height: 1.3 !important; }
      .mobile-block {
        display: block !important;
        width: 100% !important;
        box-sizing: border-box !important;
        text-align: left !important;
      }
      .status-date { padding: 0 24px 22px !important; }
      .detail-label { width: 28% !important; }
      .contact-action { padding: 0 20px 18px !important; }
      .contact-button {
        display: block !important;
        width: 100% !important;
        box-sizing: border-box !important;
        text-align: center !important;
        padding: 14px 18px !important;
      }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#eef2f6;font-family:Arial,Helvetica,sans-serif;color:#111827;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${safeName} was marked ${statusLower} on ${safeDate}.
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#eef2f6;">
    <tr>
      <td class="email-outer" align="center" style="padding:36px 12px;">
        <table class="email-card" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:640px;background:#ffffff;border:1px solid #dfe5ec;border-radius:16px;overflow:hidden;">
          <tr>
            <td class="email-header" style="padding:22px 32px;background:#0b1220;border-bottom:4px solid #f5c518;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <span style="display:inline-block;width:34px;height:34px;line-height:34px;text-align:center;background:#f5c518;color:#0b1220;border-radius:8px;font-size:16px;font-weight:900;vertical-align:middle;">C</span>
                    <span style="display:inline-block;margin-left:10px;color:#ffffff;font-size:22px;font-weight:800;letter-spacing:-0.4px;vertical-align:middle;">CLATutor</span>
                  </td>
                  <td class="header-meta" align="right" style="color:#aeb8c7;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">
                    Attendance notification
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="content-pad" style="padding:34px 32px 18px;">
              <div style="font-size:15px;color:#556274;">Dear ${safeName},</div>
              <div class="hero-title" style="margin-top:10px;font-size:28px;line-height:1.25;font-weight:800;letter-spacing:-0.5px;color:#111827;">Your attendance has been updated</div>
              <div style="margin-top:10px;font-size:15px;line-height:1.65;color:#657286;">
                We are writing to let you know that your attendance for the session below was recorded as ${statusLower}.
              </div>
            </td>
          </tr>
          <tr>
            <td class="content-pad" style="padding:10px 32px 24px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${statusBackground};border:1px solid ${statusBorder};border-radius:14px;">
                <tr>
                  <td class="mobile-block" style="padding:22px 24px;border-left:5px solid ${statusAccent};">
                    <div style="font-size:11px;font-weight:800;color:${statusMuted};letter-spacing:1.2px;text-transform:uppercase;">Status</div>
                    <div style="margin-top:5px;font-size:30px;line-height:1;font-weight:900;letter-spacing:-0.4px;color:${statusText};">${statusLabel}</div>
                  </td>
                  <td class="mobile-block status-date" align="right" style="padding:22px 24px;">
                    <div style="font-size:11px;font-weight:800;color:${statusMuted};letter-spacing:1px;text-transform:uppercase;">Session date</div>
                    <div style="margin-top:7px;font-size:17px;font-weight:800;color:#111827;">${safeDate}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="content-pad" style="padding:0 32px 26px;">
              <div style="margin-bottom:10px;font-size:12px;font-weight:800;color:#4b5563;letter-spacing:1px;text-transform:uppercase;">Session details</div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid #e5e7eb;">
                <tr>
                  <td class="detail-label" style="padding:16px 4px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#6b7280;width:32%;">Batch</td>
                  <td align="right" style="padding:16px 4px;border-bottom:1px solid #e5e7eb;font-size:15px;font-weight:700;color:#111827;">${safeBatch}</td>
                </tr>
                <tr>
                  <td class="detail-label" style="padding:16px 4px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#6b7280;">Branch</td>
                  <td align="right" style="padding:16px 4px;border-bottom:1px solid #e5e7eb;font-size:15px;font-weight:700;color:#111827;">${safeBranch}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="content-pad" style="padding:0 32px 34px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
                <tr>
                  <td class="mobile-block" style="padding:18px 20px;font-size:14px;line-height:1.65;color:#475569;">
                    <strong style="color:#1f2937;">Is this incorrect?</strong><br>
                    Let us know and our team will review the attendance record.
                  </td>
                  <td class="mobile-block contact-action" align="right" style="padding:18px 20px;">
                    <a class="contact-button" href="mailto:${safeFrom}?subject=Attendance%20correction%20request" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-size:13px;font-weight:800;padding:12px 18px;border-radius:8px;white-space:nowrap;">Contact us</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background:#f8fafc;border-top:1px solid #e5e7eb;text-align:center;">
              <div style="font-size:12px;color:#7b8798;">Sent by <strong style="color:#364152;">CLATutor Student Support</strong></div>
              <div style="margin-top:6px;font-size:12px;"><a href="mailto:${safeFrom}" style="color:#4b5563;text-decoration:none;">${safeFrom}</a></div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
};
