import { pool } from './db.js';
import jwt from 'jsonwebtoken';
import AWS from 'aws-sdk';
import { keysFromImageField, deleteS3Objects } from './s3-delete-helper.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const JWT_SECRET = process.env.JWT_SECRET;
const MOCK_TEST_TABLE = 'mock_test';
const MOCK_OMR_UPLOAD_TABLE = 'mock_test_omr_upload';
const PAPER_BUCKET = 'clatutor-mocktest';
const OMR_BUCKET = 'clatutor-omr';
const SOLUTION_BUCKET = 'clatutor-solution';
const STUDENT_OMR_BUCKET = 'clatutor-student-omr';
const s3 = new AWS.S3();

const FILE_KINDS = {
  paper: PAPER_BUCKET,
  omr: OMR_BUCKET,
  solution: SOLUTION_BUCKET,
  uploaded_omr: STUDENT_OMR_BUCKET,
};

const cleanParam = (param) => {
  if (param === undefined || param === null) return null;
  return String(param).replace(/^['"]+|['"]+$/g, '').trim();
};

const getUserFromToken = (event) => {
  if (!JWT_SECRET) return null;
  try {
    const headers = event.headers || {};
    const authHeader = headers.Authorization || headers.authorization || '';
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.replace('Bearer ', '').trim();
    if (!token) return null;
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    console.error('Error decoding JWT token:', error);
    return null;
  }
};

const cleanUrl = (val) => {
  if (val === undefined) return undefined;
  if (val === null) return null;
  const t = String(val).trim();
  return t ? t.slice(0, 1000) : null;
};

const pickTitle = (data) => {
  if (!data || typeof data !== 'object') return '';
  if (data.Title != null) return String(data.Title).trim();
  if (data.title != null) return String(data.title).trim();
  return '';
};

const pickPaperUrl = (data) => {
  if (data.queationPaper_url !== undefined) return data.queationPaper_url;
  if (data.questionPaper_url !== undefined) return data.questionPaper_url;
  if (data.question_paper_url !== undefined) return data.question_paper_url;
  return undefined;
};

const pickOmrUrl = (data) => {
  if (data.omr_url !== undefined) return data.omr_url;
  if (data.omrUrl !== undefined) return data.omrUrl;
  return undefined;
};

const pickAnswerKeyUrl = (data) => {
  if (data.answerkeyUrl !== undefined) return data.answerkeyUrl;
  if (data.answerKeyUrl !== undefined) return data.answerKeyUrl;
  if (data.answer_key_url !== undefined) return data.answer_key_url;
  return undefined;
};

const resolveFileKind = (raw) => {
  const k = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (
    k === 'paper' ||
    k === 'questionpaper' ||
    k === 'question_paper' ||
    k === 'queationpaper' ||
    k === 'queationpaper_url' ||
    k === 'queation_paper' ||
    k === 'queationpaperurl'
  ) {
    return 'paper';
  }
  if (k === 'omr' || k === 'omr_url' || k === 'omrurl') return 'omr';
  if (
    k === 'uploaded_omr' ||
    k === 'filled_omr' ||
    k === 'student_omr' ||
    k === 'studentomr'
  ) {
    return 'uploaded_omr';
  }
  if (
    k === 'solution' ||
    k === 'answerkey' ||
    k === 'answer_key' ||
    k === 'answerkeyurl' ||
    k === 'answer_key_url'
  ) {
    return 'solution';
  }
  return '';
};

const bucketForKind = (kind) => FILE_KINDS[kind] || '';

const ensureMockTestSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${MOCK_TEST_TABLE} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      Title VARCHAR(50),
      queationPaper_url VARCHAR(1000),
      omr_url VARCHAR(1000),
      answerkeyUrl VARCHAR(1000),
      added_by VARCHAR(50),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const ensureColumn = async (columnName, ddl) => {
    const [rows] = await connection.execute(
      `
        SELECT COUNT(*) AS cnt
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = ?
          AND COLUMN_NAME = ?
      `,
      [MOCK_TEST_TABLE, columnName],
    );
    if (Array.isArray(rows) && rows[0] && Number(rows[0].cnt) === 0) {
      await connection.execute(`ALTER TABLE ${MOCK_TEST_TABLE} ADD COLUMN ${ddl}`);
    }
  };

  await ensureColumn('Title', 'Title VARCHAR(50)');
  await ensureColumn('queationPaper_url', 'queationPaper_url VARCHAR(1000)');
  await ensureColumn('omr_url', 'omr_url VARCHAR(1000)');
  await ensureColumn('answerkeyUrl', 'answerkeyUrl VARCHAR(1000)');
  await ensureColumn('added_by', 'added_by VARCHAR(50)');
  await ensureColumn('created_at', 'created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
  await ensureColumn('uploaded_omr', 'uploaded_omr VARCHAR(1000)');
  await ensureColumn('uploaded_by', 'uploaded_by VARCHAR(50)');

  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${MOCK_OMR_UPLOAD_TABLE} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      mock_id INT NOT NULL,
      student_email VARCHAR(100) NOT NULL,
      student_name VARCHAR(100),
      student_id VARCHAR(50),
      uploaded_omr VARCHAR(1000) NOT NULL,
      uploaded_by VARCHAR(50),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_mock_student_omr (mock_id, student_email)
    )
  `);

  const ensureUploadCol = async (columnName, ddl) => {
    const [rows] = await connection.execute(
      `
        SELECT COUNT(*) AS cnt
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = ?
          AND COLUMN_NAME = ?
      `,
      [MOCK_OMR_UPLOAD_TABLE, columnName],
    );
    if (Array.isArray(rows) && rows[0] && Number(rows[0].cnt) === 0) {
      await connection.execute(`ALTER TABLE ${MOCK_OMR_UPLOAD_TABLE} ADD COLUMN ${ddl}`);
    }
  };
  await ensureUploadCol('uploaded_by', 'uploaded_by VARCHAR(50)');
};

const generateUploadUrl = async (body) => {
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    const fileName = data?.fileName ? String(data.fileName).trim() : '';
    const fileType = data?.fileType ? String(data.fileType).trim() : '';
    const kind = resolveFileKind(data?.kind || data?.field || data?.type);
    const bucket = bucketForKind(kind);
    if (!fileName || !fileType) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'fileName and fileType are required' }),
      };
    }
    if (!bucket) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({
          message:
            'kind is required: paper (clatutor-mocktest), omr (clatutor-omr), solution (clatutor-solution), or uploaded_omr (clatutor-student-omr)',
        }),
      };
    }
    const uploadUrl = await s3.getSignedUrlPromise('putObject', {
      Bucket: bucket,
      Key: fileName,
      Expires: 300,
      ContentType: fileType,
    });
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        uploadUrl,
        key: fileName,
        kind,
        fileUrl: `https://${bucket}.s3.amazonaws.com/${fileName}`,
        bucket,
      }),
    };
  } catch (error) {
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Failed to generate upload URL', error: error.message }),
    };
  }
};

