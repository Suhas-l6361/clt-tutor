/**
 * DAM (document assets) — nested folders via subject path JSON (no parent_id).
 * API path: /dam (extra_quries service)
 * S3 bucket: dam-clatutor
 *
 * CREATE TABLE dam (
 *   id INT PRIMARY KEY AUTO_INCREMENT,
 *   subject JSON,            -- path array e.g. ["Legal Reasoning","Notes"]
 *   document_urls JSON,      -- files in THIS folder only
 *   added_by VARCHAR(100),
 *   created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
 * );
 *
 * One row = one folder. Nesting = longer path arrays.
 * Root browser = paths with length 1 as top folders.
 *
 * Access:
 *   Pranab & Niraj — shared full DAM (list/create/upload/move/delete). Both see all folders.
 *   Counsellors — upload only into Incoming (no list/history, no create folder).
 *   Branch routing: MALLESHWARAM → Pranab inbox tag; other branches → Niraj.
 *   Incoming path: ["Incoming"] — admins move files into real folders.
 *
 * Actions:
 *   GET                    — list all folders (admins only)
 *   POST                   — create folder / upsert docs (admins only)
 *   POST ?action=incoming  — counsellor submit uploaded files to Incoming
 *   POST ?action=moveDoc   — admin move a file from Incoming (or folder) → folder
 *   PUT                    — update folder (admins)
 *   DELETE                 — delete folder + descendants (admins)
 *   POST ?action=uploadUrl — signed PUT (admin or counsellor)
 *   POST ?action=upload    — upload via API (admin or counsellor)
 *   GET  ?action=download  — signed GET (admins)
 */
import AWS from 'aws-sdk';
import { pool } from './db.js';
import { requireCrmUser } from './crmJwt.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'dam';
const DAM_BUCKET = process.env.DAM_S3_BUCKET || 'dam-clatutor';
const DAM_REGION = process.env.DAM_S3_REGION || 'ap-south-1';
const MAX_PATH_DEPTH = 20;
const MAX_SEGMENT_LEN = 80;

const s3 = new AWS.S3({
  region: DAM_REGION,
  signatureVersion: 'v4',
});

const response = (statusCode, body) => ({
  statusCode,
  headers: corsHeaders,
  body: JSON.stringify(body),
});

const parseBody = (event) => {
  try {
    let raw = event?.body;
    if (event?.isBase64Encoded && typeof raw === 'string') {
      raw = Buffer.from(raw, 'base64').toString('utf8');
    }
    if (typeof raw === 'string') return JSON.parse(raw || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (_) {
    return null;
  }
};

const trimField = (value, maxLen) => {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.slice(0, maxLen);
};

const parseId = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = parseInt(String(value).trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const publicObjectUrl = (key) => {
  const k = String(key || '').replace(/^\/+/, '');
  if (!k) return '';
  if (DAM_REGION === 'us-east-1') {
    return `https://${DAM_BUCKET}.s3.amazonaws.com/${k}`;
  }
  return `https://${DAM_BUCKET}.s3.${DAM_REGION}.amazonaws.com/${k}`;
};

/** subject JSON → normalized path string[] */
const normalizeSubjectPath = (value) => {
  if (value == null) return null;
  let parsed = value;
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return null;
    try {
      parsed = JSON.parse(s);
    } catch (_) {
      const fromSlash = s
        .split(/[/\\]+/)
        .map((part) => part.trim().slice(0, MAX_SEGMENT_LEN))
        .filter(Boolean)
        .slice(0, MAX_PATH_DEPTH);
      return fromSlash.length ? fromSlash : null;
    }
  }
  if (Array.isArray(parsed)) {
    // Split accidental "Daman/Part1" single segments into real nested path parts
    const parts = parsed
      .flatMap((p) =>
        String(p == null ? '' : p)
          .split(/[/\\]+/)
          .map((s) => s.trim().slice(0, MAX_SEGMENT_LEN)),
      )
      .filter(Boolean)
      .slice(0, MAX_PATH_DEPTH);
    return parts.length ? parts : null;
  }
  if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.path)) return normalizeSubjectPath(parsed.path);
    if (parsed.name != null) return normalizeSubjectPath([parsed.name]);
  }
  return null;
};

