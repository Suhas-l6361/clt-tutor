import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(__dirname, 'blog-latest.html');
const cdp =
  'C:\\Users\\DELL\\.cursor\\browser-logs\\cdp-response-Runtime.evaluate-2026-12-02T15-32-53-979Z.json';
const api =
  'https://9d0v8dli3c.execute-api.ap-south-1.amazonaws.com/dev/blog?format=html';

function clean(html) {
  let h = String(html || '');
  h = h.replace(/\s*data-cursor-ref="e\d+"/g, '');
  if (!/^<!DOCTYPE/i.test(h)) h = '<!DOCTYPE html>\n' + h;
  return h;
}

async function main() {
  let html = '';
  try {
    const res = await fetch(api);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    html = await res.text();
  } catch (e) {
    const raw = fs.readFileSync(cdp, 'utf8');
    const j = JSON.parse(raw);
    html = j?.result?.value || '';
    if (!html) throw e;
  }
  html = clean(html);
  if (/Loading latest post/i.test(html)) throw new Error('still has Loading placeholder');
  if (!/How to Balance Class 11/i.test(html)) throw new Error('missing article title');
  fs.writeFileSync(out, html, 'utf8');
  console.log('Wrote', out, html.length, 'bytes');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
