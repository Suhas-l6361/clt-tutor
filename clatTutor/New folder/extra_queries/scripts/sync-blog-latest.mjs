/**
 * Sync latest SSR blog HTML → local Frontend file + optional website S3 key.
 *
 * Usage (from Backend/extra_quries):
 *   npm run sync:blog-latest
 *   npm run sync:blog-latest -- --upload
 *   BLOG_SITE_BUCKET=your-website-bucket npm run sync:blog-latest -- --upload
 *
 * After CRM publish, Lambda already mirrors to:
 *   s3://blog-image-clatutor/public/blog-latest.html
 * When BLOG_SITE_BUCKET is set on the blog function, it also writes:
 *   s3://$BLOG_SITE_BUCKET/html_files/blog-latest.html
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import AWS from 'aws-sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');
const LOCAL = path.join(
  ROOT,
  'Frontend',
  'clatTutor',
  'files',
  'html_files',
  'blog-latest.html',
);
const API =
  process.env.BLOG_HTML_API ||
  'https://9d0v8dli3c.execute-api.ap-south-1.amazonaws.com/dev/blog?format=html';
const SITE_KEY = process.env.BLOG_SITE_HTML_KEY || 'html_files/blog-latest.html';
const PUBLIC_KEY = 'public/blog-latest.html';
const BLOG_BUCKET = process.env.BLOG_S3_BUCKET || 'blog-image-clatutor';
const wantUpload = process.argv.includes('--upload');

async function findWebsiteBucket(s3) {
  if (process.env.BLOG_SITE_BUCKET) return process.env.BLOG_SITE_BUCKET;
  if (process.env.WEBSITE_BUCKET) return process.env.WEBSITE_BUCKET;

  const listed = await s3.listBuckets().promise();
  const names = (listed.Buckets || []).map((b) => b.Name);
  const preferred = names.filter((n) =>
    /clatutor|website|frontend|www|static|hosting|amplify/i.test(n),
  );
  for (const name of preferred.length ? preferred : names) {
    try {
      const r = await s3
        .listObjectsV2({ Bucket: name, Prefix: 'html_files/', MaxKeys: 3 })
        .promise();
      if ((r.Contents || []).length) return name;
    } catch {
      /* skip */
    }
  }
  return '';
}

async function main() {
  const res = await fetch(API);
  const html = await res.text();
  if (!res.ok) throw new Error(`API ${res.status}`);
  if (!/^<!DOCTYPE html>/i.test(html) || /Loading latest post/i.test(html)) {
    throw new Error('API response is not full SSR HTML');
  }

  fs.mkdirSync(path.dirname(LOCAL), { recursive: true });
  fs.writeFileSync(LOCAL, html, 'utf8');
  console.log('Wrote local', LOCAL, `(${html.length} chars)`);

  // Always refresh the public mirror on the blog images bucket
  const s3 = new AWS.S3({ region: process.env.AWS_REGION || 'ap-south-1' });
  const putParams = {
    Body: html,
    ContentType: 'text/html; charset=utf-8',
    CacheControl: 'public, max-age=60',
  };
  await s3
    .putObject({ Bucket: BLOG_BUCKET, Key: PUBLIC_KEY, ...putParams })
    .promise();
  console.log(`Mirrored s3://${BLOG_BUCKET}/${PUBLIC_KEY}`);

  if (!wantUpload) {
    console.log('Skip website upload (pass --upload). CRM publish also mirrors when BLOG_SITE_BUCKET is set.');
    return;
  }

  const websiteBucket = await findWebsiteBucket(s3);
  if (!websiteBucket) {
    console.error('No website bucket found. Set BLOG_SITE_BUCKET and re-run with --upload.');
    process.exitCode = 2;
    return;
  }

  await s3
    .putObject({ Bucket: websiteBucket, Key: SITE_KEY, ...putParams })
    .promise();
  console.log(`Uploaded s3://${websiteBucket}/${SITE_KEY}`);

  if (process.env.CLOUDFRONT_DISTRIBUTION_ID) {
    const cf = new AWS.CloudFront();
    const inv = await cf
      .createInvalidation({
        DistributionId: process.env.CLOUDFRONT_DISTRIBUTION_ID,
        InvalidationBatch: {
          CallerReference: `blog-latest-${Date.now()}`,
          Paths: { Quantity: 1, Items: [`/${SITE_KEY}`] },
        },
      })
      .promise();
    console.log('CloudFront invalidation', inv.Invalidation && inv.Invalidation.Id);
  } else {
    console.log('Set CLOUDFRONT_DISTRIBUTION_ID to invalidate cache after upload.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
