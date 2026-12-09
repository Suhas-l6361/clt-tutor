import { pool } from './db.js';
import AWS from 'aws-sdk';
import { keysFromImageField, deleteS3Objects } from './s3-delete-helper.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'enroll_request';
const ENROLL_IMAGE_BUCKET = 'enrollment-image-clatutor';
const s3 = new AWS.S3();

const ENROLL_SELECT_COLS =
  'id, target_year, course, student_name, parentName, student_email, parent_email, student_PhoneNumber, parent_PhoneNumber, student_dob, address, school_college, stream, source_of_info, parent_profession, caste, photo_url, isResponded, response_message, created_at';

const cleanParam = (param) => {
  if (param === undefined || param === null) return null;
  return String(param).replace(/^['"]+|['"]+$/g, '').trim();
};

const toBoolOrNull = (value) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  const v = String(value).trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'yes') return true;
  if (v === 'false' || v === '0' || v === 'no') return false;
  return null;
};

const trimVarchar50 = (value) => {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.slice(0, 50);
};

const trimResponseMessage = (value) => {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return s.slice(0, 100);
};

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      target_year VARCHAR(50),
      course VARCHAR(50),
      student_name VARCHAR(50),
      parentName VARCHAR(50),
      student_email VARCHAR(100),
      parent_email VARCHAR(100),
      student_PhoneNumber BIGINT,
      parent_PhoneNumber BIGINT,
      student_dob DATE,
      address VARCHAR(1000),
      school_college VARCHAR(100),
      stream VARCHAR(50),
      source_of_info VARCHAR(50),
      parent_profession VARCHAR(50),
      caste VARCHAR(50),
      photo_url VARCHAR(1000),
      isResponded BOOL DEFAULT FALSE,
      response_message VARCHAR(100),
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
      [TABLE_NAME, columnName],
    );
    if (Array.isArray(rows) && rows[0] && Number(rows[0].cnt) === 0) {
      await connection.execute(`ALTER TABLE ${TABLE_NAME} ADD COLUMN ${ddl}`);
    }
  };
  await ensureColumn('isResponded', 'isResponded BOOL DEFAULT FALSE');
  await ensureColumn('response_message', 'response_message VARCHAR(100)');
  await ensureColumn('photo_url', 'photo_url VARCHAR(1000)');
  await ensureColumn('parent_profession', 'parent_profession VARCHAR(50)');
  await ensureColumn('caste', 'caste VARCHAR(50)');
};

const publicPhotoUrl = (keyOrUrl) => {
  if (keyOrUrl == null) return null;
  const k = String(keyOrUrl).trim();
  if (!k) return null;
  if (k.startsWith('http://') || k.startsWith('https://')) return k;
  return `https://${ENROLL_IMAGE_BUCKET}.s3.amazonaws.com/${k}`;
};

const normalizeBase64Payload = (input) => {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const commaIndex = trimmed.indexOf(',');
  return commaIndex >= 0 ? trimmed.slice(commaIndex + 1) : trimmed;
};

const firstNonEmpty = (...vals) => {
  for (const v of vals) {
    if (v == null) continue;
    const s = String(v).trim();
    if (s) return s;
  }
  return '';
};

const uploadImageToS3IfProvided = async (data) => {
  const imgBase64 = firstNonEmpty(data?.photo_base64, data?.img_base64);
  const imgFileName = firstNonEmpty(data?.photo_file_name, data?.img_file_name);
  const imgFileType = firstNonEmpty(data?.photo_file_type, data?.img_file_type);

  if (!imgBase64) return null;

  if (!imgFileName || !imgFileType) {
    throw new Error('file name and file type are required when a photo is provided');
  }

  const base64Data = normalizeBase64Payload(imgBase64);
  if (!base64Data) {
    throw new Error('photo base64 is empty or invalid');
  }

  const fileBuffer = Buffer.from(base64Data, 'base64');
  if (!fileBuffer || fileBuffer.length === 0) {
    throw new Error('Unable to decode photo base64');
  }

  await s3
    .putObject({
      Bucket: ENROLL_IMAGE_BUCKET,
      Key: imgFileName,
      Body: fileBuffer,
      ContentType: imgFileType,
    })
    .promise();

  return imgFileName;
};