const pathKey = (parts) => JSON.stringify(parts || []);

const pathStartsWith = (path, prefix) => {
  if (!Array.isArray(path) || !Array.isArray(prefix)) return false;
  if (path.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (path[i] !== prefix[i]) return false;
  }
  return true;
};

const folderSlug = (parts) =>
  (parts || [])
    .map((p) =>
      String(p || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40),
    )
    .filter(Boolean)
    .join('/') || 'general';

const safeS3Key = (fileName, subjectPath) => {
  const raw = String(fileName || 'document').trim() || 'document';
  const cleaned = raw.replace(/[^a-zA-Z0-9._/-]/g, '_').replace(/\.\./g, '');
  const base = cleaned.split('/').pop() || 'document';
  const folder = folderSlug(subjectPath);
  return `${folder}/${Date.now()}-${base}`.slice(0, 200);
};

const normalizeDocumentUrls = (value) => {
  if (value == null) return [];
  let parsed = value;
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return [];
    try {
      parsed = JSON.parse(s);
    } catch (_) {
      return [
        {
          key: s.replace(/^https?:\/\/[^/]+\//, ''),
          fileName: s.split('/').pop() || 'document',
          url: s.startsWith('http') ? s : publicObjectUrl(s),
        },
      ];
    }
  }
  if (!Array.isArray(parsed)) {
    if (parsed && typeof parsed === 'object') parsed = [parsed];
    else return [];
  }

  return parsed
    .map((item) => {
      if (typeof item === 'string') {
        const s = item.trim();
        if (!s) return null;
        const key = s.startsWith('http') ? s.replace(/^https?:\/\/[^/]+\//, '') : s.replace(/^\/+/, '');
        return {
          key,
          fileName: key.split('/').pop() || 'document',
          url: s.startsWith('http') ? s : publicObjectUrl(key),
          bucket: DAM_BUCKET,
        };
      }
      if (!item || typeof item !== 'object') return null;
      const key = String(item.key || item.s3Key || '')
        .replace(/^\/+/, '')
        .trim();
      const fileName = String(
        item.fileName || item.name || (key ? key.split('/').pop() : '') || 'document',
      ).slice(0, 200);
      const url = String(item.url || item.fileUrl || (key ? publicObjectUrl(key) : '')).trim();
      if (!key && !url) return null;
      const doc = {
        key: key || null,
        fileName,
        url: url || (key ? publicObjectUrl(key) : ''),
        bucket: DAM_BUCKET,
        contentType: item.contentType || item.fileType || null,
      };
      // Counsellor → Incoming metadata (preserved on move)
      if (item.uploaded_by != null) doc.uploaded_by = String(item.uploaded_by).slice(0, 120);
      if (item.branch != null) doc.branch = String(item.branch).slice(0, 80);
      if (item.assigned_admin != null) doc.assigned_admin = String(item.assigned_admin).slice(0, 120);
      if (item.uploaded_at != null) doc.uploaded_at = String(item.uploaded_at).slice(0, 40);
      if (item.pending === true || item.pending === false) doc.pending = !!item.pending;
      if (item.doc_id != null) doc.doc_id = String(item.doc_id).slice(0, 64);
      return doc;
    })
    .filter(Boolean)
    .slice(0, 100);
};

const parseDocsColumn = (row) => {
  const raw = row.document_urls != null ? row.document_urls : row.document_url;
  if (raw == null) return [];
  if (typeof raw === 'object') return normalizeDocumentUrls(raw);
  try {
    return normalizeDocumentUrls(JSON.parse(String(raw)));
  } catch (_) {
    return normalizeDocumentUrls(String(raw));
  }
};

const parseSubjectColumn = (raw) => {
  if (raw == null) return [];
  if (typeof raw === 'object') return normalizeSubjectPath(raw) || [];
  try {
    return normalizeSubjectPath(JSON.parse(String(raw))) || [];
  } catch (_) {
    return normalizeSubjectPath(String(raw)) || [];
  }
};

const mapRow = (row) => {
  const subject = parseSubjectColumn(row.subject);
  const document_urls = parseDocsColumn(row);
  return {
    id: row.id,
    subject,
    path: subject,
    folder_name: subject.length ? subject[subject.length - 1] : '',
    document_urls,
    document_url: document_urls,
    added_by: row.added_by || '',
    created_at: row.created_at,
  };
};

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      subject JSON,
      document_urls JSON,
      added_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  // Best-effort migrate from older flat schema
  try {
    const [cols] = await connection.execute(`SHOW COLUMNS FROM ${TABLE_NAME}`);
    const names = new Set((cols || []).map((c) => String(c.Field || '').toLowerCase()));
    if (!names.has('document_urls') && names.has('document_url')) {
      await connection.execute(
        `ALTER TABLE ${TABLE_NAME} ADD COLUMN document_urls JSON NULL AFTER subject`,
      );
      await connection.execute(
        `UPDATE ${TABLE_NAME} SET document_urls = document_url WHERE document_urls IS NULL AND document_url IS NOT NULL`,
      );
    }
  } catch (e) {
    console.warn('dam ensureSchema migrate:', e?.message || e);
  }
};

