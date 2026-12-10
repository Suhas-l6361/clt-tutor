/**
 * CloudFront Functions — Viewer request (cloudfront-js-2.0)
 *
 * Paste the chosen `function handler(event) { ... }` into the AWS console.
 *
 * Serves html_files/blog-latest.html as a real site page (SEO).
 * Do NOT 302 to API Gateway — Google will not index amazonaws.com endpoints.
 *
 * Keep CRM/Lambda sync writing that file (sync:blog-latest / BLOG_SITE_BUCKET).
 */
function handler(event) {
  var request = event.request;
  var uri = request.uri;

  // Extensionless blog-latest → real HTML on clatutor.com
  if (uri === '/html_files/blog-latest' || uri === '/blog-latest') {
    request.uri = '/html_files/blog-latest.html';
    return request;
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
/* OPTIONAL — only these paths get .html (replace handler() with this)        */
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