const resolvePhotoUrlFromBody = async (data) => {
  const uploadedKey = await uploadImageToS3IfProvided(data);
  if (uploadedKey) return publicPhotoUrl(uploadedKey);
  if (data?.photo_url !== undefined) {
    const raw = data.photo_url == null ? '' : String(data.photo_url).trim();
    return raw ? publicPhotoUrl(raw) : null;
  }
  return undefined;
};

const generateUploadUrl = async (body) => {
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    const fileName = data?.fileName ? String(data.fileName).trim() : '';
    const fileType = data?.fileType ? String(data.fileType).trim() : '';

    if (!fileName || !fileType) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'fileName and fileType are required' }),
      };
    }

    const uploadUrl = await s3.getSignedUrlPromise('putObject', {
      Bucket: ENROLL_IMAGE_BUCKET,
      Key: fileName,
      Expires: 300,
      ContentType: fileType,
    });

    const fileUrl = `https://${ENROLL_IMAGE_BUCKET}.s3.amazonaws.com/${fileName}`;

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        uploadUrl,
        key: fileName,
        fileUrl,
        bucket: ENROLL_IMAGE_BUCKET,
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
    const key = queryStringParameters?.key ? String(queryStringParameters.key).trim() : '';
    const filename = queryStringParameters?.filename ? String(queryStringParameters.filename).trim() : '';

    if (!key) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'key is required' }),
      };
    }

    const inline =
      queryStringParameters?.inline === '1' || queryStringParameters?.inline === 'true';
    const dispositionType = inline ? 'inline' : 'attachment';
    const downloadUrl = await s3.getSignedUrlPromise('getObject', {
      Bucket: ENROLL_IMAGE_BUCKET,
      Key: key,
      Expires: 300,
      ResponseContentDisposition: `${dispositionType}; filename="${filename || key}"`,
    });

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        downloadUrl,
        key,
        filename: filename || key,
        bucket: ENROLL_IMAGE_BUCKET,
      }),
    };
  } catch (error) {
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Failed to generate download URL', error: error.message }),
    };
  }
};

const getEnrollRequests = async (queryStringParameters) => {
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const params = queryStringParameters || {};
    const id = params.id != null ? cleanParam(params.id) : null;
    const studentEmail = params.student_email != null ? cleanParam(params.student_email) : null;
    const parentEmail = params.parent_email != null ? cleanParam(params.parent_email) : null;
    const targetYear = params.target_year != null ? cleanParam(params.target_year) : null;
    const course = params.course != null ? cleanParam(params.course) : null;

    let query = `SELECT ${ENROLL_SELECT_COLS} FROM ${TABLE_NAME} WHERE 1=1`;
    const queryParams = [];

    if (id) {
      query += ' AND id = ?';
      queryParams.push(parseInt(id, 10));
    }
    if (studentEmail) {
      query += ' AND student_email = ?';
      queryParams.push(studentEmail);
    }
    if (parentEmail) {
      query += ' AND parent_email = ?';
      queryParams.push(parentEmail);
    }
    if (targetYear) {
      query += ' AND target_year = ?';
      queryParams.push(targetYear);
    }
    if (course) {
      query += ' AND course = ?';
      queryParams.push(course);
    }

    query += ' ORDER BY created_at DESC';
    const [rows] = await connection.execute(query, queryParams);
    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify(rows) };
  } catch (error) {
    console.error('Error in getEnrollRequests:', error);
    return { statusCode: 500, headers: corsHeaders, body: JSON.stringify({ message: 'Internal Server Error', error: error.message }) };
  } finally {
    if (connection) {
      try { connection.release(); } catch (_) {}
    }
  }
};