const actorLabel = (user) =>
  trimField(user?.email, 100) || trimField(user?.name, 100) || trimField(user?.sub, 100) || 'CRM';

const INCOMING_PATH = ['Incoming'];
const PRANAB_EMAIL = 'pranab.mehta@gmail.com';
const NIRAJ_EMAIL = 'niraj.clatutor@gmail.com';
const DAM_ADMIN_EMAILS = new Set([
  PRANAB_EMAIL,
  NIRAJ_EMAIL,
  'niraj.clatutor@gmai.com',
]);

const isCouncelerUser = (user) => {
  const ut = String(user?.userType || '')
    .trim()
    .toLowerCase();
  if (ut === 'counceler' || ut === 'counsellor' || ut === 'counselor') return true;
  // Counsellor JWTs carry a non-empty page access map; admins have access: null
  if (user?.access && typeof user.access === 'object' && !Array.isArray(user.access)) {
    if (Object.keys(user.access).length > 0) return true;
  }
  return false;
};

const isDamAdmin = (user) => {
  if (isCouncelerUser(user)) return false;
  const email = String(user?.email || '')
    .trim()
    .toLowerCase();
  const login = String(user?.login || '')
    .trim()
    .toLowerCase();
  return DAM_ADMIN_EMAILS.has(email) || DAM_ADMIN_EMAILS.has(login);
};

/**
 * Who may call DAM at all:
 * - Pranab/Niraj — full (list/create/move)
 * - Counsellors (userType counceler) — upload → Incoming
 * - Other CRM admins — same upload → Incoming (folder UI still blocked)
 */
const canUseDam = (user) => {
  if (isDamAdmin(user) || isCouncelerUser(user)) return true;
  return String(user?.userType || '')
    .trim()
    .toLowerCase() === 'admin';
};

/** Upload-only actors (not Pranab/Niraj). */
const canSubmitIncoming = (user) => canUseDam(user) && !isDamAdmin(user);

const assignedAdminForBranch = (branch) => {
  const b = String(branch || '')
    .trim()
    .toUpperCase();
  if (b === 'MALLESHWARAM') return PRANAB_EMAIL;
  return NIRAJ_EMAIL;
};

const selectSql = `SELECT id, subject, document_urls, added_by, created_at FROM ${TABLE_NAME}`;

