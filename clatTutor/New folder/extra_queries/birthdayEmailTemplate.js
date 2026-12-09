const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

export const buildBirthdayEmail = ({
  studentName,
  branch,
  fromEmail = 'info@clatutor.com',
}) => {
  const name = String(studentName || 'Student').trim() || 'Student';
  const safeName = escapeHtml(name);
  const safeBranch = escapeHtml(branch || 'CLATutor');
  const safeFrom = escapeHtml(fromEmail);
  const subject = `Happy Birthday, ${name}!`;

  const text = [
    `Dear ${name},`,
    '',
    'HAPPY BIRTHDAY',
    '',
    'The CLATutor team wishes you a wonderful birthday.',
    'May this year bring you focus, confidence, and success in your preparation.',
    '',
    `Branch: ${branch || 'CLATutor'}`,
    '',
    'With warm wishes,',
    'CLATutor',
    fromEmail,
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#fff7ed;font-family:Arial,Helvetica,sans-serif;color:#111827;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    Happy birthday, ${safeName}. Warm wishes from CLATutor.
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#fff7ed;">
    <tr>
      <td align="center" style="padding:36px 12px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:640px;background:#ffffff;border:1px solid #f3e2c2;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:22px 32px;background:#0b1220;border-bottom:4px solid #f5c518;">
              <span style="display:inline-block;width:34px;height:34px;line-height:34px;text-align:center;background:#f5c518;color:#0b1220;border-radius:8px;font-size:16px;font-weight:900;vertical-align:middle;">C</span>
              <span style="display:inline-block;margin-left:10px;color:#ffffff;font-size:22px;font-weight:800;letter-spacing:-0.4px;vertical-align:middle;">CLATutor</span>
            </td>
          </tr>
          <tr>
            <td style="padding:34px 32px 12px;text-align:center;">
              <div style="font-size:13px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:#b45309;">A note for you</div>
              <div style="margin-top:10px;font-size:32px;line-height:1.2;font-weight:800;letter-spacing:-0.6px;color:#111827;">Happy birthday, ${safeName}</div>
              <div style="margin-top:12px;font-size:16px;line-height:1.7;color:#57534e;">
                The whole CLATutor team is glad you are with us. We hope this year gives you calm focus, strong results, and a day that feels properly celebrated.
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 32px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#fffbeb;border:1px solid #fde68a;border-radius:14px;">
                <tr>
                  <td style="padding:22px 24px;border-left:5px solid #f5c518;">
                    <div style="font-size:11px;font-weight:800;letter-spacing:1.2px;text-transform:uppercase;color:#92400e;">From your branch</div>
                    <div style="margin-top:6px;font-size:20px;font-weight:800;color:#111827;">${safeBranch}</div>
                    <div style="margin-top:8px;font-size:14px;line-height:1.6;color:#78716c;">Keep going. Your preparation matters, and so does today.</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:0 32px 28px;font-size:14px;line-height:1.6;color:#6b7280;">
              With warm wishes,<br>
              <strong style="color:#111827;">CLATutor</strong><br>
              ${safeFrom}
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
