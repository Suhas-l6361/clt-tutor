/**
 * CRM Test GPT — isolated Groq chat proxy (free-tier friendly).
 * POST /testGpt  { message, history? }  — CRM JWT required
 * Does not touch DB or other CRM features.
 */
import { requireCrmUser } from './crmJwt.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
/**
 * Free/dev tier: llama-3.3-70b-versatile & llama-3.1-8b-instant shut down Aug 2026.
 * Override with GROQ_MODEL in .env if needed.
 */
const MODEL = String(process.env.GROQ_MODEL || 'openai/gpt-oss-20b').trim();
const MAX_HISTORY = 16;
const MAX_MESSAGE_CHARS = 4000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Requested-With',
  'Access-Control-Allow-Methods': 'OPTIONS,POST',
  'Access-Control-Max-Age': '86400',
  'Content-Type': 'application/json',
};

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

const SYSTEM_PROMPT =
  'You are a clear, helpful assistant for CLATutor staff testing AI chat inside the CRM. ' +
  'Give accurate, easy-to-read answers. Prefer short paragraphs and bullet points when useful. ' +
  'If the question is about CLAT or law-entrance prep, explain simply. ' +
  'If you are unsure, say so. Do not invent institute policies or student data.';

const normalizeHistory = (history) => {
  if (!Array.isArray(history)) return [];
  return history
    .slice(-MAX_HISTORY)
    .map((item) => {
      const role = item && item.role === 'assistant' ? 'assistant' : 'user';
      const content = String(item?.content || '').trim().slice(0, MAX_MESSAGE_CHARS);
      return content ? { role, content } : null;
    })
    .filter(Boolean);
};

const callGroq = async (messages) => {
  const apiKey = String(process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('GROQ_API_KEY is not configured on the server');
    err.statusCode = 503;
    throw err;
  }

  const res = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.5,
      max_tokens: 1200,
      messages,
    }),
  });

  let data = {};
  try {
    data = await res.json();
  } catch (_) {
    data = {};
  }

  if (!res.ok) {
    const detail =
      data?.error?.message ||
      (res.status === 401
        ? 'Groq API key is invalid'
        : res.status === 429
          ? 'Groq rate limit — wait a minute and try again (free tier)'
          : 'Groq request failed');
    const err = new Error(detail);
    err.statusCode = res.status >= 400 && res.status < 600 ? res.status : 502;
    throw err;
  }

  const reply = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!reply) {
    const err = new Error('Empty reply from the model');
    err.statusCode = 502;
    throw err;
  }
  return reply;
};

export const handler = async (event) => {
  if (event?.httpMethod === 'OPTIONS' || event?.requestContext?.http?.method === 'OPTIONS') {
    return response(200, { ok: true });
  }

  try {
    requireCrmUser(event);

    const method = event?.httpMethod || event?.requestContext?.http?.method || 'GET';
    if (method !== 'POST') {
      return response(405, { message: 'Use POST with { message }' });
    }

    const body = parseBody(event);
    if (!body) return response(400, { message: 'Invalid JSON body' });

    const message = String(body.message || '').trim();
    if (!message) return response(400, { message: 'Message is required' });
    if (message.length > MAX_MESSAGE_CHARS) {
      return response(400, { message: `Message too long (max ${MAX_MESSAGE_CHARS} characters)` });
    }

    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...normalizeHistory(body.history),
      { role: 'user', content: message },
    ];

    const reply = await callGroq(messages);
    return response(200, { reply, model: MODEL });
  } catch (error) {
    const status = error?.statusCode || 500;
    const message =
      status === 401 || status === 403
        ? error.message || 'Authentication required'
        : error.message || 'Unable to get a reply right now';
    return response(status, { message });
  }
};