const generateDownloadUrl = async (queryStringParameters) => {
  try {
    const params = queryStringParameters || {};
    const key = params.key ? String(params.key).trim() : '';
    const filename = params.filename ? String(params.filename).trim() : '';
    const kind = resolveFileKind(params.kind || params.field || params.type);
    const bucket = bucketForKind(kind);
    if (!key) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'key is required' }) };
    }
    if (!bucket) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({
          message: 'kind is required: paper, omr, or solution',
        }),
      };
    }
    const inline = params.inline === '1' || params.inline === 'true';
    const dispositionType = inline ? 'inline' : 'attachment';
    const keyExtMatch = String(key).toLowerCase().match(/\.([a-z0-9]{2,5})$/);
    const keyExt = keyExtMatch ? keyExtMatch[1] : 'pdf';
    const requested = String(filename || key.split('/').pop() || 'download')
      .replace(/[\\/:"*?<>|\r\n]+/g, '-')
      .replace(/"+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160) || 'download';
    let downloadName = requested;
    if (!/\.[a-z0-9]{2,5}$/i.test(downloadName)) {
      downloadName += '.' + (keyExt || 'pdf');
    }
    if (!keyExt || keyExt === 'pdf') {
      downloadName = downloadName.replace(/\.[a-z0-9]{2,5}$/i, '') + '.pdf';
    }
    const contentType =
      /\.pdf$/i.test(downloadName)
        ? 'application/pdf'
        : /\.png$/i.test(downloadName)
          ? 'image/png'
          : /\.jpe?g$/i.test(downloadName)
            ? 'image/jpeg'
            : /\.docx$/i.test(downloadName)
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'application/pdf';
    const downloadUrl = await s3.getSignedUrlPromise('getObject', {
      Bucket: bucket,
      Key: key,
      Expires: 300,
      ResponseContentDisposition: `${dispositionType}; filename="${downloadName}"`,
      ResponseContentType: contentType,
    });
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ downloadUrl, key, kind, filename: downloadName, bucket }),
    };
  } catch (error) {
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Failed to generate download URL', error: error.message }),
    };
  }
};

