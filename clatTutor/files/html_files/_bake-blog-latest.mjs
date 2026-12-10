import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(__dirname, 'blog-latest.html');
const cdp =
  'C:\\Users\\DELL\\.cursor\\browser-logs\\cdp-response-Runtime.evaluate-2026-12-10T05-28-20-577Z.json';
const api =
  'https://9d0v8dli3c.execute-api.ap-south-1.amazonaws.com/dev/blog?format=html';

function clean(html) {
  let h = String(html || '');
  h = h.replace(/\s*data-cursor-ref="e\d+"/g, '');
  if (!/^<!DOCTYPE/i.test(h)) h = '<!DOCTYPE html>\n' + h;

  const origin = h.includes('https://www.clatutor.com')
    ? 'https://www.clatutor.com'
    : 'https://clatutor.com';
  const target = `${origin}/html_files/blog-latest.html`;
  h = h.replace(
    /<link rel="canonical" href="[^"]*"/g,
    `<link rel="canonical" href="${target}"`
  );
  h = h.replace(
    /<meta property="og:url" content="[^"]*"/g,
    `<meta property="og:url" content="${target}"`
  );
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
  if (!/CLAT 2028/i.test(html)) throw new Error('missing CLAT 2028 title');
  if (!/8 Dec 2026|2026-12-08/.test(html)) throw new Error('missing Dec 8 2026 date');
  fs.writeFileSync(out, html, 'utf8');
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  console.log('Wrote', out, html.length, 'bytes');
  console.log('title:', title);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
