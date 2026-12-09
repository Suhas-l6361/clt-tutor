import { ImapFlow } from 'imapflow';

const parseImapCredentialsMap = () => {
  const raw = process.env.MAILBOX_IMAP_CREDENTIALS;
  if (!raw || !String(raw).trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out = {};
    for (const [key, value] of Object.entries(parsed)) {
      const mailbox = String(key || '').trim().toLowerCase();
      if (!mailbox || !value) continue;
      out[mailbox] = {
        host: value.host || 'imap.gmail.com',
        port: Number(value.port) || 993,
        user: String(value.user || mailbox).trim().toLowerCase(),
        password: String(value.password || '').trim(),
      };
    }
    return out;
  } catch (error) {
    throw new Error('MAILBOX_IMAP_CREDENTIALS is not valid JSON.');
  }
};

export const isImapConfigured = () => {
  try {
    return Object.keys(parseImapCredentialsMap()).length > 0;
  } catch {
    return false;
  }
};

export const isImapConfiguredForMailbox = (mailbox) => {
  const mb = String(mailbox || '').trim().toLowerCase();
  if (!mb) return false;
  try {
    const creds = parseImapCredentialsMap()[mb];
    return Boolean(creds && creds.password);
  } catch {
    return false;
  }
};

export const listImapMailboxes = () => {
  try {
    return Object.keys(parseImapCredentialsMap());
  } catch {
    return [];
  }
};

const parsePageOffset = (pageToken) => {
  if (!pageToken) return 0;
  try {
    const parsed = JSON.parse(pageToken);
    return Math.max(Number(parsed.offset) || 0, 0);
  } catch {
    return 0;
  }
};

/**
 * Import mail via IMAP (Gmail App Password — no Google Cloud / service account).
 * Stores RFC822 at replies/gmail-import/{slug}/imap-{uid}.eml
 */
export const syncImapMailbox = async ({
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

  const credsMap = parseImapCredentialsMap();
  const creds = credsMap[mailboxEmail];
  if (!creds || !creds.password) {
    throw new Error(
      `No IMAP credentials for ${mailboxEmail}. Add MAILBOX_IMAP_CREDENTIALS on the emailInbox Lambda.`,
    );
  }

  const sinceDate = since ? new Date(since) : new Date(Date.now() - 120 * 86400000);
  if (Number.isNaN(sinceDate.getTime())) throw new Error('Invalid since date');

  const offset = parsePageOffset(pageToken);
  const limit = Math.min(Math.max(Number(maxMessages) || 50, 1), 200);

  const client = new ImapFlow({
    host: creds.host,
    port: creds.port,
    secure: true,
    auth: {
      user: creds.user,
      pass: creds.password,
    },
    logger: false,
  });

  let imported = 0;
  let skipped = 0;
  let scanned = 0;
  const errors = [];

  await client.connect();
  const lock = await client.getMailboxLock('INBOX');
  try {
    const uids = await client.search({ since: sinceDate });
    const sorted = (uids || []).slice().sort((a, b) => b - a);
    const batch = sorted.slice(offset, offset + limit);

    for (const uid of batch) {
      scanned += 1;
      const s3Key = `${importPrefix}imap-${uid}.eml`;
      try {
        try {
          await s3.headObject({ Bucket: bucket, Key: s3Key }).promise();
          skipped += 1;
          continue;
        } catch (headErr) {
          if (headErr.code !== 'NotFound' && headErr.statusCode !== 404) throw headErr;
        }

        const message = await client.fetchOne(uid, { source: true, envelope: true });
        if (!message?.source) {
          errors.push({ id: String(uid), error: 'Empty message source' });
          continue;
        }

        const rawBody = Buffer.isBuffer(message.source)
          ? message.source
          : Buffer.from(message.source);

        await s3
          .putObject({
            Bucket: bucket,
            Key: s3Key,
            Body: rawBody,
            ContentType: 'message/rfc822',
            Metadata: {
              'imap-uid': String(uid),
              mailbox: mailboxEmail,
            },
          })
          .promise();
        imported += 1;
      } catch (error) {
        errors.push({ id: String(uid), error: error.message || String(error) });
      }
    }

    const nextOffset = offset + batch.length;
    const hasMore = nextOffset < sorted.length;
    return {
      mailbox: mailboxEmail,
      imported,
      skipped,
      scanned,
      errors,
      nextPageToken: hasMore ? JSON.stringify({ offset: nextOffset }) : null,
      hasMore,
      since: sinceDate.toISOString().slice(0, 10),
      method: 'imap',
      totalMatched: sorted.length,
    };
  } finally {
    lock.release();
    await client.logout();
  }
};