const createEnrollRequest = async (body) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'Invalid request body' }) };
    }

    const targetYear = data.target_year != null ? String(data.target_year).trim() : '';
    const course = data.course != null ? String(data.course).trim() : '';
    const studentName = data.student_name != null ? String(data.student_name).trim() : '';
    const studentEmail = data.student_email != null ? String(data.student_email).trim() : '';
    const studentPhoneRaw = data.student_PhoneNumber != null ? String(data.student_PhoneNumber).trim() : '';

    if (!targetYear || !course || !studentName || !studentEmail || !studentPhoneRaw) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'target_year, course, student_name, student_email, and student_PhoneNumber are required' }),
      };
    }

    const studentPhone = Number(studentPhoneRaw);
    if (!Number.isFinite(studentPhone)) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'student_PhoneNumber must be a number' }) };
    }

    const parentPhoneRaw = data.parent_PhoneNumber != null ? String(data.parent_PhoneNumber).trim() : '';
    const parentPhone = parentPhoneRaw ? Number(parentPhoneRaw) : null;
    if (parentPhoneRaw && !Number.isFinite(parentPhone)) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'parent_PhoneNumber must be a number' }) };
    }

    const studentDob = data.student_dob != null ? String(data.student_dob).trim() : null;
    const parentProfession = trimVarchar50(data.parent_profession);
    const caste = trimVarchar50(data.caste);
    const photoUrl = (await resolvePhotoUrlFromBody(data)) || null;

    connection = await pool.getConnection();
    await ensureSchema(connection);
    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME} (target_year, course, student_name, parentName, student_email, parent_email, student_PhoneNumber, parent_PhoneNumber, student_dob, address, school_college, stream, source_of_info, parent_profession, caste, photo_url, isResponded) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        targetYear,
        course,
        studentName,
        data.parentName != null ? String(data.parentName).trim() : null,
        studentEmail,
        data.parent_email != null ? String(data.parent_email).trim() : null,
        studentPhone,
        parentPhone,
        studentDob || null,
        data.address != null ? String(data.address).trim() : null,
        data.school_college != null ? String(data.school_college).trim() : null,
        data.stream != null ? String(data.stream).trim() : null,
        data.source_of_info != null ? String(data.source_of_info).trim() : null,
        parentProfession,
        caste,
        photoUrl,
        false,
      ],
    );

    return {
      statusCode: 201,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Enroll request created successfully',
        id: result.insertId,
        photo_url: photoUrl,
      }),
    };
  } catch (error) {
    console.error('Error in createEnrollRequest:', error);
    return { statusCode: 500, headers: corsHeaders, body: JSON.stringify({ message: 'Internal Server Error', error: error.message }) };
  } finally {
    if (connection) {
      try { connection.release(); } catch (_) {}
    }
  }
};

