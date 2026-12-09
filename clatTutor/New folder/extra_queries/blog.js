/**
 * Blog posts — Lambda handler + schema.
 * API path: /blog (extra_quries service)
 * File: blog.js (table: blog)
 * S3 bucket: blog-image-clatutor
 *
 * CREATE TABLE blog (
 *   id INT PRIMARY KEY AUTO_INCREMENT,
 *   blog LONGTEXT,
 *   img_url JSON,            -- array of image keys / URLs
 *   isReplace BOOL DEFAULT FALSE,     -- CRM chose Replace this image
 *   isAdditional BOOL DEFAULT FALSE,  -- CRM chose Additional image
 *   created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
 * );
 *
 *   GET                      — list posts (?id=) — public
 *   GET  ?format=html        — server-rendered latest (or ?id=) article page — public / crawler-friendly
 *   GET  ?action=download    — signed GET for an image key
 *   POST                     — create post (CRM)
 *   POST ?action=uploadUrl   — signed PUT (CRM)  [also body.action=get_upload_url]
 *   POST ?action=upload      — upload image via API (CRM)
 *   PUT                      — update by id (CRM)
 *   DELETE                   — delete by id + S3 images (CRM)
 */
import AWS from 'aws-sdk';
import { pool } from './database.js';
import { requireCrmUser } from './crmJwt.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'blog';
const SELECT_COLUMNS = 'id, blog, img_url, isReplace, isAdditional, created_at';
const MAX_BLOG_CHARS = 5_000_000;
const MAX_IMAGES = 20;

const parseBoolFlag = (value, fallback = false) => {
  if (value === undefined || value === null || value === '') return !!fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const s = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on'].includes(s)) return true;
  if (['0', 'false', 'no', 'n', 'off'].includes(s)) return false;
  return !!fallback;
};

const BLOG_BUCKET = process.env.BLOG_S3_BUCKET || 'blog-image-clatutor';
const BLOG_REGION = process.env.BLOG_S3_REGION || 'ap-south-1';

const s3 = new AWS.S3({
  region: BLOG_REGION,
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

const parseId = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const n = parseInt(String(value).trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const parseBlogContent = (value) => {
  if (value === undefined || value === null) return null;
  const s = String(value);
  if (!s.trim()) return null;
  if (s.length > MAX_BLOG_CHARS) return undefined;
  return s;
};

const trimField = (value, maxLen) => {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.slice(0, maxLen);
};

const publicObjectUrl = (key) => {
  const k = String(key || '').replace(/^\/+/, '');
  if (!k) return '';
  if (BLOG_REGION === 'us-east-1') {
    return `https://${BLOG_BUCKET}.s3.amazonaws.com/${k}`;
  }
  return `https://${BLOG_BUCKET}.s3.${BLOG_REGION}.amazonaws.com/${k}`;
};

/** Collect S3 keys from stored img_url (plain key, JSON array, or HTTPS URL). */
const keysFromImageField = (val) => {
  if (val == null) return [];
  if (Array.isArray(val)) {
    return val.flatMap((x) => keysFromImageField(x));
  }
  if (typeof val === 'object') {
    if (Buffer.isBuffer(val)) {
      try {
        return keysFromImageField(JSON.parse(val.toString('utf8')));
      } catch {
        return [];
      }
    }
    if (val.key || val.url || val.fileUrl) {
      return keysFromImageField(val.key || val.url || val.fileUrl);
    }
    return [];
  }
  const t = String(val).trim();
  if (!t) return [];
  if (t.startsWith('http://') || t.startsWith('https://')) {
    try {
      const u = new URL(t);
      const path = (u.pathname || '').replace(/^\/+/, '');
      return path ? [decodeURIComponent(path)] : [];
    } catch {
      return [];
    }
  }
  if (t.startsWith('[')) {
    try {
      return keysFromImageField(JSON.parse(t));
    } catch {
      return [t];
    }
  }
  return [t];
};

const deleteS3Objects = async (keys) => {
  const uniq = [...new Set((keys || []).filter(Boolean).map(String))];
  for (const Key of uniq) {
    try {
      await s3.deleteObject({ Bucket: BLOG_BUCKET, Key }).promise();
    } catch (err) {
      console.error('S3 deleteObject failed', BLOG_BUCKET, Key, err.message);
    }
  }
};

/** Normalize body/DB img_url into a JSON-ready string array (keys or URLs). */
const normalizeImgUrl = (value) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return [];
  let parsed = value;
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return [];
    if (s.startsWith('[') || s.startsWith('{')) {
      try {
        parsed = JSON.parse(s);
      } catch {
        return [s.slice(0, 1000)];
      }
    } else {
      return [s.slice(0, 1000)];
    }
  }
  if (Array.isArray(parsed)) {
    return parsed
      .map((item) => {
        if (item == null) return '';
        if (typeof item === 'object') {
          return String(item.url || item.fileUrl || item.key || '').trim().slice(0, 1000);
        }
        return String(item).trim().slice(0, 1000);
      })
      .filter(Boolean)
      .slice(0, MAX_IMAGES);
  }
  if (typeof parsed === 'object') {
    const one = String(parsed.url || parsed.fileUrl || parsed.key || '').trim();
    return one ? [one.slice(0, 1000)] : [];
  }
  return [];
};

const parseImgUrlColumn = (raw) => {
  if (raw == null) return [];
  if (typeof raw === 'object' && !Buffer.isBuffer(raw)) {
    return normalizeImgUrl(raw) || [];
  }
  try {
    return normalizeImgUrl(typeof raw === 'string' ? raw : String(raw)) || [];
  } catch {
    return [];
  }
};

const isAllowedImage = (fileName, fileType) => {
  const name = String(fileName || '').toLowerCase();
  const type = String(fileType || '').toLowerCase();
  const okExt = /\.(jpe?g|png|webp|gif)$/i.test(name);
  const okType =
    !type ||
    type === 'application/octet-stream' ||
    type.startsWith('image/jpeg') ||
    type.startsWith('image/png') ||
    type.startsWith('image/webp') ||
    type.startsWith('image/gif');
  return okExt && okType;
};

const safeS3Key = (fileName) => {
  const base = String(fileName || 'image.jpg')
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 160);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `blog/${stamp}-${base || 'image.jpg'}`;
};

