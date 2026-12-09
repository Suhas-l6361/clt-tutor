import { google } from 'googleapis';

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

const parseServiceAccount = () => {
  const raw = process.env.GMAIL_SERVICE_ACCOUNT_JSON;
  if (!raw || !String(raw).trim()) {
    throw new Error(
      'Gmail sync is not configured. Set GMAIL_SERVICE_ACCOUNT_JSON on the emailInbox Lambda (Google Workspace service account JSON).',
    );
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error('GMAIL_SERVICE_ACCOUNT_JSON is not valid JSON.');
  }
};

export const isGmailSyncConfigured = () => Boolean(String(process.env.GMAIL_SERVICE_ACCOUNT_JSON || '').trim());

export const getGmailClient = (mailboxEmail) => {
  const serviceAccount = parseServiceAccount();
  const auth = new google.auth.JWT({
    email: serviceAccount.client_email,
    key: serviceAccount.private_key,
    scopes: [GMAIL_SCOPE],
    subject: String(mailboxEmail || '').trim().toLowerCase(),
  });
  return google.gmail({ version: 'v1', auth });
};

const formatGmailAfterDate = (since) => {
  const d = since instanceof Date ? since : new Date(since);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
};

const decodeGmailRaw = (raw) => {
  const normalized = String(raw || '').replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64');
};

/**
 * Pull messages from a Google Workspace mailbox and store as .eml in S3.
 * Skips messages already present at replies/gmail-import/{slug}/{gmailId}.eml
 */
export const syncGmailMailbox = async ({
  mailbox,
  since,
  s3,
  bucket,
  importPrefix,
  maxMessages = 50,
  pageToken = '',
} = {}) => {
  const mailboxEmail = String(mailbox || '').trim().toLowerCase();
  if (!mailboxEmail) throw new Error('mailbox is required');

  const gmail = getGmailClient(mailboxEmail);
  const sinceQuery = since ? formatGmailAfterDate(since) : '';
  const q = sinceQuery ? `after:${sinceQuery}` : '';

  let imported = 0;
  let skipped = 0;
  const errors = [];
  let nextPageToken = pageToken || undefined;
  let scanned = 0;

  while (scanned < maxMessages) {
    const batchSize = Math.min(100, maxMessages - scanned);
    const listRes = await gmail.users.messages.list({
      userId: 'me',
      q: q || undefined,
      maxResults: batchSize,
      pageToken: nextPageToken,
    });

    const messages = listRes.data.messages || [];
    if (!messages.length) {
      nextPageToken = listRes.data.nextPageToken || '';
      break;
    }

    for (const msg of messages) {
      if (scanned >= maxMessages) break;
      scanned += 1;
      const s3Key = `${importPrefix}${msg.id}.eml`;
      try {
        try {
          await s3.headObject({ Bucket: bucket, Key: s3Key }).promise();
          skipped += 1;
          continue;
        } catch (headErr) {
          if (headErr.code !== 'NotFound' && headErr.statusCode !== 404) throw headErr;
        }

        const full = await gmail.users.messages.get({
          userId: 'me',
          id: msg.id,
          format: 'raw',
        });
        const rawBody = decodeGmailRaw(full.data.raw);
        await s3
          .putObject({
            Bucket: bucket,
            Key: s3Key,
            Body: rawBody,
            ContentType: 'message/rfc822',
            Metadata: {
              'gmail-id': String(msg.id),
              mailbox: mailboxEmail,
            },
          })
          .promise();
        imported += 1;
      } catch (error) {
        errors.push({ id: msg.id, error: error.message || String(error) });
      }
    }

    nextPageToken = listRes.data.nextPageToken || '';
    if (!nextPageToken) break;
  }

  return {
    mailbox: mailboxEmail,
    imported,
    skipped,
    scanned,
    errors,
    nextPageToken: nextPageToken || null,
    hasMore: Boolean(nextPageToken),
    since: sinceQuery || null,
  };
};