const getMockTests = async (queryStringParameters) => {
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureMockTestSchema(connection);
    const params = queryStringParameters || {};
    const id = params.id != null ? cleanParam(params.id) : null;
    const title = params.Title != null ? cleanParam(params.Title) : params.title != null ? cleanParam(params.title) : null;
    const addedBy = params.added_by != null ? cleanParam(params.added_by) : null;

    const studentEmail = String(params.student_email || params.email || '')
      .trim()
      .toLowerCase();

    let query = `SELECT id, Title, queationPaper_url, omr_url, answerkeyUrl, uploaded_omr, uploaded_by, added_by, created_at FROM ${MOCK_TEST_TABLE} WHERE 1=1`;
    const queryParams = [];
    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id, 10));
    }
    if (title) {
      query += ' AND Title LIKE ?';
      queryParams.push(`%${title}%`);
    }
    if (addedBy) {
      query += ' AND added_by = ?';
      queryParams.push(addedBy);
    }
    query += ' ORDER BY created_at DESC';
    const [rows] = await connection.execute(query, queryParams);

    if (!studentEmail) {
      return { statusCode: 200, headers: corsHeaders, body: JSON.stringify(rows) };
    }

    const ids = rows.map((r) => r.id).filter((id) => id != null);
    const uploadByMock = Object.create(null);
    if (ids.length) {
      const placeholders = ids.map(() => '?').join(', ');
      const [uploads] = await connection.execute(
        `SELECT mock_id, uploaded_omr, uploaded_by FROM ${MOCK_OMR_UPLOAD_TABLE} WHERE student_email = ? AND mock_id IN (${placeholders})`,
        [studentEmail, ...ids],
      );
      (uploads || []).forEach((u) => {
        uploadByMock[u.mock_id] = u;
      });
    }

    const payload = rows.map((r) => {
      const rec = uploadByMock[r.id] || null;
      const submittedKey = rec && rec.uploaded_omr ? rec.uploaded_omr : null;
      const submitted = !!submittedKey;
      return {
        ...r,
        uploaded_omr: submittedKey,
        uploaded_by: submitted ? (rec.uploaded_by || studentEmail) : null,
        omr_submitted: submitted,
        solution_locked: !submitted,
        answerkeyUrl: submitted ? r.answerkeyUrl : null,
      };
    });

    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify(payload) };
  } catch (error) {
    console.error('Error in getMockTests:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_) {}
    }
  }
};

const createMockTest = async (body, event) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'Invalid request body' }) };
    }

    const title = pickTitle(data).slice(0, 50);
    const paperUrl = cleanUrl(pickPaperUrl(data));
    const omrUrl = cleanUrl(pickOmrUrl(data));
    const answerUrl = cleanUrl(pickAnswerKeyUrl(data));
    const userFromToken = getUserFromToken(event);
    const addedBy = userFromToken
      ? (userFromToken.email || userFromToken.name || null)
      : data.added_by != null
        ? String(data.added_by).trim().slice(0, 50)
        : null;

    if (!title) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'Title is required' }) };
    }

    connection = await pool.getConnection();
    await ensureMockTestSchema(connection);
    const [result] = await connection.execute(
      `INSERT INTO ${MOCK_TEST_TABLE} (Title, queationPaper_url, omr_url, answerkeyUrl, added_by) VALUES (?, ?, ?, ?, ?)`,
      [title, paperUrl || null, omrUrl || null, answerUrl || null, addedBy || null],
    );
    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Mock test created successfully', id: result.insertId }),
    };
  } catch (error) {
    console.error('Error in createMockTest:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_) {}
    }
  }
};

const replaceFileIfChanged = async (bucket, previousVal, nextVal) => {
  if (nextVal === undefined) return;
  const oldKeys = keysFromImageField(previousVal);
  const newKeys = keysFromImageField(nextVal);
  const stale = oldKeys.filter((k) => newKeys.indexOf(k) === -1);
  if (stale.length) await deleteS3Objects(s3, bucket, stale);
};

