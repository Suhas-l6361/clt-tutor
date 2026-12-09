import mysql from 'mysql2/promise';

const required = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'];
const missing = required.filter((name) => !String(process.env[name] || '').trim());

if (missing.length) {
  throw new Error(`Missing database environment variables: ${missing.join(', ')}`);
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  queueLimit: 200,
  idleTimeout: 180000,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
});

pool.on('error', (error) => {
  console.error('Database pool error:', error);
});

export { pool };