let schemaReady = false;

const ensureColumn = async (connection, columnName, ddl) => {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [TABLE_NAME, columnName],
  );
  if (Number(rows[0]?.cnt) > 0) return;
  await connection.execute(`ALTER TABLE ${TABLE_NAME} ADD COLUMN ${ddl}`);
};

const ensureSchema = async (connection) => {
  if (schemaReady) return;
  try {
    await connection.execute(`
      CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
        id INT PRIMARY KEY AUTO_INCREMENT,
        blog LONGTEXT,
        img_url JSON,
        isReplace BOOL DEFAULT FALSE,
        isAdditional BOOL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await ensureColumn(connection, 'id', 'id INT PRIMARY KEY AUTO_INCREMENT FIRST');
    await ensureColumn(connection, 'blog', 'blog LONGTEXT NULL');
    await ensureColumn(connection, 'img_url', 'img_url JSON NULL');
    await ensureColumn(connection, 'isReplace', 'isReplace BOOL DEFAULT FALSE');
    await ensureColumn(connection, 'isAdditional', 'isAdditional BOOL DEFAULT FALSE');
    await ensureColumn(
      connection,
      'created_at',
      'created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
    );
    schemaReady = true;
  } catch (error) {
    if (error?.code === 'ER_DUP_FIELDNAME' || Number(error?.errno) === 1060) {
      schemaReady = true;
      return;
    }
    throw error;
  }
};

const mapRow = (row) => ({
  id: row.id,
  blog: row.blog == null ? '' : String(row.blog),
  img_url: parseImgUrlColumn(row.img_url),
  isReplace: parseBoolFlag(row.isReplace, false),
  isAdditional: parseBoolFlag(row.isAdditional, false),
  created_at: row.created_at,
});

let blogCorsReady = false;
const ensureBlogBucketCors = async () => {
  if (blogCorsReady) return;
  try {
    await s3
      .putBucketCors({
        Bucket: BLOG_BUCKET,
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
    blogCorsReady = true;
  } catch (error) {
    console.warn('ensureBlogBucketCors:', error?.message || error);
  }
};

const generateUploadUrl = async (body) => {
  try {
    await ensureBlogBucketCors();
    const fileName = trimField(body.fileName || body.filename, 200);
    const fileType = trimField(body.fileType || body.contentType, 120) || 'image/jpeg';
    if (!fileName) return response(400, { message: 'fileName is required' });
    if (!isAllowedImage(fileName, fileType)) {
      return response(400, { message: 'Only image files (jpg, png, webp, gif) are allowed' });
    }

    const key = safeS3Key(fileName);
    const uploadUrl = await s3.getSignedUrlPromise('putObject', {
      Bucket: BLOG_BUCKET,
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
      bucket: BLOG_BUCKET,
      region: BLOG_REGION,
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
    const fileName = trimField(body.fileName || body.filename, 200) || 'image.jpg';
    const fileType = trimField(body.fileType || body.contentType, 120) || 'image/jpeg';
    if (!isAllowedImage(fileName, fileType)) {
      return response(400, { message: 'Only image files (jpg, png, webp, gif) are allowed' });
    }
    const rawB64 =
      body.file_base64 != null
        ? String(body.file_base64)
        : String(body.img_base64 || body.image_base64 || '');
    const base64Data = normalizeBase64Payload(rawB64);
    if (!base64Data) return response(400, { message: 'file_base64 is required' });

    const fileBuffer = Buffer.from(base64Data, 'base64');
    if (!fileBuffer.length) return response(400, { message: 'Unable to decode file_base64' });
    if (fileBuffer.length > 4.5 * 1024 * 1024) {
      return response(400, { message: 'File too large. Keep under 4 MB for API upload.' });
    }

    const key = safeS3Key(fileName);
    await s3
      .putObject({
        Bucket: BLOG_BUCKET,
        Key: key,
        Body: fileBuffer,
        ContentType: fileType,
      })
      .promise();

    const fileUrl = publicObjectUrl(key);
    return response(200, {
      message: 'Image uploaded to blog-image-clatutor',
      key,
      fileUrl,
      url: fileUrl,
      bucket: BLOG_BUCKET,
      region: BLOG_REGION,
    });
  } catch (error) {
    console.error('uploadViaApi:', error);
    return response(500, { message: 'Failed to upload image', error: error.message });
  }
};

const contentTypeForFilename = (filename) => {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/octet-stream';
};

const generateDownloadUrl = async (qs) => {
  try {
    const key = String(qs?.key || '')
      .replace(/^\/+/, '')
      .trim();
    if (!key) return response(400, { message: 'key is required' });
    const filename = String(qs?.filename || key.split('/').pop() || 'image').replace(/"/g, '');
    const inline = qs?.inline === '1' || qs?.inline === 'true' || qs?.inline == null;
    const contentType = contentTypeForFilename(filename);
    const params = {
      Bucket: BLOG_BUCKET,
      Key: key,
      Expires: 600,
      ResponseContentType: contentType,
      ResponseContentDisposition: `${inline ? 'inline' : 'attachment'}; filename="${filename}"`,
    };
    const downloadUrl = await s3.getSignedUrlPromise('getObject', params);
    return response(200, {
      downloadUrl,
      url: downloadUrl,
      key,
      filename,
      contentType,
      bucket: BLOG_BUCKET,
      region: BLOG_REGION,
      publicUrl: publicObjectUrl(key),
      fileUrl: publicObjectUrl(key),
    });
  } catch (error) {
    console.error('generateDownloadUrl:', error);
    return response(500, { message: 'Failed to generate download URL', error: error.message });
  }
};

const escapeHtml = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const linkifyEscaped = (escaped) =>
  escaped
    .replace(
      /(https?:\/\/[^\s<]+)/g,
      '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>',
    )
    .replace(
      /\b(slat-test\.org|consortiumofnlus\.ac\.in|nationallawuniversitydelhi\.in)\b/g,
      '<a href="https://$1" target="_blank" rel="noopener noreferrer">$1</a>',
    );

const resolvePublicImageUrl = (keyOrUrl) => {
  const s = String(keyOrUrl || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  const key = s.replace(/^\/+/, '');
  const encoded = key
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  if (BLOG_REGION === 'us-east-1') {
    return `https://${BLOG_BUCKET}.s3.amazonaws.com/${encoded}`;
  }
  return `https://${BLOG_BUCKET}.s3.${BLOG_REGION}.amazonaws.com/${encoded}`;
};

const splitBlogLines = (text) =>
  String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+$/g, ''));

