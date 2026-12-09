/**
 * One-off health probe for testGpt. Do not commit secrets output.
 * Usage: node _probe_testgpt.mjs
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API = 'https://9d0v8dli3c.execute-api.ap-south-1.amazonaws.com/dev/testGpt';

async function post(body, headers = {}) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (_) {}
  return { status: res.status, json, text };
}

function mintToken(secret) {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const header = enc({ alg: 'HS256', typ: 'JWT' });
  const payload = enc({
    sub: 'healthcheck',
    iss: 'clatutor',
    aud: 'clatutor-crm',
    iat: now,
    exp: now + 300,
    jti: crypto.randomUUID(),
    role: 'crm',
    userType: 'admin',
    name: 'HealthCheck',
  });
  const input = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', secret).update(input).digest('base64url');
  return `${input}.${sig}`;
}

const unauth = await post({ message: 'hi' });
console.log('UNAUTH_STATUS', unauth.status);
console.log('UNAUTH_BODY', unauth.text);

let secret = '';
try {
  const statePath = path.join(__dirname, '.serverless', 'serverless-state.json');
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  secret = String(state?.service?.provider?.environment?.JWT_SECRET || '').trim();
} catch (_) {}

if (!secret) {
  console.log('AUTH_SKIPPED', 'no JWT secret in deploy state');
  process.exit(0);
}

const token = mintToken(secret);
const auth = await post(
  { message: 'Say OK in one word' },
  { Authorization: `Bearer ${token}` }
);
console.log('AUTH_STATUS', auth.status);
if (auth.json?.reply) console.log('AUTH_REPLY', auth.json.reply);
else if (auth.json?.message) console.log('AUTH_MESSAGE', auth.json.message);
else console.log('AUTH_BODY', auth.text);