const listDam = async (qs) => {
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    await ensureIncomingFolder(connection);

    const id = parseId(qs?.id);
    let sql = `${selectSql} WHERE 1=1`;
    const params = [];
    if (id) {
      sql += ' AND id = ?';
      params.push(id);
    }
    sql += ' ORDER BY created_at ASC, id ASC';
    const [rows] = await connection.execute(sql, params);
    const mapped = rows.map(mapRow);
    if (id) {
      if (!mapped.length) return response(404, { message: 'Record not found' });
      return response(200, mapped[0]);
    }
    return response(200, mapped);
  } catch (error) {
    console.error('listDam:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

const loadAllRows = async (connection) => {
  const [rows] = await connection.execute(`${selectSql} ORDER BY id ASC`);
  return rows.map(mapRow);
};

const findByPath = (rows, path) => {
  const key = pathKey(path);
  return rows.find((r) => pathKey(r.subject) === key) || null;
};

const ensureIncomingFolder = async (connection) => {
  const all = await loadAllRows(connection);
  const existing = findByPath(all, INCOMING_PATH);
  if (existing) return existing;
  const [result] = await connection.execute(
    `INSERT INTO ${TABLE_NAME} (subject, document_urls, added_by) VALUES (CAST(? AS JSON), CAST(? AS JSON), ?)`,
    [JSON.stringify(INCOMING_PATH), JSON.stringify([]), 'system'],
  );
  const [rows] = await connection.execute(`${selectSql} WHERE id = ?`, [result.insertId]);
  return mapRow(rows[0]);
};

const createDam = async (body, user) => {
  let connection;
  try {
    const subject = normalizeSubjectPath(body.subject ?? body.path);
    if (!subject || !subject.length) {
      return response(400, { message: 'subject path is required (non-empty folder path array)' });
    }
    // Incoming is system-managed (counsellor submit + admin move)
    if (pathKey(subject) === pathKey(INCOMING_PATH)) {
      return response(400, { message: 'Incoming is managed by counsellor upload / admin move' });
    }
    const incomingDocs = normalizeDocumentUrls(
      body.document_urls ?? body.document_url ?? body.documents ?? body.files,
    );
    const addedBy = actorLabel(user);

    connection = await pool.getConnection();
    await ensureSchema(connection);

    const all = await loadAllRows(connection);
    const existing = findByPath(all, subject);

    if (existing) {
      if (!incomingDocs.length) {
        return response(200, { message: 'Folder already exists', ...existing });
      }
      const merged = normalizeDocumentUrls([...(existing.document_urls || []), ...incomingDocs]);
      await connection.execute(
        `UPDATE ${TABLE_NAME} SET document_urls = CAST(? AS JSON) WHERE id = ?`,
        [JSON.stringify(merged), existing.id],
      );
      const [rows] = await connection.execute(`${selectSql} WHERE id = ?`, [existing.id]);
      return response(200, { message: 'Documents added to folder', ...mapRow(rows[0]) });
    }

    for (let depth = 1; depth < subject.length; depth++) {
      const parentPath = subject.slice(0, depth);
      if (!findByPath(all, parentPath)) {
        const [ins] = await connection.execute(
          `INSERT INTO ${TABLE_NAME} (subject, document_urls, added_by) VALUES (CAST(? AS JSON), CAST(? AS JSON), ?)`,
          [JSON.stringify(parentPath), JSON.stringify([]), addedBy],
        );
        all.push({
          id: ins.insertId,
          subject: parentPath,
          document_urls: [],
          added_by: addedBy,
        });
      }
    }

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME} (subject, document_urls, added_by) VALUES (CAST(? AS JSON), CAST(? AS JSON), ?)`,
      [JSON.stringify(subject), JSON.stringify(incomingDocs), addedBy],
    );
    const [rows] = await connection.execute(`${selectSql} WHERE id = ?`, [result.insertId]);
    return response(201, { message: 'DAM folder created', ...mapRow(rows[0]) });
  } catch (error) {
    console.error('createDam:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

/** Counsellor: after S3 upload, park files in Incoming for the branch admin. */
const submitIncoming = async (body, user) => {
  let connection;
  try {
    const rawDocs = normalizeDocumentUrls(
      body.document_urls ?? body.document_url ?? body.documents ?? body.files,
    );
    if (!rawDocs.length) return response(400, { message: 'document_urls required' });

    const branch = trimField(user?.branch || body.branch, 80) || '';
    const assigned = assignedAdminForBranch(branch);
    const uploader = actorLabel(user);
    const now = new Date().toISOString();
    const docs = rawDocs.map((d, i) => ({
      ...d,
      pending: true,
      uploaded_by: uploader,
      branch: branch || null,
      assigned_admin: assigned,
      uploaded_at: now,
      doc_id: d.doc_id || `in-${Date.now()}-${i}`,
    }));

    connection = await pool.getConnection();
    await ensureSchema(connection);
    const folder = await ensureIncomingFolder(connection);
    const merged = normalizeDocumentUrls([...(folder.document_urls || []), ...docs]);
    await connection.execute(
      `UPDATE ${TABLE_NAME} SET document_urls = CAST(? AS JSON) WHERE id = ?`,
      [JSON.stringify(merged), folder.id],
    );
    return response(200, {
      message: 'Uploaded to Incoming for admin review',
      assigned_admin: assigned,
      count: docs.length,
    });
  } catch (error) {
    console.error('submitIncoming:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

/** Admin: move one file from a folder (usually Incoming) into another folder. */
const moveDoc = async (body, user) => {
  let connection;
  try {
    const fromId = parseId(body.fromId ?? body.from_id ?? body.sourceId);
    const toSubject = normalizeSubjectPath(body.toSubject ?? body.to_path ?? body.toPath);
    const toId = parseId(body.toId ?? body.to_id);
    const docId = trimField(body.doc_id ?? body.docId, 64);
    const docIndex =
      body.docIndex != null || body.index != null
        ? parseInt(String(body.docIndex ?? body.index), 10)
        : null;

    if (!fromId) return response(400, { message: 'fromId is required' });
    if (!toId && (!toSubject || !toSubject.length)) {
      return response(400, { message: 'toId or toSubject is required' });
    }

    connection = await pool.getConnection();
    await ensureSchema(connection);
    const all = await loadAllRows(connection);
    const fromRow = all.find((r) => r.id === fromId);
    if (!fromRow) return response(404, { message: 'Source folder not found' });

    let toRow = toId ? all.find((r) => r.id === toId) : null;
    if (!toRow && toSubject) {
      toRow = findByPath(all, toSubject);
      if (!toRow) {
        if (pathKey(toSubject) === pathKey(INCOMING_PATH)) {
          toRow = await ensureIncomingFolder(connection);
        } else {
          const addedBy = actorLabel(user);
          for (let depth = 1; depth < toSubject.length; depth++) {
            const parentPath = toSubject.slice(0, depth);
            if (!findByPath(all, parentPath)) {
              const [ins] = await connection.execute(
                `INSERT INTO ${TABLE_NAME} (subject, document_urls, added_by) VALUES (CAST(? AS JSON), CAST(? AS JSON), ?)`,
                [JSON.stringify(parentPath), JSON.stringify([]), addedBy],
              );
              all.push({
                id: ins.insertId,
                subject: parentPath,
                document_urls: [],
                added_by: addedBy,
              });
            }
          }
          const [ins] = await connection.execute(
            `INSERT INTO ${TABLE_NAME} (subject, document_urls, added_by) VALUES (CAST(? AS JSON), CAST(? AS JSON), ?)`,
            [JSON.stringify(toSubject), JSON.stringify([]), addedBy],
          );
          toRow = { id: ins.insertId, subject: toSubject, document_urls: [] };
        }
      }
    }
    if (!toRow) return response(404, { message: 'Destination folder not found' });
    if (toRow.id === fromRow.id) {
      return response(400, { message: 'Source and destination are the same' });
    }

    const fromDocs = [...(fromRow.document_urls || [])];
    let idx = -1;
    if (docId) {
      idx = fromDocs.findIndex((d) => String(d.doc_id || '') === docId || String(d.key || '') === docId);
    } else if (Number.isFinite(docIndex) && docIndex >= 0) {
      idx = docIndex;
    }
    if (idx < 0 || idx >= fromDocs.length) {
      return response(404, { message: 'Document not found in source folder' });
    }

    const [moved] = fromDocs.splice(idx, 1);
    const cleaned = {
      ...moved,
      pending: false,
    };
    const toDocs = normalizeDocumentUrls([...(toRow.document_urls || []), cleaned]);

    await connection.execute(
      `UPDATE ${TABLE_NAME} SET document_urls = CAST(? AS JSON) WHERE id = ?`,
      [JSON.stringify(normalizeDocumentUrls(fromDocs)), fromRow.id],
    );
    await connection.execute(
      `UPDATE ${TABLE_NAME} SET document_urls = CAST(? AS JSON) WHERE id = ?`,
      [JSON.stringify(toDocs), toRow.id],
    );

    return response(200, {
      message: 'Document moved',
      from_id: fromRow.id,
      to_id: toRow.id,
      fileName: cleaned.fileName,
    });
  } catch (error) {
    console.error('moveDoc:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

const updateDam = async (body) => {
  let connection;
  try {
    const id = parseId(body.id);
    if (!id) return response(400, { message: 'id is required' });

    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [existingRows] = await connection.execute(`${selectSql} WHERE id = ?`, [id]);
    if (!existingRows.length) return response(404, { message: 'Record not found' });
    const current = mapRow(existingRows[0]);

    const fields = [];
    const params = [];

    if (body.subject !== undefined || body.path !== undefined) {
      const subject = normalizeSubjectPath(body.subject ?? body.path);
      if (!subject || !subject.length) return response(400, { message: 'subject cannot be empty' });
      if (pathKey(current.subject) === pathKey(INCOMING_PATH)) {
        return response(400, { message: 'Incoming folder cannot be renamed' });
      }
      fields.push('subject = CAST(? AS JSON)');
      params.push(JSON.stringify(subject));
    }

    if (
      body.document_urls !== undefined ||
      body.document_url !== undefined ||
      body.documents !== undefined ||
      body.files !== undefined
    ) {
      const docs = normalizeDocumentUrls(
        body.document_urls ?? body.document_url ?? body.documents ?? body.files,
      );
      fields.push('document_urls = CAST(? AS JSON)');
      params.push(JSON.stringify(docs));
    }

    if (!fields.length) return response(400, { message: 'No fields to update' });

    params.push(id);
    await connection.execute(`UPDATE ${TABLE_NAME} SET ${fields.join(', ')} WHERE id = ?`, params);

    if (body.subject !== undefined || body.path !== undefined) {
      const newPath = normalizeSubjectPath(body.subject ?? body.path);
      const oldPath = current.subject;
      if (newPath && oldPath && pathKey(newPath) !== pathKey(oldPath)) {
        const all = await loadAllRows(connection);
        for (const row of all) {
          if (row.id === id) continue;
          if (!pathStartsWith(row.subject, oldPath)) continue;
          const rewritten = newPath.concat(row.subject.slice(oldPath.length));
          await connection.execute(`UPDATE ${TABLE_NAME} SET subject = CAST(? AS JSON) WHERE id = ?`, [
            JSON.stringify(rewritten),
            row.id,
          ]);
        }
      }
    }

    const [rows] = await connection.execute(`${selectSql} WHERE id = ?`, [id]);
    return response(200, { message: 'DAM folder updated', ...mapRow(rows[0]) });
  } catch (error) {
    console.error('updateDam:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

const deleteDam = async (qs, body) => {
  let connection;
  try {
    const id = parseId(qs?.id ?? body?.id);
    if (!id) return response(400, { message: 'id is required' });
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [existingRows] = await connection.execute(`${selectSql} WHERE id = ?`, [id]);
    if (!existingRows.length) return response(404, { message: 'Record not found' });
    const target = mapRow(existingRows[0]);
    if (pathKey(target.subject) === pathKey(INCOMING_PATH)) {
      return response(400, { message: 'Incoming folder cannot be deleted' });
    }
    const prefix = target.subject;

    const all = await loadAllRows(connection);
    const toDelete = all.filter((r) => pathStartsWith(r.subject, prefix)).map((r) => r.id);
    if (!toDelete.length) return response(404, { message: 'Record not found' });

    const placeholders = toDelete.map(() => '?').join(',');
    await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id IN (${placeholders})`, toDelete);
    return response(200, {
      message: 'DAM folder deleted',
      id,
      deleted_ids: toDelete,
    });
  } catch (error) {
    console.error('deleteDam:', error);
    return response(500, { message: 'Internal Server Error', error: error.message });
  } finally {
    if (connection) try { connection.release(); } catch (_) {}
  }
};