const isTableStartMarker = (line) => /^\(\s*table\s*start\s*\)$/i.test(String(line || '').trim());
const isTableEndMarker = (line) => /^\(\s*table\s*ends?\s*\)$/i.test(String(line || '').trim());

const splitTableCells = (line) => {
  const raw = String(line == null ? '' : line).replace(/\r/g, '');
  if (!raw.trim()) return [];
  let parts;
  if (raw.includes('\t')) parts = raw.split('\t');
  else if (raw.includes('|')) {
    parts = raw.split('|');
    if (parts.length && !String(parts[0]).trim()) parts = parts.slice(1);
    if (parts.length && !String(parts[parts.length - 1]).trim()) parts = parts.slice(0, -1);
  } else if (/\s{2,}/.test(raw)) parts = raw.split(/\s{2,}/);
  else parts = [raw];
  return parts.map((c) => String(c == null ? '' : c).trim());
};

const isTableLine = (line) => splitTableCells(line).length >= 2;
const isBulletLine = (line) => /^[•\-\*]\s+/.test(line) || /^\d+\.\s+\S/.test(line);

const parseBlogForHtml = (raw) => {
  const lines = splitBlogLines(raw);
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const title = lines.length ? lines[0].trim() : 'Blog post';
  let bodyLines = lines.slice(1);
  let subtitle = '';
  if (
    bodyLines.length &&
    bodyLines[0].trim() &&
    !isTableLine(bodyLines[0]) &&
    !isTableStartMarker(bodyLines[0]) &&
    bodyLines[0].length < 120
  ) {
    subtitle = bodyLines[0].trim();
    bodyLines = bodyLines.slice(1);
  }
  let excerpt = subtitle;
  if (!excerpt) {
    for (const line of bodyLines) {
      const t = line.trim();
      if (!t || isTableStartMarker(t) || isTableEndMarker(t) || isTableLine(t) || isBulletLine(t)) {
        continue;
      }
      excerpt = t.length > 180 ? `${t.slice(0, 177)}…` : t;
      break;
    }
  }
  return { title, subtitle, excerpt: excerpt || title, bodyLines };
};