const updateEnrollRequest = async (body) => {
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

    const photoUrl = await resolvePhotoUrlFromBody(data);

    connection = await pool.getConnection();
    await ensureSchema(connection);

    const [existing] = await connection.execute(`SELECT id FROM ${TABLE_NAME} WHERE id = ?`, [id]);
    if (!existing.length) {
      return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ message: 'Record not found' }) };
    }

    const updateFields = [];
    const updateParams = [];

    if (data.target_year !== undefined) { updateFields.push('target_year = ?'); updateParams.push((data.target_year == null ? null : String(data.target_year).trim()) || null); }
    if (data.course !== undefined) { updateFields.push('course = ?'); updateParams.push((data.course == null ? null : String(data.course).trim()) || null); }
    if (data.student_name !== undefined) { updateFields.push('student_name = ?'); updateParams.push((data.student_name == null ? null : String(data.student_name).trim()) || null); }
    if (data.parentName !== undefined) { updateFields.push('parentName = ?'); updateParams.push((data.parentName == null ? null : String(data.parentName).trim()) || null); }
    if (data.student_email !== undefined) { updateFields.push('student_email = ?'); updateParams.push((data.student_email == null ? null : String(data.student_email).trim()) || null); }
    if (data.parent_email !== undefined) { updateFields.push('parent_email = ?'); updateParams.push((data.parent_email == null ? null : String(data.parent_email).trim()) || null); }
    if (data.student_PhoneNumber !== undefined) {
      const p = data.student_PhoneNumber == null || String(data.student_PhoneNumber).trim() === '' ? null : Number(String(data.student_PhoneNumber).trim());
      if (p === null || Number.isFinite(p)) { updateFields.push('student_PhoneNumber = ?'); updateParams.push(p); }
    }
    if (data.parent_PhoneNumber !== undefined) {
      const p = data.parent_PhoneNumber == null || String(data.parent_PhoneNumber).trim() === '' ? null : Number(String(data.parent_PhoneNumber).trim());
      if (p === null || Number.isFinite(p)) { updateFields.push('parent_PhoneNumber = ?'); updateParams.push(p); }
    }
    if (data.student_dob !== undefined) { updateFields.push('student_dob = ?'); updateParams.push((data.student_dob == null ? null : String(data.student_dob).trim()) || null); }
    if (data.address !== undefined) { updateFields.push('address = ?'); updateParams.push((data.address == null ? null : String(data.address).trim()) || null); }
    if (data.school_college !== undefined) { updateFields.push('school_college = ?'); updateParams.push((data.school_college == null ? null : String(data.school_college).trim()) || null); }
    if (data.stream !== undefined) { updateFields.push('stream = ?'); updateParams.push((data.stream == null ? null : String(data.stream).trim()) || null); }
    if (data.source_of_info !== undefined) { updateFields.push('source_of_info = ?'); updateParams.push((data.source_of_info == null ? null : String(data.source_of_info).trim()) || null); }
    if (data.parent_profession !== undefined) { updateFields.push('parent_profession = ?'); updateParams.push(trimVarchar50(data.parent_profession)); }
    if (data.caste !== undefined) { updateFields.push('caste = ?'); updateParams.push(trimVarchar50(data.caste)); }
    if (data.isResponded !== undefined) { updateFields.push('isResponded = ?'); updateParams.push(toBoolOrNull(data.isResponded)); }
    if (data.response_message !== undefined) {
      updateFields.push('response_message = ?');
      updateParams.push(trimResponseMessage(data.response_message));
    }
    if (photoUrl !== undefined) {
      updateFields.push('photo_url = ?');
      updateParams.push(photoUrl);
    }

    if (!updateFields.length) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ message: 'No fields to update' }) };
    }

    updateParams.push(id);
    await connection.execute(`UPDATE ${TABLE_NAME} SET ${updateFields.join(', ')} WHERE id = ?`, updateParams);
    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ message: 'Enroll request updated successfully', photo_url: photoUrl !== undefined ? photoUrl : undefined }) };
  } catch (error) {
    console.error('Error in updateEnrollRequest:', error);
    return { statusCode: 500, headers: corsHeaders, body: JSON.stringify({ message: 'Internal Server Error', error: error.message }) };
  } finally {
    if (connection) {
      try { connection.release(); } catch (_) {}
    }
  }
};

const deleteEnrollRequest = async (body) => {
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
    await ensureSchema(connection);
    const placeholders = ids.map(() => '?').join(', ');
    const [rows] = await connection.execute(
      `SELECT id, photo_url FROM ${TABLE_NAME} WHERE id IN (${placeholders})`,
      ids,
    );
    if (!rows.length) {
      return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ message: 'No record(s) found to delete' }) };
    }

    const s3Keys = rows.flatMap((r) => keysFromImageField(r.photo_url));
    await deleteS3Objects(s3, ENROLL_IMAGE_BUCKET, s3Keys);

    const [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE id IN (${placeholders})`, ids);

    if (!result.affectedRows) {
      return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ message: 'No record(s) found to delete' }) };
    }

    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ message: 'Record(s) deleted successfully', deletedCount: result.affectedRows }) };
  } catch (error) {
    console.error('Error in deleteEnrollRequest:', error);
    return { statusCode: 500, headers: corsHeaders, body: JSON.stringify({ message: 'Internal Server Error', error: error.message }) };
  } finally {
    if (connection) {
      try { connection.release(); } catch (_) {}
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

    switch (httpMethod) {
      case 'GET':
        return await getEnrollRequests(queryStringParameters);
      case 'POST':
        return await createEnrollRequest(parsedBody || body);
      case 'PUT':
        return await updateEnrollRequest(parsedBody || body);
      case 'DELETE':
        return await deleteEnrollRequest(parsedBody || body);
      default:
        return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ message: 'Method Not Allowed' }) };
    }
  } catch (error) {
    console.error('Error handling request:', error);
    return { statusCode: 500, headers: corsHeaders, body: JSON.stringify({ message: 'Internal Server Error', error: error.message }) };
  }
};
