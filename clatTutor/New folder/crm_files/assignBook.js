import { pool } from './db.js';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST,GET,PUT,DELETE',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

const TABLE_NAME = 'assignBook';

const DATE_COLS = [
  'oneAssigned',
  'sixAssigned',
  'sevenAssigned',
  'eightAssigned',
  'nineAssigned',
  'tenthAssigned',
];

const cleanParam = (param) => {
  if (param === undefined || param === null) return null;
  return String(param).replace(/^['"]+|['"]+$/g, '').trim();
};

const toStr = (v) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

const toIntOrNull = (v) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = parseInt(String(v).trim(), 10);
  return Number.isFinite(n) ? n : null;
};

const toDateOrNull = (v) => {
  const s = toStr(v);
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const y = m[1];
    const mo = m[2];
    const d = m[3];
    if (y === '0000' || mo === '00' || d === '00') return null;
    return `${y}-${mo}-${d}`;
  }
  m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (m) {
    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    if (m[3] === '0000' || mm === '00' || dd === '00') return null;
    return `${m[3]}-${mm}-${dd}`;
  }
  return null;
};

const SELECT_LIST = [
  'id',
  'student_id',
  'student_name',
  'branch',
  ...DATE_COLS.map((c) => `DATE_FORMAT(${c}, '%Y-%m-%d') AS ${c}`),
  'extra',
  'added_by',
  'created_at',
].join(', ');

const toDateInput = (v) => toDateOrNull(v);

const normalizeExtraList = (raw) => {
  let value = raw;
  if (value == null || value === '') return [];
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch (_) {
      return [];
    }
  }
  const items = [];
  if (Array.isArray(value)) {
    value.forEach((entry) => {
      if (entry == null) return;
      if (typeof entry === 'string' || typeof entry === 'number') {
        items.push({ book: String(entry).trim(), date: null });
        return;
      }
      if (typeof entry !== 'object') return;
      const book = toStr(entry.book != null ? entry.book : entry.name != null ? entry.name : entry.title);
      const date = toDateInput(entry.date != null ? entry.date : entry.assigned);
      if (!book && !date) return;
      items.push({ book: book || '', date });
    });
    return items;
  }
  if (typeof value === 'object') {
    Object.keys(value).forEach((key) => {
      const book = String(key).trim();
      const date = toDateInput(value[key]);
      if (!book && !date) return;
      items.push({ book, date });
    });
  }
  return items;
};

const extraToDb = (raw) => {
  const list = normalizeExtraList(raw).filter((item) => item && item.date);
  if (!list.length) return null;
  return JSON.stringify(list);
};

const rowHasIssuedDates = (dates, extraRaw) => {
  const hasCore = DATE_COLS.some((col) => !!toDateOrNull(dates && dates[col]));
  if (hasCore) return true;
  return normalizeExtraList(extraRaw).some((item) => item && item.date);
};

const parseExtraFromRow = (row) => {
  if (!row || typeof row !== 'object') return row;
  row.extra = normalizeExtraList(row.extra);
  return row;
};

const ensureSchema = async (connection) => {
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
      id INT PRIMARY KEY AUTO_INCREMENT,
      student_id INT NOT NULL,
      student_name VARCHAR(50),
      branch VARCHAR(50),
      oneAssigned DATE,
      sixAssigned DATE,
      sevenAssigned DATE,
      eightAssigned DATE,
      nineAssigned DATE,
      tenthAssigned DATE,
      extra JSON,
      added_by VARCHAR(50),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_assign_book_student (student_id)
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

  await ensureColumn('student_id', 'student_id INT NOT NULL');
  await ensureColumn('student_name', 'student_name VARCHAR(50)');
  await ensureColumn('branch', 'branch VARCHAR(50)');
  await ensureColumn('oneAssigned', 'oneAssigned DATE');
  await ensureColumn('sixAssigned', 'sixAssigned DATE');
  await ensureColumn('sevenAssigned', 'sevenAssigned DATE');
  await ensureColumn('eightAssigned', 'eightAssigned DATE');
  await ensureColumn('nineAssigned', 'nineAssigned DATE');
  await ensureColumn('tenthAssigned', 'tenthAssigned DATE');
  await ensureColumn('extra', 'extra JSON');
  await ensureColumn('added_by', 'added_by VARCHAR(50)');
  await ensureColumn('created_at', 'created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');

  const [idx] = await connection.execute(
    `
      SELECT COUNT(*) AS cnt
      FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND INDEX_NAME = 'uniq_assign_book_student'
    `,
    [TABLE_NAME],
  );
  if (Array.isArray(idx) && idx[0] && Number(idx[0].cnt) === 0) {
    try {
      await connection.execute(
        `ALTER TABLE ${TABLE_NAME} ADD UNIQUE KEY uniq_assign_book_student (student_id)`,
      );
    } catch (e) {
      console.warn('Could not add unique key on student_id:', e.message);
    }
  }
};