const ALLOWED_DOC_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const isAllowedDoc = (fileName, fileType) => {
  const type = String(fileType || '').toLowerCase().trim();
  if (ALLOWED_DOC_TYPES.has(type)) return true;
  const lower = String(fileName || '').toLowerCase();
  return /\.(pdf|doc|docx)$/i.test(lower);
};

const pathFromBody = (body) =>
  normalizeSubjectPath(body.subject ?? body.path ?? body.folderPath) || [];

/** Browser PUT to dam-clatutor needs CORS (localhost + production). */
let damCorsReady = false;
const ensureDamBucketCors = async () => {
  if (damCorsReady) return;
  try {
    await s3
      .putBucketCors({
        Bucket: DAM_BUCKET,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedHeaders: ['*'],
              AllowedMethods: ['GET', 'PUT', 'POST', 'HEAD'],
              AllowedOrigins: ['*'],
              ExposeHeaders: ['ETag', 'x-amz-request-id'],
              MaxAgeSeconds: 3000,
            },
          ],
        },
      })
      .promise();
    damCorsReady = true;
  } catch (error) {
    console.warn('ensureDamBucketCors:', error?.message || error);
  }
};

const generateUploadUrl = async (body) => {
  try {
    await ensureDamBucketCors();
    const fileName = trimField(body.fileName || body.filename, 200);
    const fileType = trimField(body.fileType || body.contentType, 120) || 'application/octet-stream';
    const subjectPath = pathFromBody(body);
    if (!fileName) return response(400, { message: 'fileName is required' });
    if (!isAllowedDoc(fileName, fileType)) {
      return response(400, { message: 'Only PDF and Word (.doc, .docx) files are allowed' });
    }

    const key = safeS3Key(fileName, subjectPath);
    const uploadUrl = await s3.getSignedUrlPromise('putObject', {
      Bucket: DAM_BUCKET,
      Key: key,
      Expires: 300,
      ContentType: fileType,
    });
    const fileUrl = publicObjectUrl(key);
    return response(200, {
      uploadUrl,
      key,
      fileUrl,
      url: fileUrl,
      fileName,
      contentType: fileType,
      bucket: DAM_BUCKET,
      region: DAM_REGION,
      document: { key, fileName, url: fileUrl, bucket: DAM_BUCKET, contentType: fileType },
    });
  } catch (error) {
    console.error('generateUploadUrl:', error);
    return response(500, { message: 'Failed to generate upload URL', error: error.message });
  }
};

