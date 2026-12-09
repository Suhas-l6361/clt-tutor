import mysql from 'mysql2/promise';

const pool = mysql.createPool({
  host: 'clatutor.c10iysg0mdm8.ap-south-1.rds.amazonaws.com',
  user: 'Clatutor',
  password: 'Clatutor123!',
  database: 'clatutor',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 200,
  idleTimeout: 180000,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0
});

pool.on('error', (err) => {
  console.error('[offer] Database pool error:', err);
});

export const checkConnection = async () => {
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.ping();
    return true;
  } catch (error) {
    console.error('Database connection health check failed:', error);
    return false;
  } finally {
    if (connection) connection.release();
  }
};

export { pool };