const updateMockTest = async (body, event) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'Invalid request body' }) };
    }
    const id = data.id != null ? parseInt(data.id, 10) : null;
    if (id == null || Number.isNaN(id)) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'id is required' }) };
    }

    connection = await pool.getConnection();
    await ensureMockTestSchema(connection);
    const [existing] = await connection.execute(`SELECT * FROM ${MOCK_TEST_TABLE} WHERE id = ?`, [id]);
    if (!existing.length) {
      return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ message: 'Record not found' }) };
    }
    const row = existing[0];

    const updateFields = [];
    const updateParams = [];
    if (data.Title !== undefined || data.title !== undefined) {
      updateFields.push('Title = ?');
      updateParams.push(pickTitle(data).slice(0, 50) || null);
    }
    if (pickPaperUrl(data) !== undefined) {
      const next = cleanUrl(pickPaperUrl(data));
      await replaceFileIfChanged(PAPER_BUCKET, row.queationPaper_url, next);
      updateFields.push('queationPaper_url = ?');
      updateParams.push(next);
    }
    if (pickOmrUrl(data) !== undefined) {
      const next = cleanUrl(pickOmrUrl(data));
      await replaceFileIfChanged(OMR_BUCKET, row.omr_url, next);
      updateFields.push('omr_url = ?');
      updateParams.push(next);
    }
    if (pickAnswerKeyUrl(data) !== undefined) {
      const next = cleanUrl(pickAnswerKeyUrl(data));
      await replaceFileIfChanged(SOLUTION_BUCKET, row.answerkeyUrl, next);
      updateFields.push('answerkeyUrl = ?');
      updateParams.push(next);
    }
    if (data.added_by !== undefined) {
      updateFields.push('added_by = ?');
      updateParams.push((data.added_by == null ? null : String(data.added_by).trim().slice(0, 50)) || null);
    } else {
      const userFromToken = getUserFromToken(event);
      if (userFromToken) {
        updateFields.push('added_by = ?');
        updateParams.push((userFromToken.email || userFromToken.name || '').slice(0, 50) || null);
      }
    }
    if (data.uploaded_omr !== undefined) {
      updateFields.push('uploaded_omr = ?');
      updateParams.push(cleanUrl(data.uploaded_omr));
    }
    if (data.uploaded_by !== undefined) {
      updateFields.push('uploaded_by = ?');
      updateParams.push((data.uploaded_by == null ? null : String(data.uploaded_by).trim().slice(0, 50)) || null);
    }
    if (!updateFields.length) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'No fields to update' }) };
    }

    updateParams.push(id);
    await connection.execute(`UPDATE ${MOCK_TEST_TABLE} SET ${updateFields.join(', ')} WHERE id = ?`, updateParams);
    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ message: 'Mock test updated successfully' }) };
  } catch (error) {
    console.error('Error in updateMockTest:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_) {}
    }
  }
};

const deleteMockTest = async (body) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'Invalid request body' }) };
    }
    let ids = [];
    if (Array.isArray(data.ids)) ids = data.ids.map((x) => parseInt(x, 10)).filter((x) => !Number.isNaN(x));
    else if (data.id !== undefined && data.id !== null) {
      const n = parseInt(data.id, 10);
      if (!Number.isNaN(n)) ids = [n];
    }
    if (!ids.length) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'Provide id or ids array to delete' }) };
    }

    connection = await pool.getConnection();
    await ensureMockTestSchema(connection);
    const placeholders = ids.map(() => '?').join(', ');
    const [rows] = await connection.execute(
      `SELECT id, queationPaper_url, omr_url, answerkeyUrl FROM ${MOCK_TEST_TABLE} WHERE id IN (${placeholders})`,
      ids,
    );
    if (!rows.length) {
      return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ message: 'No record(s) found to delete' }) };
    }
    const [uploadRows] = await connection.execute(
      `SELECT uploaded_omr FROM ${MOCK_OMR_UPLOAD_TABLE} WHERE mock_id IN (${placeholders})`,
      ids,
    );
    await deleteS3Objects(s3, PAPER_BUCKET, rows.flatMap((r) => keysFromImageField(r.queationPaper_url)));
    await deleteS3Objects(s3, OMR_BUCKET, rows.flatMap((r) => keysFromImageField(r.omr_url)));
    await deleteS3Objects(s3, SOLUTION_BUCKET, rows.flatMap((r) => keysFromImageField(r.answerkeyUrl)));
    await deleteS3Objects(s3, STUDENT_OMR_BUCKET, (uploadRows || []).flatMap((r) => keysFromImageField(r.uploaded_omr)));
    await connection.execute(`DELETE FROM ${MOCK_OMR_UPLOAD_TABLE} WHERE mock_id IN (${placeholders})`, ids);
    const [result] = await connection.execute(`DELETE FROM ${MOCK_TEST_TABLE} WHERE id IN (${placeholders})`, ids);
    if (!result.affectedRows) {
      return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ message: 'No record(s) found to delete' }) };
    }
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Record(s) deleted successfully', deletedCount: result.affectedRows }),
    };
  } catch (error) {
    console.error('Error in deleteMockTest:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_) {}
    }
  }
};

