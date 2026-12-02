/**
 * CloudFront Functions — Viewer request (cloudfront-js-2.0)
 *
 * Paste the chosen `function handler(event) { ... }` into the AWS console.
 *
 * 1) DEFAULT (recommended): redirects blog-latest to server-rendered HTML (no JS),
 *    then appends .html to any other extensionless path.
 *
 * 2) COACHING_ONLY: only the three branch paths get .html — use only if you have
 *    another way to serve other extensionless URLs (otherwise you will get 403/404).
 */

/* -------------------------------------------------------------------------- */
/* DEFAULT — use this unless you know you need a whitelist only              */
/* -------------------------------------------------------------------------- */
function handler(event) {
  var request = event.request;
  var uri = request.uri;

  // Latest blog must be plain HTML for Google / ChatGPT (no "Loading…" JS shell).
  // Target is always the newest post from the API.
  if (
    uri === '/html_files/blog-latest.html' ||
    uri === '/html_files/blog-latest' ||
    uri === '/blog-latest.html' ||
    uri === '/blog-latest'
  ) {
    return {
      statusCode: 302,
      statusDescription: 'Found',
      headers: {
        location: {
          value:
            'https://9d0v8dli3c.execute-api.ap-south-1.amazonaws.com/dev/blog?format=html',
        },
        'cache-control': { value: 'max-age=60' },
      },
    };
  }

  if (uri === '/' || uri.endsWith('/')) {
    return request;
  }

  if (
    /\.(html|htm|css|js|json|png|jpg|jpeg|gif|svg|ico|woff2?|ttf|eot|map|pdf|mp4|webm|xml|txt)$/i.test(
      uri
    )
  ) {
    return request;
  }

  request.uri = uri + '.html';
  return request;
}

/* -------------------------------------------------------------------------- */
/* OPTIONAL — only these three paths get .html (replace handler() with this) */
/* -------------------------------------------------------------------------- */
/*
function handler(event) {
  var request = event.request;
  var uri = request.uri;

  if (uri === "/" || uri.endsWith("/")) {
    return request;
  }

  if (/\.(html|htm|css|js|json|png|jpg|jpeg|gif|svg|ico|woff2?|ttf|eot|map|pdf|mp4|webm|xml|txt)$/i.test(uri)) {
    return request;
  }

  var coachingOnly = [
    "/clat-coaching-jayanagar",
    "/clat-coaching-malleshwaram",
    "/clat-coaching-yelahanka",
    "/clat-coaching-whitefield",
    "/clat-coaching-indiranagar"
  ];

  if (coachingOnly.indexOf(uri) !== -1) {
    request.uri = uri + ".html";
    return request;
  }

  return request;
}
*/