const normalizeBase64Payload = (input) => {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const commaIndex = trimmed.indexOf(',');
  return commaIndex >= 0 ? trimmed.slice(commaIndex + 1) : trimmed;
};

const uploadViaApi = async (body) => {
  try {
    const fileName = trimField(body.fileName || body.filename, 200) || 'document.bin';
    const fileType = trimField(body.fileType || body.contentType, 120) || 'application/octet-stream';
    const subjectPath = pathFromBody(body);
    if (!isAllowedDoc(fileName, fileType)) {
      return response(400, { message: 'Only PDF and Word (.doc, .docx) files are allowed' });
    }
    const rawB64 = body.file_base64 != null ? String(body.file_base64) : String(body.img_base64 || '');
    const base64Data = normalizeBase64Payload(rawB64);
    if (!base64Data) return response(400, { message: 'file_base64 is required' });

    const fileBuffer = Buffer.from(base64Data, 'base64');
    if (!fileBuffer.length) return response(400, { message: 'Unable to decode file_base64' });
    if (fileBuffer.length > 4.5 * 1024 * 1024) {
      return response(400, { message: 'File too large. Keep under 4 MB for API upload.' });
    }

    const key = safeS3Key(fileName, subjectPath);
    await s3
      .putObject({
        Bucket: DAM_BUCKET,
        Key: key,
        Body: fileBuffer,
        ContentType: fileType,
      })
      .promise();

    const fileUrl = publicObjectUrl(key);
    return response(200, {
      message: 'File uploaded to dam-clatutor',
      key,
      fileUrl,
      url: fileUrl,
      bucket: DAM_BUCKET,
      region: DAM_REGION,
      document: { key, fileName, url: fileUrl, bucket: DAM_BUCKET, contentType: fileType },
    });
  } catch (error) {
    console.error('uploadViaApi:', error);
    return response(500, { message: 'Failed to upload file', error: error.message });
  }
};

