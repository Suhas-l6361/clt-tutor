import { isGmailSyncConfigured, syncGmailMailbox } from './gmailSync.js';
import {
  isImapConfigured,
  isImapConfiguredForMailbox,
  listImapMailboxes,
  syncImapMailbox,
} from './imapSync.js';

export const isMailImportConfigured = () => isGmailSyncConfigured() || isImapConfigured();

export const isMailImportConfiguredForMailbox = (mailbox) => {
  const mb = String(mailbox || '').trim().toLowerCase();
  if (!mb) return false;
  if (isImapConfiguredForMailbox(mb)) return true;
  return isGmailSyncConfigured();
};

export const getMailImportStatus = () => ({
  configured: isMailImportConfigured(),
  gmailApi: isGmailSyncConfigured(),
  imapMailboxes: listImapMailboxes(),
});

export const syncMailboxImport = async (options) => {
  const mailbox = String(options?.mailbox || '').trim().toLowerCase();
  if (isImapConfiguredForMailbox(mailbox)) {
    return syncImapMailbox(options);
  }
  if (isGmailSyncConfigured()) {
    const result = await syncGmailMailbox(options);
    return { ...result, method: 'gmail-api' };
  }
  throw new Error(
    'Mail import is not configured. Set MAILBOX_IMAP_CREDENTIALS (Gmail App Password) or GMAIL_SERVICE_ACCOUNT_JSON on the emailInbox Lambda.',
  );
};