const renderTableHtml = (rows) => {
  if (!rows.length) return '';
  let colCount = 0;
  rows.forEach((row) => {
    if (row.length > colCount) colCount = row.length;
  });
  const normalized = rows.map((row) => {
    const copy = row.slice();
    while (copy.length < colCount) copy.push('');
    return copy;
  });
  const headers = normalized[0];
  let html =
    '<div class="blog-table-wrap"><table class="blog-table"><thead><tr>';
  headers.forEach((cell) => {
    html += `<th scope="col">${linkifyEscaped(escapeHtml(cell || ''))}</th>`;
  });
  html += '</tr></thead><tbody>';
  for (let r = 1; r < normalized.length; r += 1) {
    html += '<tr>';
    normalized[r].forEach((cell, idx) => {
      const label = headers[idx] || `Column ${idx + 1}`;
      if (idx === 0) {
        html += `<th scope="row" data-label="${escapeHtml(label)}">${linkifyEscaped(escapeHtml(cell || ''))}</th>`;
      } else {
        html += `<td data-label="${escapeHtml(label)}">${linkifyEscaped(escapeHtml(cell || ''))}</td>`;
      }
    });
    html += '</tr>';
  }
  html += '</tbody></table></div>';
  return html;
};

const renderBodyHtmlServer = (parsed) => {
  const lines = parsed.bodyLines || [];
  let html = '';
  let i = 0;
  if (parsed.subtitle) html += `<h2>${escapeHtml(parsed.subtitle)}</h2>`;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }
    if (isTableStartMarker(trimmed)) {
      const markedRows = [];
      i += 1;
      while (i < lines.length) {
        const blockTrim = String(lines[i] || '').trim();
        if (isTableEndMarker(blockTrim)) {
          i += 1;
          break;
        }
        if (blockTrim) {
          const cells = splitTableCells(lines[i]);
          if (cells.length) markedRows.push(cells);
        }
        i += 1;
      }
      if (markedRows.length) html += renderTableHtml(markedRows);
      continue;
    }
    if (isTableEndMarker(trimmed)) {
      i += 1;
      continue;
    }
    if (isTableLine(line)) {
      const rows = [];
      while (i < lines.length && isTableLine(lines[i]) && !isTableStartMarker(String(lines[i] || '').trim())) {
        rows.push(splitTableCells(lines[i]));
        i += 1;
      }
      if (rows.length) html += renderTableHtml(rows);
      continue;
    }
    if (isBulletLine(trimmed)) {
      html += '<ul>';
      while (i < lines.length && isBulletLine(String(lines[i] || '').trim())) {
        const item = String(lines[i] || '')
          .trim()
          .replace(/^[•\-\*]\s+/, '')
          .replace(/^\d+\.\s+/, '');
        html += `<li>${linkifyEscaped(escapeHtml(item))}</li>`;
        i += 1;
      }
      html += '</ul>';
      continue;
    }
    if (
      trimmed.length < 110 &&
      !/[.!?]$/.test(trimmed) &&
      trimmed.split(/\s+/).length <= 14 &&
      !/^Deadline check:/i.test(trimmed)
    ) {
      html += `<h2>${escapeHtml(trimmed)}</h2>`;
      i += 1;
      continue;
    }
    html += `<p>${linkifyEscaped(escapeHtml(trimmed))}</p>`;
    i += 1;
  }
  return html;
};