const contentTypeForFilename = (filename) => {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.doc')) return 'application/msword';
  return 'application/octet-stream';
};

const generateDownloadUrl = async (qs) => {
  try {
    const key = String(qs?.key || '')
      .replace(/^\/+/, '')
      .trim();
    if (!key) return response(400, { message: 'key is required' });
    const filename = String(qs?.filename || key.split('/').pop() || 'document').replace(/"/g, '');
    const inline = qs?.inline === '1' || qs?.inline === 'true';
    const contentType = contentTypeForFilename(filename);
    const params = {
      Bucket: DAM_BUCKET,
      Key: key,
      Expires: 600,
      ResponseContentType: contentType,
    };
    if (inline) {
      params.ResponseContentDisposition = `inline; filename="${filename}"`;
    } else {
      params.ResponseContentDisposition = `attachment; filename="${filename}"`;
    }
    const downloadUrl = await s3.getSignedUrlPromise('getObject', params);
    return response(200, {
      downloadUrl,
      url: downloadUrl,
      key,
      filename,
      contentType,
      bucket: DAM_BUCKET,
      region: DAM_REGION,
      publicUrl: publicObjectUrl(key),
    });
  } catch (error) {
    console.error('generateDownloadUrl:', error);
    return response(500, { message: 'Failed to generate download URL', error: error.message });
  }
};

const forbidUnlessDamUser = (user) => {
  if (canUseDam(user)) return null;
  const err = new Error('DAM access required — log out and log in again');
  err.statusCode = 403;
  return err;
};

const forbidUnlessAdmin = (user) => {
  if (isDamAdmin(user)) return null;
  const err = new Error('Admin access required');
  err.statusCode = 403;
  return err;
};

export const handler = async (event) => {
  if (event?.httpMethod === 'OPTIONS' || event?.requestContext?.http?.method === 'OPTIONS') {
    return response(200, { ok: true });
  }

  const method = event?.httpMethod || event?.requestContext?.http?.method || 'GET';
  const qs = event?.queryStringParameters || {};
  const action = String(qs.action || '').trim().toLowerCase();

  try {
    const user = requireCrmUser(event);
    const denied = forbidUnlessDamUser(user);
    if (denied) throw denied;

    if (method === 'GET' && action === 'download') {
      const adminOnly = forbidUnlessAdmin(user);
      if (adminOnly) throw adminOnly;
      return await generateDownloadUrl(qs);
    }
    if (method === 'GET') {
      const adminOnly = forbidUnlessAdmin(user);
      if (adminOnly) throw adminOnly;
      return await listDam(qs);
    }

    const body = parseBody(event);
    if (body == null) return response(400, { message: 'Invalid JSON body' });

    if (method === 'POST' && action === 'uploadurl') {
      return await generateUploadUrl(body);
    }
    if (method === 'POST' && action === 'upload') {
      return await uploadViaApi(body);
    }
    if (method === 'POST' && action === 'incoming') {
      if (!canSubmitIncoming(user)) {
        return response(403, {
          message: isDamAdmin(user)
            ? 'Admins review Incoming and move files — upload is for counsellors'
            : 'Only counsellors can submit to Incoming',
        });
      }
      return await submitIncoming(body, user);
    }
    if (method === 'POST' && action === 'movedoc') {
      const adminOnly = forbidUnlessAdmin(user);
      if (adminOnly) throw adminOnly;
      return await moveDoc(body, user);
    }
    if (method === 'POST') {
      const adminOnly = forbidUnlessAdmin(user);
      if (adminOnly) throw adminOnly;
      return await createDam(body, user);
    }
    if (method === 'PUT') {
      const adminOnly = forbidUnlessAdmin(user);
      if (adminOnly) throw adminOnly;
      return await updateDam(body);
    }
    if (method === 'DELETE') {
      const adminOnly = forbidUnlessAdmin(user);
      if (adminOnly) throw adminOnly;
      return await deleteDam(qs, body);
    }
    return response(405, { message: 'Method not allowed' });
  } catch (error) {
    const status = error?.statusCode || 500;
    return response(status, {
      message:
        status === 401 || status === 403
          ? error.message || 'Authentication required'
          : error.message || 'Internal Server Error',
    });
  }
};
