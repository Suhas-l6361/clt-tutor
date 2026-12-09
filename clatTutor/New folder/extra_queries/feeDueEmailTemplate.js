import { formatDisplayDate, formatInr, ordinal } from './feeDueEmailLogic.js';

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

const KIND_COPY = {
  before: {
    headerMeta: 'Fee reminder',
    statusLabel: 'Due tomorrow',
    subjectPrefix: 'Fee reminder: installment due tomorrow',
    hero: 'Your installment is due tomorrow',
    intro:
      'This is a courtesy reminder that a scheduled tuition installment is due tomorrow. Please arrange payment if it has not already been cleared.',
    note: 'Paying on or before the due date keeps the student account in good standing.',
    preheader: 'Tuition installment due tomorrow.',
    statusBackground: '#fffbeb',
    statusBorder: '#fde68a',
    statusAccent: '#d97706',
    statusText: '#b45309',
    statusMuted: '#92400e',
  },
  due: {
    headerMeta: 'Fee reminder',
    statusLabel: 'Due today',
    subjectPrefix: 'Fee reminder: installment due today',
    hero: 'Your installment is due today',
    intro:
      'Today is the scheduled due date for this tuition installment. If payment has already been made, please ignore this message.',
    note: 'Kindly complete the payment today to avoid an overdue reminder.',
    preheader: 'Tuition installment is due today.',
    statusBackground: '#eff6ff',
    statusBorder: '#bfdbfe',
    statusAccent: '#2563eb',
    statusText: '#1d4ed8',
    statusMuted: '#1e40af',
  },
  after: {
    headerMeta: 'Fee overdue',
    statusLabel: 'Overdue',
    subjectPrefix: 'Fee overdue: installment payment pending',
    hero: 'This installment is now overdue',
    intro:
      'Our records show that yesterday’s scheduled installment is still outstanding. Please clear the dues at the earliest.',
    note: 'If you have already paid, contact CLATutor so we can update the fee record.',
    preheader: 'Yesterday’s tuition installment is still unpaid.',
    statusBackground: '#fff5f5',
    statusBorder: '#fecaca',
    statusAccent: '#dc2626',
    statusText: '#c81e1e',
    statusMuted: '#9f1239',
  },
};

export const buildFeeDueEmail = ({
  kind = 'due',
  studentName,
  batch,
  branch,
  dueDate,
  installmentNumber,
  installmentAmount,
  balance,
  fromEmail = 'info@clatutor.com',
}) => {
  const copy = KIND_COPY[kind] || KIND_COPY.due;
  const name = String(studentName || 'Student').trim();
  const date = formatDisplayDate(dueDate);
  const amount = formatInr(installmentAmount);
  const balanceLabel = formatInr(balance);
  const installmentLabel = installmentNumber
    ? `${ordinal(installmentNumber)} installment`
    : 'Fee installment';
  const safeName = escapeHtml(name);
  const safeBatch = escapeHtml(batch || '—');
  const safeBranch = escapeHtml(branch || '—');
  const safeDate = escapeHtml(date || '—');
  const safeAmount = escapeHtml(amount || '—');
  const safeBalance = escapeHtml(balanceLabel || '—');
  const safeInstallment = escapeHtml(installmentLabel);
  const safeFrom = escapeHtml(fromEmail);
  const subject = date ? `${copy.subjectPrefix} (${date})` : copy.subjectPrefix;

  const text = [
    `Dear ${name},`,
    '',
    copy.hero.toUpperCase(),
    '',
    copy.intro,
    '',
    `Installment: ${installmentLabel}`,
    `Due date: ${date}`,
    amount ? `Installment amount: ${amount}` : '',
    balanceLabel ? `Outstanding balance: ${balanceLabel}` : '',
    `Batch: ${batch || '—'}`,
    `Branch: ${branch || '—'}`,
    '',
    copy.note,
    '',
    'Regards,',
    'CLATutor Accounts',
    fromEmail,
  ]
    .filter((line) => line !== '')
    .join('\n');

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
    ${escapeHtml(copy.preheader)} ${safeName} · ${safeDate}.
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
                    ${escapeHtml(copy.headerMeta)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="content-pad" style="padding:34px 32px 18px;">
              <div style="font-size:15px;color:#556274;">Dear ${safeName},</div>
              <div class="hero-title" style="margin-top:10px;font-size:28px;line-height:1.25;font-weight:800;letter-spacing:-0.5px;color:#111827;">${escapeHtml(copy.hero)}</div>
              <div style="margin-top:10px;font-size:15px;line-height:1.65;color:#657286;">
                ${escapeHtml(copy.intro)}
              </div>
            </td>
          </tr>
          <tr>
            <td class="content-pad" style="padding:10px 32px 24px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${copy.statusBackground};border:1px solid ${copy.statusBorder};border-radius:14px;">
                <tr>
                  <td class="mobile-block" style="padding:22px 24px;border-left:5px solid ${copy.statusAccent};">
                    <div style="font-size:11px;font-weight:800;color:${copy.statusMuted};letter-spacing:1.2px;text-transform:uppercase;">Status</div>
                    <div style="margin-top:5px;font-size:28px;line-height:1.1;font-weight:900;letter-spacing:-0.4px;color:${copy.statusText};">${escapeHtml(copy.statusLabel)}</div>
                  </td>
                  <td class="mobile-block status-date" align="right" style="padding:22px 24px;">
                    <div style="font-size:11px;font-weight:800;color:${copy.statusMuted};letter-spacing:1px;text-transform:uppercase;">Due date</div>
                    <div style="margin-top:7px;font-size:17px;font-weight:800;color:#111827;">${safeDate}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="content-pad" style="padding:0 32px 26px;">
              <div style="margin-bottom:10px;font-size:12px;font-weight:800;color:#4b5563;letter-spacing:1px;text-transform:uppercase;">Payment details</div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid #e5e7eb;">
                <tr>
                  <td class="detail-label" style="padding:16px 4px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#6b7280;width:32%;">Installment</td>
                  <td align="right" style="padding:16px 4px;border-bottom:1px solid #e5e7eb;font-size:15px;font-weight:700;color:#111827;">${safeInstallment}</td>
                </tr>
                <tr>
                  <td class="detail-label" style="padding:16px 4px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#6b7280;">Amount</td>
                  <td align="right" style="padding:16px 4px;border-bottom:1px solid #e5e7eb;font-size:15px;font-weight:700;color:#111827;">${safeAmount}</td>
                </tr>
                <tr>
                  <td class="detail-label" style="padding:16px 4px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#6b7280;">Outstanding</td>
                  <td align="right" style="padding:16px 4px;border-bottom:1px solid #e5e7eb;font-size:15px;font-weight:700;color:#111827;">${safeBalance}</td>
                </tr>
                <tr>
                  <td class="detail-label" style="padding:16px 4px;border-bottom:1px solid #e5e7eb;font-size:14px;color:#6b7280;">Batch</td>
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
                    <strong style="color:#1f2937;">Need help?</strong><br>
                    ${escapeHtml(copy.note)}
                  </td>
                  <td class="mobile-block contact-action" align="right" style="padding:18px 20px;">
                    <a class="contact-button" href="mailto:${safeFrom}?subject=Fee%20payment%20query" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-size:13px;font-weight:800;padding:12px 18px;border-radius:8px;white-space:nowrap;">Contact accounts</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background:#f8fafc;border-top:1px solid #e5e7eb;text-align:center;">
              <div style="font-size:12px;color:#7b8798;">Sent by <strong style="color:#364152;">CLATutor Accounts</strong></div>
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