const formatDisplayDateIn = (raw) => {
  const d = raw ? new Date(raw) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return d.toISOString().slice(0, 10);
  }
};

const formatIsoDateOnly = (raw) => {
  const d = raw ? new Date(raw) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

/* Prefer apex host to match sitemap.xml / robots.txt — www vs non-www
   mismatches make Google ignore the page's declared canonical. */
const SITE_ORIGIN = process.env.BLOG_SITE_ORIGIN || 'https://clatutor.com';
const PUBLIC_HTML_KEY = 'public/blog-latest.html';
const SITE_BUCKET = process.env.BLOG_SITE_BUCKET || process.env.WEBSITE_BUCKET || '';
const SITE_HTML_KEY = process.env.BLOG_SITE_HTML_KEY || 'html_files/blog-latest.html';

const buildArticleHtmlDocument = (row) => {
  const parsed = parseBlogForHtml(row.blog || '');
  const images = Array.isArray(row.img_url) ? row.img_url : [];
  const figureFor = (item, eager) => {
    const src = resolvePublicImageUrl(item);
    if (!src) return '';
    return `<figure class="blog-article__figure"><img src="${escapeHtml(src)}" alt="${escapeHtml(parsed.title)}" loading="${eager ? 'eager' : 'lazy'}" /></figure>`;
  };
  const lead = images[0] ? figureFor(images[0], true) : '';
  const rest = images
    .slice(1)
    .map((item) => figureFor(item, false))
    .filter(Boolean)
    .join('\n');
  const dateLabel = formatDisplayDateIn(row.created_at);
  const iso = formatIsoDateOnly(row.created_at);
  const bodyHtml = renderBodyHtmlServer(parsed);
  const pageUrl = `${SITE_ORIGIN}/html_files/blog-latest.html`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: parsed.title,
    description: parsed.excerpt,
    datePublished: iso,
    author: { '@type': 'Organization', name: 'CLATutor Team' },
    publisher: { '@type': 'Organization', name: 'CLATutor', url: SITE_ORIGIN },
    mainEntityOfPage: pageUrl,
    image: images.map(resolvePublicImageUrl).filter(Boolean),
  };
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(parsed.title)} | CLATutor</title>
  <meta name="description" content="${escapeHtml(parsed.excerpt)}" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="${escapeHtml(pageUrl)}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${escapeHtml(parsed.title)}" />
  <meta property="og:description" content="${escapeHtml(parsed.excerpt)}" />
  <meta property="og:url" content="${escapeHtml(pageUrl)}" />
  <link rel="icon" type="image/png" href="${SITE_ORIGIN}/image/Clat%20Logo.png" />
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/css/all.min.css" />
  <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&amp;display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="${SITE_ORIGIN}/css/app.css" />
  <link rel="stylesheet" href="${SITE_ORIGIN}/css/blog.css" />
  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
  <style>
    body.page-blog-article { margin: 0; background: #f6f7f9; color: #1e2a44; font-family: Poppins, system-ui, sans-serif; }
    .blog-ssr-wrap { width: min(920px, 94vw); margin: 1.5rem auto 3rem; }
    .blog-ssr-back { display: inline-flex; gap: 0.4rem; align-items: center; margin-bottom: 1rem; color: #f47b20; font-weight: 700; text-decoration: none; }
    .blog-article { background: #fff; border: 1px solid #e8ecf1; border-radius: 1.15rem; padding: 1.35rem 1.4rem 1.6rem; box-shadow: 0 12px 28px rgba(30,42,68,.06); }
    .blog-article__kicker { margin: 0 0 0.45rem; font-size: 0.78rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #f47b20; }
    .blog-article__title { margin: 0 0 0.65rem; font-size: clamp(1.4rem, 2.6vw, 2rem); font-weight: 800; line-height: 1.25; }
    .blog-article__meta { margin: 0 0 1.2rem; color: #64748b; font-size: 0.9rem; }
    .blog-article__body h2 { margin: 1.35rem 0 0.55rem; font-size: 1.15rem; }
    .blog-article__body p, .blog-article__body li { line-height: 1.65; }
    .blog-article__figure { margin: 0 0 1.15rem; border-radius: 14px; overflow: hidden; border: 1px solid #e8ecf1; background: #f8fafc; }
    .blog-article__figure img { display: block; width: 100%; height: auto; }
    .blog-table-wrap { overflow-x: auto; margin: 1rem 0; }
    .blog-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    .blog-table th, .blog-table td { border: 1px solid #e2e8f0; padding: 0.55rem 0.65rem; text-align: left; vertical-align: top; }
    .blog-table thead th { background: #1e2a44; color: #fff; }
    .blog-ssr-foot { margin-top: 1.25rem; font-size: 0.9rem; color: #64748b; }
    .blog-ssr-foot a { color: #f47b20; font-weight: 700; }
  </style>
</head>
<body class="page-public page-blog page-blog-article">
  <main class="blog-ssr-wrap">
    <a class="blog-ssr-back" href="${SITE_ORIGIN}/blog.html"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Back to Blog</a>
    <article class="blog-article" itemscope itemtype="https://schema.org/BlogPosting">
      <p class="blog-article__kicker">CLATutor Blog</p>
      <h1 class="blog-article__title" itemprop="headline">${escapeHtml(parsed.title)}</h1>
      <p class="blog-article__meta">
        <time datetime="${escapeHtml(iso)}" itemprop="datePublished">${escapeHtml(dateLabel)}</time>
        · <span itemprop="author">CLATutor Team</span>
      </p>
      ${lead}
      <div class="blog-article__body" itemprop="articleBody">
        ${bodyHtml}
      </div>
      ${rest}
    </article>
    <p class="blog-ssr-foot">More guides on the <a href="${SITE_ORIGIN}/blog.html">CLATutor Blog</a>.</p>
  </main>
</body>
</html>`;
};

const htmlResponse = (statusCode, html) => ({
  statusCode,
  headers: {
    ...corsHeaders,
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
  },
  body: html,
});

const publishLatestHtmlMirror = async (row) => {
  if (!row || !row.blog) return;
  try {
    const html = buildArticleHtmlDocument(row);
    const putParams = {
      Body: html,
      ContentType: 'text/html; charset=utf-8',
      CacheControl: 'public, max-age=60',
    };
    await s3
      .putObject({
        Bucket: BLOG_BUCKET,
        Key: PUBLIC_HTML_KEY,
        ...putParams,
      })
      .promise();
    if (SITE_BUCKET) {
      await s3
        .putObject({
          Bucket: SITE_BUCKET,
          Key: SITE_HTML_KEY,
          ...putParams,
        })
        .promise();
    }
  } catch (err) {
    console.error('publishLatestHtmlMirror failed:', err.message);
  }
};

/** If newest post has no images, reuse the newest older post's images (display + save safety). */
const withInheritedImages = (rows) => {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return list;
  const latest = list[0];
  const own = Array.isArray(latest.img_url) ? latest.img_url : [];
  if (own.length) return list;
  for (let i = 1; i < list.length; i++) {
    const imgs = Array.isArray(list[i].img_url) ? list[i].img_url : [];
    if (imgs.length) {
      const copy = list.slice();
      copy[0] = { ...latest, img_url: imgs.slice() };
      return copy;
    }
  }
  return list;
};

const fetchNewestImageList = async (connection) => {
  const [prevRows] = await connection.execute(
    `SELECT img_url FROM ${TABLE_NAME}
     WHERE img_url IS NOT NULL
     ORDER BY id DESC, created_at DESC
     LIMIT 25`,
  );
  for (const prev of prevRows || []) {
    const prevImgs = normalizeImgUrl(parseImgUrlColumn(prev.img_url)) || [];
    if (prevImgs.length) return prevImgs;
  }
  return [];
};

const listBlog = async (event) => {
  const params = event.queryStringParameters || {};
  const id = parseId(params.id);
  const format = String(params.format || params.view || '').trim().toLowerCase();
  // Only explicit ?format=html — do not key off Accept (browsers send text/html and would break JSON clients)
  const wantsHtml = format === 'html';

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    let sql = `SELECT ${SELECT_COLUMNS} FROM ${TABLE_NAME} WHERE 1 = 1`;
    const values = [];
    if (id != null) {
      sql += ' AND id = ?';
      values.push(id);
    }
    // Newest publish first (id is auto-increment; more reliable than equal timestamps)
    sql += ' ORDER BY id DESC, created_at DESC';
    // Need a few rows so empty-image latest can inherit visuals from an older post.
    if (id == null) sql += ' LIMIT 50';
    const [rows] = await connection.execute(sql, values);
    let mapped = (rows || []).map(mapRow);
    if (id == null) mapped = withInheritedImages(mapped);

    if (wantsHtml) {
      if (!mapped.length) {
        return htmlResponse(
          404,
          `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><title>No blog yet | CLATutor</title></head><body><p>No blog post published yet.</p><p><a href="${SITE_ORIGIN}/blog.html">Back to Blog</a></p></body></html>`,
        );
      }
      const row = mapped[0];
      // Keep S3 mirror fresh when crawlers hit the HTML endpoint
      publishLatestHtmlMirror(row).catch(() => {});
      return htmlResponse(200, buildArticleHtmlDocument(row));
    }

    if (id != null) {
      if (!mapped.length) return response(404, { message: 'Blog post not found' });
      return response(200, mapped[0]);
    }
    return response(200, mapped);
  } finally {
    if (connection) connection.release();
  }
};

const createBlog = async (event) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const content = parseBlogContent(body.blog ?? body.content ?? body.html);
  if (content === undefined) {
    return response(400, { message: `blog content exceeds ${MAX_BLOG_CHARS} characters` });
  }
  if (!content) return response(400, { message: 'blog is required' });

  let imgUrl = normalizeImgUrl(body.img_url ?? body.imgUrl ?? body.images ?? []) || [];
  let isReplace = parseBoolFlag(body.isReplace ?? body.is_replace, false);
  let isAdditional = parseBoolFlag(body.isAdditional ?? body.is_additional, false);
  // Mutually exclusive: Replace wins if both somehow set
  if (isReplace && isAdditional) isAdditional = false;

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    // Text-only Save: keep the newest previous post's images (do not wipe visuals).
    if (!imgUrl.length && !isReplace) {
      const prevImgs = await fetchNewestImageList(connection);
      if (prevImgs.length) {
        imgUrl = prevImgs;
        isAdditional = true;
      }
    }
    if (!imgUrl.length) {
      isReplace = false;
      isAdditional = false;
    }

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME} (blog, img_url, isReplace, isAdditional)
       VALUES (?, CAST(? AS JSON), ?, ?)`,
      [content, JSON.stringify(imgUrl), isReplace ? 1 : 0, isAdditional ? 1 : 0],
    );
    const id = result && result.insertId;
    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLUMNS} FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [id],
    );
    const post =
      rows && rows[0]
        ? mapRow(rows[0])
        : { id, blog: content, img_url: imgUrl, isReplace, isAdditional, created_at: new Date() };
    await publishLatestHtmlMirror(post);
    return response(201, {
      message: 'Blog post created',
      post,
      htmlUrl: `?format=html`,
      publicHtmlKey: PUBLIC_HTML_KEY,
      publicHtmlUrl: publicObjectUrl(PUBLIC_HTML_KEY),
    });
  } finally {
    if (connection) connection.release();
  }
};

const updateBlog = async (event) => {
  const body = parseBody(event);
  if (!body) return response(400, { message: 'Invalid JSON body' });

  const id = parseId(body.id ?? event.queryStringParameters?.id);
  if (id == null) return response(400, { message: 'A valid blog id is required' });

  const hasContent =
    body.blog !== undefined || body.content !== undefined || body.html !== undefined;
  const hasImages =
    body.img_url !== undefined || body.imgUrl !== undefined || body.images !== undefined;
  const hasFlags =
    body.isReplace !== undefined ||
    body.is_replace !== undefined ||
    body.isAdditional !== undefined ||
    body.is_additional !== undefined;

  if (!hasContent && !hasImages && !hasFlags) {
    return response(400, { message: 'blog, img_url, or flags are required' });
  }

  let content = null;
  if (hasContent) {
    content = parseBlogContent(body.blog ?? body.content ?? body.html);
    if (content === undefined) {
      return response(400, { message: `blog content exceeds ${MAX_BLOG_CHARS} characters` });
    }
    if (!content) return response(400, { message: 'blog is required' });
  }

  let imgUrl = hasImages
    ? normalizeImgUrl(body.img_url ?? body.imgUrl ?? body.images)
    : undefined;

  let isReplace;
  let isAdditional;
  if (hasFlags || hasImages) {
    isReplace = parseBoolFlag(body.isReplace ?? body.is_replace, false);
    isAdditional = parseBoolFlag(body.isAdditional ?? body.is_additional, false);
    if (isReplace && isAdditional) isAdditional = false;
    if (hasImages && !(imgUrl || []).length) {
      isReplace = false;
      isAdditional = false;
    }
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    // Empty img_url on update (and not an explicit Replace wipe) → keep previous images.
    if (hasImages && !(imgUrl || []).length && !isReplace) {
      const prevImgs = await fetchNewestImageList(connection);
      if (prevImgs.length) {
        imgUrl = prevImgs;
        isAdditional = true;
      }
    }

    const fields = [];
    const values = [];
    if (hasContent) {
      fields.push('blog = ?');
      values.push(content);
    }
    if (hasImages) {
      fields.push('img_url = CAST(? AS JSON)');
      values.push(JSON.stringify(imgUrl || []));
    }
    if (isReplace !== undefined) {
      fields.push('isReplace = ?');
      values.push(isReplace ? 1 : 0);
    }
    if (isAdditional !== undefined) {
      fields.push('isAdditional = ?');
      values.push(isAdditional ? 1 : 0);
    }
    values.push(id);

    const [result] = await connection.execute(
      `UPDATE ${TABLE_NAME} SET ${fields.join(', ')} WHERE id = ?`,
      values,
    );
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Blog post not found' });
    }
    const [rows] = await connection.execute(
      `SELECT ${SELECT_COLUMNS} FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [id],
    );
    return response(200, {
      message: 'Blog post updated',
      post: rows && rows[0] ? mapRow(rows[0]) : null,
    });
  } finally {
    if (connection) connection.release();
  }
};

const deleteBlog = async (event) => {
  const id = parseId(
    event.queryStringParameters?.id ?? (parseBody(event) || {}).id,
  );
  if (id == null) return response(400, { message: 'Blog id is required' });

  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [rows] = await connection.execute(
      `SELECT id, img_url FROM ${TABLE_NAME} WHERE id = ? LIMIT 1`,
      [id],
    );
    if (!rows || !rows.length) {
      return response(404, { message: 'Blog post not found' });
    }
    const s3Keys = keysFromImageField(rows[0].img_url);
    await deleteS3Objects(s3Keys);
    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!result || result.affectedRows === 0) {
      return response(404, { message: 'Blog post not found' });
    }
    return response(200, { message: 'Blog post deleted successfully', id });
  } finally {
    if (connection) connection.release();
  }
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return response(200, { message: 'CORS OK' });

  const qs = event.queryStringParameters || {};
  const action = String(qs.action || '').trim().toLowerCase();

  try {
    if (event.httpMethod === 'GET' && (action === 'download' || action === 'get_download_url')) {
      return await generateDownloadUrl(qs);
    }
    if (event.httpMethod === 'GET') return await listBlog(event);

    requireCrmUser(event);

    const body = parseBody(event);
    if (body == null && event.httpMethod !== 'DELETE') {
      return response(400, { message: 'Invalid JSON body' });
    }
    const bodyAction = String(body?.action || '').trim().toLowerCase();

    if (
      event.httpMethod === 'POST' &&
      (action === 'uploadurl' ||
        action === 'get_upload_url' ||
        bodyAction === 'get_upload_url' ||
        bodyAction === 'uploadurl')
    ) {
      return await generateUploadUrl(body || {});
    }
    if (
      event.httpMethod === 'POST' &&
      (action === 'upload' || bodyAction === 'upload')
    ) {
      return await uploadViaApi(body || {});
    }
    if (event.httpMethod === 'POST') return await createBlog(event);
    if (event.httpMethod === 'PUT') return await updateBlog(event);
    if (event.httpMethod === 'DELETE') return await deleteBlog(event);
    return response(405, { message: 'Method Not Allowed' });
  } catch (error) {
    console.error('blog request failed:', error);
    return response(error.statusCode || 500, {
      message: error.statusCode ? error.message : 'Internal Server Error',
    });
  }
};