const submitStudentOmr = async (body) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'Invalid request body' }) };
    }
    const id = data.id != null ? parseInt(data.id, 10) : NaN;
    const email = String(data.student_email || data.email || '')
      .trim()
      .toLowerCase()
      .slice(0, 100);
    const name = data.student_name != null ? String(data.student_name).trim().slice(0, 100) : null;
    const studentId =
      data.student_id != null && String(data.student_id).trim()
        ? String(data.student_id).trim().slice(0, 50)
        : null;
    const uploaded = cleanUrl(data.uploaded_omr || data.omr_url);
    if (!id || Number.isNaN(id)) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'id is required' }) };
    }
    if (!email) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'student_email is required' }),
      };
    }
    if (!uploaded) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'uploaded_omr file is required' }),
      };
    }

    connection = await pool.getConnection();
    await ensureMockTestSchema(connection);
    const [existing] = await connection.execute(`SELECT id FROM ${MOCK_TEST_TABLE} WHERE id = ?`, [id]);
    if (!existing.length) {
      return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ message: 'Mock test not found' }) };
    }

    await connection.execute(
      `
        INSERT INTO ${MOCK_OMR_UPLOAD_TABLE}
          (mock_id, student_email, student_name, student_id, uploaded_omr, uploaded_by)
        VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          uploaded_omr = VALUES(uploaded_omr),
          uploaded_by = VALUES(uploaded_by),
          student_name = VALUES(student_name),
          student_id = VALUES(student_id)
      `,
      [id, email, name, studentId, uploaded, email.slice(0, 50)],
    );

    await connection.execute(
      `UPDATE ${MOCK_TEST_TABLE} SET uploaded_omr = ?, uploaded_by = ? WHERE id = ?`,
      [uploaded, email.slice(0, 50), id],
    );

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'OMR submitted successfully',
        omr_submitted: true,
        solution_locked: false,
        uploaded_omr: uploaded,
        uploaded_by: email.slice(0, 50),
        id,
      }),
    };
  } catch (error) {
    console.error('Error in submitStudentOmr:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_) {}
    }
  }
};

export const handler = async (event) => {
  const { httpMethod, body, queryStringParameters } = event;
  let parsedBody = null;
  if (body) {
    try {
      parsedBody = typeof body === 'string' ? JSON.parse(body) : body;
    } catch (e) {
      console.error('Error parsing body:', e);
    }
  }

  if (httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ message: 'CORS OK' }) };
  }

  try {
    if (httpMethod === 'GET' && queryStringParameters?.action === 'get_download_url') {
      return await generateDownloadUrl(queryStringParameters);
    }
    if (httpMethod === 'POST' && parsedBody?.action === 'get_upload_url') {
      return await generateUploadUrl(parsedBody);
    }
    if (httpMethod === 'POST' && parsedBody?.action === 'submit_omr') {
      return await submitStudentOmr(parsedBody);
    }

    switch (httpMethod) {
      case 'GET':
        return await getMockTests(queryStringParameters);
      case 'POST':
        return await createMockTest(parsedBody || body, event);
      case 'PUT':
        return await updateMockTest(parsedBody || body, event);
      case 'DELETE':
        return await deleteMockTest(parsedBody || body);
      default:
        return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ message: 'Method Not Allowed' }) };
    }
  } catch (error) {
    console.error('Error handling request:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Internal Server Error', error: error.message }),
    };
  }
};