const getAssignBooks = async (queryStringParameters) => {
  let connection;
  try {
    connection = await pool.getConnection();
    await ensureSchema(connection);

    const params = queryStringParameters || {};
    const id = toIntOrNull(params.id);
    const studentId = toIntOrNull(params.student_id != null ? params.student_id : params.studentId);
    const branch = params.branch != null ? cleanParam(params.branch) : null;

    let query = `SELECT ${SELECT_LIST} FROM ${TABLE_NAME} WHERE 1=1`;
    const queryParams = [];

    if (id != null) {
      query += ' AND id = ?';
      queryParams.push(id);
    }
    if (studentId != null) {
      query += ' AND student_id = ?';
      queryParams.push(studentId);
    }
    if (branch) {
      query += ' AND branch = ?';
      queryParams.push(branch);
    }

    query += ' ORDER BY created_at DESC';
    const [rows] = await connection.execute(query, queryParams);
    const parsed = (Array.isArray(rows) ? rows : []).map(parseExtraFromRow);
    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify(parsed) };
  } catch (error) {
    console.error('Error in getAssignBooks:', error);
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

const pickDateFields = (data) => {
  const out = {};
  DATE_COLS.forEach((col) => {
    if (data[col] !== undefined) out[col] = toDateOrNull(data[col]);
  });
  return out;
};

const createAssignBook = async (body) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Invalid request body' }),
      };
    }

    const studentId = toIntOrNull(data.student_id != null ? data.student_id : data.studentId);
    if (studentId == null) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'student_id is required' }),
      };
    }

    const studentName = toStr(data.student_name != null ? data.student_name : data.studentName);
    const branch = toStr(data.branch);
    const addedBy = toStr(data.added_by != null ? data.added_by : data.addedBy);
    const dates = pickDateFields(data);
    const extraJson = extraToDb(data.extra);
    const issued = rowHasIssuedDates(
      {
        oneAssigned: dates.oneAssigned ?? null,
        sixAssigned: dates.sixAssigned ?? null,
        sevenAssigned: dates.sevenAssigned ?? null,
        eightAssigned: dates.eightAssigned ?? null,
        nineAssigned: dates.nineAssigned ?? null,
        tenthAssigned: dates.tenthAssigned ?? null,
      },
      data.extra,
    );

    connection = await pool.getConnection();
    await ensureSchema(connection);

    if (!issued) {
      await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE student_id = ?`, [studentId]);
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({
          message: 'Book assignment cleared',
          id: null,
          row: null,
          cleared: true,
        }),
      };
    }

    const [result] = await connection.execute(
      `INSERT INTO ${TABLE_NAME}
        (student_id, student_name, branch, oneAssigned, sixAssigned, sevenAssigned, eightAssigned, nineAssigned, tenthAssigned, extra, added_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
        student_name = VALUES(student_name),
        branch = VALUES(branch),
        oneAssigned = VALUES(oneAssigned),
        sixAssigned = VALUES(sixAssigned),
        sevenAssigned = VALUES(sevenAssigned),
        eightAssigned = VALUES(eightAssigned),
        nineAssigned = VALUES(nineAssigned),
        tenthAssigned = VALUES(tenthAssigned),
        extra = VALUES(extra),
        added_by = VALUES(added_by)`,
      [
        studentId,
        studentName,
        branch,
        dates.oneAssigned ?? null,
        dates.sixAssigned ?? null,
        dates.sevenAssigned ?? null,
        dates.eightAssigned ?? null,
        dates.nineAssigned ?? null,
        dates.tenthAssigned ?? null,
        extraJson,
        addedBy,
      ],
    );

    const [rows] = await connection.execute(
      `SELECT ${SELECT_LIST} FROM ${TABLE_NAME} WHERE student_id = ? LIMIT 1`,
      [studentId],
    );
    if (rows[0]) parseExtraFromRow(rows[0]);

    return {
      statusCode: result.insertId ? 201 : 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: result.insertId ? 'Book assignment created' : 'Book assignment updated',
        id: rows[0] ? rows[0].id : result.insertId,
        row: rows[0] || null,
      }),
    };
  } catch (error) {
    console.error('Error in createAssignBook:', error);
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

const updateAssignBook = async (body) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Invalid request body' }),
      };
    }

    const id = toIntOrNull(data.id);
    const studentId = toIntOrNull(data.student_id != null ? data.student_id : data.studentId);
    if (id == null && studentId == null) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'id or student_id is required' }),
      };
    }

    connection = await pool.getConnection();
    await ensureSchema(connection);

    const whereCol = id != null ? 'id' : 'student_id';
    const whereVal = id != null ? id : studentId;
    const [existing] = await connection.execute(
      `SELECT id FROM ${TABLE_NAME} WHERE ${whereCol} = ? LIMIT 1`,
      [whereVal],
    );
    if (!existing.length) {
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Record not found' }),
      };
    }

    const updateFields = [];
    const updateParams = [];

    if (data.student_id !== undefined || data.studentId !== undefined) {
      const sid = toIntOrNull(data.student_id != null ? data.student_id : data.studentId);
      if (sid != null) {
        updateFields.push('student_id = ?');
        updateParams.push(sid);
      }
    }
    if (data.student_name !== undefined || data.studentName !== undefined) {
      updateFields.push('student_name = ?');
      updateParams.push(toStr(data.student_name != null ? data.student_name : data.studentName));
    }
    if (data.branch !== undefined) {
      updateFields.push('branch = ?');
      updateParams.push(toStr(data.branch));
    }
    if (data.added_by !== undefined || data.addedBy !== undefined) {
      updateFields.push('added_by = ?');
      updateParams.push(toStr(data.added_by != null ? data.added_by : data.addedBy));
    }
    DATE_COLS.forEach((col) => {
      if (data[col] !== undefined) {
        updateFields.push(`${col} = ?`);
        updateParams.push(toDateOrNull(data[col]));
      }
    });
    if (data.extra !== undefined) {
      updateFields.push('extra = ?');
      updateParams.push(extraToDb(data.extra));
    }

    if (!updateFields.length) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'No fields to update' }),
      };
    }

    updateParams.push(whereVal);
    await connection.execute(
      `UPDATE ${TABLE_NAME} SET ${updateFields.join(', ')} WHERE ${whereCol} = ?`,
      updateParams,
    );

    const [rows] = await connection.execute(
      `SELECT ${SELECT_LIST} FROM ${TABLE_NAME} WHERE ${whereCol} = ? LIMIT 1`,
      [whereVal],
    );
    if (rows[0]) parseExtraFromRow(rows[0]);

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ message: 'Book assignment updated', row: rows[0] || null }),
    };
  } catch (error) {
    console.error('Error in updateAssignBook:', error);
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

const deleteAssignBook = async (body) => {
  let connection;
  try {
    const data = typeof body === 'string' ? JSON.parse(body) : body;
    if (!data || typeof data !== 'object') {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Invalid request body' }),
      };
    }

    let ids = [];
    if (Array.isArray(data.ids)) {
      ids = data.ids.map((x) => parseInt(x, 10)).filter((x) => !Number.isNaN(x));
    } else if (data.id !== undefined && data.id !== null) {
      const n = parseInt(data.id, 10);
      if (!Number.isNaN(n)) ids = [n];
    }

    const studentId = toIntOrNull(data.student_id != null ? data.student_id : data.studentId);

    if (!ids.length && studentId == null) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'Provide id, ids, or student_id to delete' }),
      };
    }

    connection = await pool.getConnection();
    await ensureSchema(connection);

    let result;
    if (ids.length) {
      const placeholders = ids.map(() => '?').join(', ');
      [result] = await connection.execute(
        `DELETE FROM ${TABLE_NAME} WHERE id IN (${placeholders})`,
        ids,
      );
    } else {
      [result] = await connection.execute(`DELETE FROM ${TABLE_NAME} WHERE student_id = ?`, [
        studentId,
      ]);
    }

    if (!result.affectedRows) {
      return {
        statusCode: 404,
        headers: corsHeaders,
        body: JSON.stringify({ message: 'No record(s) found to delete' }),
      };
    }

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        message: 'Record(s) deleted successfully',
        deletedCount: result.affectedRows,
      }),
    };
  } catch (error) {
    console.error('Error in deleteAssignBook:', error);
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
    switch (httpMethod) {
      case 'GET':
        return await getAssignBooks(queryStringParameters);
      case 'POST':
        return await createAssignBook(parsedBody || body);
      case 'PUT':
        return await updateAssignBook(parsedBody || body);
      case 'DELETE':
        return await deleteAssignBook(parsedBody || body);
      default:
        return {
          statusCode: 405,
          headers: corsHeaders,
          body: JSON.stringify({ message: 'Method Not Allowed' }),
        };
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
