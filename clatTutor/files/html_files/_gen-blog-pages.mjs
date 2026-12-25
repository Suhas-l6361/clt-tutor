/**
 * Generates blog category + article pages with shared chrome.
 * Run: node html_files/_gen-blog-pages.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = __dirname;

const filters = (active) => {
  const items = [
    ['../blog.html', 'All', active === 'all'],
    ['blog-clat.html', 'CLAT', active === 'clat'],
    ['blog-ailet.html', 'AILET', active === 'ailet'],
    ['blog-english.html', 'English Language', active === 'english'],
    ['blog-current-affairs.html', 'Current Affairs &amp; GK', active === 'ca'],
    ['blog-legal-reasoning.html', 'Legal Reasoning', active === 'legal'],
    ['blog-logical-reasoning.html', 'Logical Reasoning', active === 'logical'],
    ['blog-quantitative.html', 'Quantitative Techniques', active === 'quant'],
    ['blog-mock-tests.html', 'Mock Tests', active === 'mock'],
    ['blog-nlus.html', 'NLUs', active === 'nlus'],
  ];
  return items
    .map(
      ([href, label, on]) =>
        `<a class="ba-filter${on ? ' is-active' : ''}" href="${href}">${label}</a>`,
    )
    .join('\n          ');
};

const header = `  <header class="site-header">
    <div class="container inner">
      <div class="header-left">
        <a href="../index.html" class="logo" style="text-decoration: none; color: inherit"
          ><img src="../image/Clat%20Logo.png" alt="" class="logo__mark" width="32" height="32" /><span class="logo__word">CLAT<span class="logo__accent">utor</span></span></a
        >
        <span class="logo__tag">Shaping Minds Since 2008</span>
      </div>
      <nav class="header-center site-nav" aria-label="Primary">
        <a class="site-nav__link" href="../offline-centers.html"><img src="../image/location.png" alt="" class="site-nav__link-icon" width="18" height="18" loading="lazy" /> <span class="site-nav__stacked">Offline Centers<br />and Courses</span></a>
        <a class="site-nav__link" href="../courses-online.html"><img src="../image/courses.png" alt="" class="site-nav__link-icon" width="18" height="18" loading="lazy" /> Online Courses</a>
        <a class="site-nav__link" href="whyclattutor.html"><img src="../image/why.png" alt="" class="site-nav__link-icon" width="18" height="18" loading="lazy" /><span class="site-nav__link-label">Why CLAT<span class="logo__accent">utor</span>?</span></a>
        <a class="site-nav__link" href="admission.html"><img src="../image/admission.png" alt="" class="site-nav__link-icon" width="18" height="18" loading="lazy" /> Admission</a>
        <a class="site-nav__link" href="clatgk&amp;ck.html"><img src="../image/clat%20gk.png" alt="" class="site-nav__link-icon" width="18" height="18" loading="lazy" /> CLAT GK &amp; CA</a>
        <a class="site-nav__link" href="../blog.html" aria-current="page"><img src="../image/blog.png" alt="" class="site-nav__link-icon" width="18" height="18" loading="lazy" /> Blog</a>
        <a class="site-nav__link" href="contactus.html"><img src="../image/phone.png" alt="" class="site-nav__link-icon" width="18" height="18" loading="lazy" /> Contact us</a>
      </nav>
      <div class="header-right nav-actions nav-auth">
        <a href="../login.html" class="hero-btn-animated hero-btn-animated--ghost site-header__login">
          <img src="../image/login.png" alt="" class="nav-auth__btn-icon" width="18" height="18" loading="lazy" />
          <span class="text">Log In</span>
          <span class="circle"></span>
          <svg viewBox="0 0 24 24" class="arr-1" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M16.1716 10.9999L10.8076 5.63589L12.2218 4.22168L20 11.9999L12.2218 19.778L10.8076 18.3638L16.1716 12.9999H4V10.9999H16.1716Z"></path>
          </svg>
        </a>
      </div>
    </div>
  </header>`;

const footer = `  <footer class="site-footer">
    <div class="site-footer__main">
      <div class="container site-footer__grid">
        <div class="site-footer__brand">
          <div class="site-footer__logo-block">
            <span class="site-footer__logo-mark" aria-hidden="true"><img src="../image/Clat%20Logo.png" alt="" width="28" height="28" loading="lazy" /></span>
            <span class="site-footer__logo-word">CLAT<span class="site-footer__logo-accent">utor</span></span>
          </div>
          <p class="site-footer__tagline">Learn. Practise. Succeed.</p>
        </div>
        <div class="site-footer__col">
          <h3 class="site-footer__heading">Blog</h3>
          <ul class="site-footer__links">
            <li><a href="../blog.html">All articles</a></li>
            <li><a href="blog-preparation.html">Preparation</a></li>
            <li><a href="blog-current-affairs.html">Current affairs</a></li>
            <li><a href="blog-legal-reasoning.html">Legal reasoning</a></li>
          </ul>
        </div>
        <div class="site-footer__col">
          <h3 class="site-footer__heading">Exams</h3>
          <ul class="site-footer__links">
            <li><a href="blog-clat.html">CLAT</a></li>
            <li><a href="blog-ailet.html">AILET</a></li>
            <li><a href="blog-nlus.html">NLUs</a></li>
          </ul>
        </div>
        <div class="site-footer__col site-footer__col--contact">
          <h3 class="site-footer__heading">Contact</h3>
          <ul class="site-footer__contact">
            <li><a href="tel:+918150884422"><i class="fa-solid fa-phone" aria-hidden="true"></i><span>(+91) 8150884422</span></a></li>
            <li><a href="mailto:hello@clatutor.com"><i class="fa-solid fa-envelope" aria-hidden="true"></i><span>hello@clatutor.com</span></a></li>
          </ul>
        </div>
      </div>
    </div>
    <div class="site-footer__bar">
      <div class="container site-footer__bar-inner">
        <p class="site-footer__copy">© 2026 CLATutor Bangalore. All Rights Reserved.</p>
      </div>
    </div>
  </footer>`;

const ARTICLE_FILES = new Set([
  'blog-winning-strategy.html',
  'blog-crack-legal-reasoning.html',
  'blog-analyse-mocks.html',
  'blog-ca-for-clat.html',
  'blog-preparation.html',
]);

const OG_IMAGE = 'https://clatutor.com/image/Clat%20Logo.png';
const SITE_VERIFICATION = 'nihNFmyE89dhunfEUS1DG81zyo1o6rreY-kY7-jJNxQ';

function ogTitleFrom(title) {
  return title.replace(/\s*\|\s*CLATutor(?:\s+Blog)?\s*$/i, '').trim();
}

function page({ title, description, file, activeFilter, wide, body }) {
  const canonical = `https://clatutor.com/html_files/${file}`;
  const ogT = ogTitleFrom(title);
  const isArticle = ARTICLE_FILES.has(file);
  const ogType = isArticle ? 'article' : 'website';
  const jsonLd = isArticle
    ? {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: ogT,
        description,
        author: { '@type': 'Organization', name: 'CLATutor Team' },
        publisher: {
          '@type': 'Organization',
          name: 'CLATutor',
          url: 'https://clatutor.com',
          logo: { '@type': 'ImageObject', url: OG_IMAGE },
        },
        mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
        image: [OG_IMAGE],
        inLanguage: 'en-IN',
      }
    : {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: ogT,
        description,
        url: canonical,
        publisher: {
          '@type': 'Organization',
          name: 'CLATutor',
          url: 'https://clatutor.com',
          logo: { '@type': 'ImageObject', url: OG_IMAGE },
        },
        inLanguage: 'en-IN',
      };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <meta name="description" content="${description}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <meta name="author" content="CLATutor" />
  <meta name="google-site-verification" content="${SITE_VERIFICATION}" />
  <link rel="canonical" href="${canonical}" />
  <meta property="og:type" content="${ogType}" />
  <meta property="og:site_name" content="CLATutor" />
  <meta property="og:locale" content="en_IN" />
  <meta property="og:title" content="${ogT}" />
  <meta property="og:description" content="${description}" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:image" content="${OG_IMAGE}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${ogT}" />
  <meta name="twitter:description" content="${description}" />
  <meta name="twitter:image" content="${OG_IMAGE}" />
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
  <link rel="icon" type="image/png" href="../image/Clat%20Logo.png" />
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/css/all.min.css" />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&amp;family=Poppins:wght@400;500;600;700;800&amp;display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="../css/app.css" />
  <link rel="stylesheet" href="../css/header-nav.css" />
  <link rel="stylesheet" href="../css/index.css" />
  <link rel="stylesheet" href="../css/blog-article.css?v=20260417logoY1" />
  <!-- Google tag (gtag.js) AW-762412452 -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=AW-762412452"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    window.__clatGoogleTagQueued = true;
    gtag('js', new Date());
    gtag('config', 'AW-762412452');
  </script>
  <script src="../js/site-protection.js" data-protection-mode="public" defer></script>
</head>
<body class="page-public page-blog-article">
${header}
  <main id="main-content" class="ba-main">
    <nav class="ba-filters" aria-label="Blog categories">
          ${filters(activeFilter)}
    </nav>
    <div class="ba-wrap${wide ? ' ba-wrap--wide' : ''}">
${body}
    </div>
  </main>
${footer}
  <script src="../js/main-dropdown.js"></script>
</body>
</html>
`;
}

const card = (href, tag, title, copy) => `<a class="ba-card" href="${href}">
            <span class="ba-card__tag">${tag}</span>
            <h3 class="ba-card__title">${title}</h3>
            <p class="ba-card__copy">${copy}</p>
            <span class="ba-card__go">Open →</span>
          </a>`;

const related = (cardsHtml) => `      <section class="ba-related" aria-label="Related articles">
        <h2 class="ba-related__title">Related reading</h2>
        <div class="ba-grid">
          ${cardsHtml}
        </div>
      </section>`;

const pages = [
  {
    file: 'blog-all-articles.html',
    title: 'All Blog Articles | CLATutor',
    description: 'Browse all CLATutor law entrance articles and guides.',
    canonical: 'blog-all-articles.html',
    activeFilter: 'all',
    wide: true,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / All articles</p>
      <span class="ba-kicker">Library</span>
      <h1 class="ba-title">All articles</h1>
      <p class="ba-lead">Every CLATutor guide in one place — strategy, mocks, current affairs, exam hubs and how we coach students for NLU admissions.</p>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time></p>
      <div class="ba-grid">
          ${card('blog-clat-2027-controversy.html', 'CLAT 2027', 'The controversy, the result, and your next move', 'Counselling is on hold until at least 7 January 2027. What happened, what the rank means, and the steps to take this week.')}
          ${card('blog-winning-strategy.html', 'CLAT', 'Winning CLAT preparation strategy', 'Build a year-long plan that protects reading, CA and timed practice — without burning out before the real paper.')}
          ${card('blog-crack-legal-reasoning.html', 'Legal Reasoning', 'Crack Legal Reasoning with confidence', 'A repeatable principle → facts → answer habit so you stop guessing and start applying the passage rule.')}
          ${card('blog-analyse-mocks.html', 'Mock Tests', 'Analyse mock tests effectively', 'Turn every score into an error log, a timing fix and a concrete drill for the next 48 hours.')}
          ${card('blog-ca-for-clat.html', 'Current Affairs', 'Important CA for CLAT', 'What news actually shows up in CLAT passages — and a daily system that keeps revision light but sticky.')}
          ${card('blog-preparation.html', 'Preparation', 'Experienced faculty &amp; quality learning', 'How NLSIU mentors, high-quality mocks and practice-intensive materials come together at CLATutor.')}
          ${card('blog-latest.html', 'Latest', 'Latest live article', 'The newest CRM-published post from the CLATutor editorial pipeline.')}
          ${card('clat-ailet-1-year-roadmap.html', 'Roadmap', '1-year CLAT &amp; AILET roadmap', 'A month-by-month shape for foundation, practice, simulation and polish across both papers.')}
          ${card('clat-vs-ailet-vs-slat-2027.html', 'Compare', 'CLAT vs AILET vs SLAT', 'Where the three exams diverge — and how to prep them together without three separate lives.')}
      </div>`,
  },
  {
    file: 'blog-clat.html',
    title: 'CLAT Articles | CLATutor Blog',
    description: 'CLAT preparation articles, strategy and exam guides from CLATutor.',
    canonical: 'blog-clat.html',
    activeFilter: 'clat',
    wide: true,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / CLAT</p>
      <span class="ba-kicker">CLAT</span>
      <h1 class="ba-title">CLAT guides</h1>
      <p class="ba-lead">Strategy, pattern, roadmap and the preparation notes that matter for the Common Law Admission Test — written for students who want clarity, not noise.</p>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time></p>
      <div class="ba-grid">
          ${card('blog-clat-2027-controversy.html', 'CLAT 2027', 'The controversy, the result, and your next move', 'Counselling is on hold until at least 7 January 2027. What happened, what the rank means, and the steps to take this week.')}
          ${card('blog-winning-strategy.html', 'Strategy', 'Winning CLAT preparation strategy', 'A full-year shape: skills CLAT actually tests, time blocks that stick, and metrics worth tracking.')}
          ${card('blog-latest.html', 'Latest', 'Latest CLAT article', 'Fresh notes from the newest published CLAT post on the blog.')}
          ${card('clat-overview.html', 'Overview', 'CLAT overview', 'Exam basics, NLU pathway and what the paper is really selecting for.')}
          ${card('clat-ailet-1-year-roadmap.html', 'Roadmap', '1-year roadmap', 'Phase-by-phase prep so foundation, mocks and revision do not collide.')}
          ${card('blog-ca-for-clat.html', 'CA', 'Current affairs for CLAT', 'News worth noting, a short daily system, and revision that beats endless scrolling.')}
          ${card('clat-pattern.html', 'Pattern', 'Paper pattern &amp; syllabus', 'Section weights, skills tested and how to allocate practice time honestly.')}
      </div>`,
  },
  {
    file: 'blog-ailet.html',
    title: 'AILET Articles | CLATutor Blog',
    description: 'AILET preparation articles and comparison guides from CLATutor.',
    canonical: 'blog-ailet.html',
    activeFilter: 'ailet',
    wide: true,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / AILET</p>
      <span class="ba-kicker">AILET</span>
      <h1 class="ba-title">AILET guides</h1>
      <p class="ba-lead">NLU Delhi’s entrance — pattern differences, prep overlap with CLAT, and focused reading so you do not treat AILET as an afterthought.</p>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time></p>
      <div class="ba-grid">
          ${card('clat-vs-ailet-vs-slat-2027.html', 'Compare', 'CLAT vs AILET vs SLAT', 'Where AILET diverges on pattern and priority — and how to plan one calendar for both.')}
          ${card('clat-ailet-1-year-roadmap.html', 'Roadmap', '1-year CLAT &amp; AILET roadmap', 'One phased plan that covers both papers without doubling every weekend.')}
          ${card('law-entrance-exams-india-2027.html#ailet', '2027', 'AILET 2027 date &amp; pattern', 'Dates and pattern notes pulled from the full law-entrances guide.')}
          ${card('blog-winning-strategy.html', 'Strategy', 'Preparation strategy', 'Daily habits and reading discipline that transfer cleanly from CLAT into AILET.')}
      </div>`,
  },
  {
    file: 'blog-english.html',
    title: 'English Language Articles | CLATutor Blog',
    description: 'English language and reading comprehension guides for CLAT and law entrances.',
    activeFilter: 'english',
    wide: true,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / English Language</p>
      <span class="ba-kicker">English Language</span>
      <h1 class="ba-title">English Language</h1>
      <p class="ba-lead">Reading comprehension, vocabulary in context and passage skills for CLAT English — built for speed without guessing from outside knowledge.</p>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time></p>
      <div class="ba-grid">
          ${card('blog-winning-strategy.html', 'Strategy', 'Fit English into your year plan', 'Daily reading habits and section timing that protect comprehension under pressure.')}
          ${card('blog-latest.html', 'Latest', 'Latest live article', 'Fresh notes from the newest published post on the CLATutor blog.')}
          ${card('blog-clat.html', 'CLAT', 'CLAT guides hub', 'Strategy, pattern and section guides for the Common Law Admission Test.')}
      </div>`,
  },
  {
    file: 'blog-legal-reasoning.html',
    title: 'Legal Reasoning Articles | CLATutor Blog',
    description: 'Legal reasoning guides for CLAT and other law entrances.',
    activeFilter: 'legal',
    wide: true,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / Legal Reasoning</p>
      <span class="ba-kicker">Legal Reasoning</span>
      <h1 class="ba-title">Legal Reasoning</h1>
      <p class="ba-lead">Passage-based legal reasoning for law entrances — apply the principle on the page, not the statute you memorised last week.</p>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time></p>
      <div class="ba-grid">
          ${card('blog-crack-legal-reasoning.html', 'Guide', 'Crack Legal Reasoning with confidence', 'Underline the rule, map the facts, eliminate outside knowledge — a method you can repeat under time pressure.')}
          ${card('blog-winning-strategy.html', 'Strategy', 'Fit LR into your year plan', 'How much weekly time Legal Reasoning deserves alongside English, LR and CA.')}
          ${card('clat-vs-ailet-vs-slat-2027.html', 'Exams', 'LR across exams', 'How Legal Reasoning shows up differently across CLAT, AILET and SLAT.')}
      </div>`,
  },
  {
    file: 'blog-logical-reasoning.html',
    title: 'Logical Reasoning Articles | CLATutor Blog',
    description: 'Logical reasoning guides for CLAT — critical reasoning, arguments and analytical practice.',
    activeFilter: 'logical',
    wide: true,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / Logical Reasoning</p>
      <span class="ba-kicker">Logical Reasoning</span>
      <h1 class="ba-title">Logical Reasoning</h1>
      <p class="ba-lead">Critical reasoning and analytical practice for law entrances — assumptions, strengthen/weaken, inferences and timed puzzle sets.</p>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time></p>
      <div class="ba-grid">
          ${card('blog-winning-strategy.html', 'Strategy', 'Fit Logical into your year plan', 'How much weekly time Logical Reasoning deserves alongside English, Legal and Quant.')}
          ${card('blog-analyse-mocks.html', 'Mocks', 'Analyse mock tests effectively', 'Track Logical mistakes from mocks with an error log and a next-48-hours drill.')}
          ${card('blog-clat.html', 'CLAT', 'CLAT guides hub', 'Strategy, pattern and section guides for the Common Law Admission Test.')}
      </div>`,
  },
  {
    file: 'blog-quantitative.html',
    title: 'Quantitative Techniques Articles | CLATutor Blog',
    description: 'Quantitative Techniques guides for CLAT — Class 10 maths, data interpretation and speed.',
    activeFilter: 'quant',
    wide: true,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / Quantitative Techniques</p>
      <span class="ba-kicker">Quantitative Techniques</span>
      <h1 class="ba-title">Quantitative Techniques</h1>
      <p class="ba-lead">Class 10-level maths done fast — percentages, DI sets, approximation and the timing discipline that keeps Quant from eating the paper.</p>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time></p>
      <div class="ba-grid">
          ${card('blog-winning-strategy.html', 'Strategy', 'Fit Quant into your year plan', 'How much weekly time Quantitative Techniques deserves alongside the reading-heavy sections.')}
          ${card('blog-analyse-mocks.html', 'Mocks', 'Analyse mock tests effectively', 'Turn every Quant set into accuracy, speed and skip-or-solve judgement.')}
          ${card('blog-clat.html', 'CLAT', 'CLAT guides hub', 'Strategy, pattern and section guides for the Common Law Admission Test.')}
      </div>`,
  },
  {
    file: 'blog-mock-tests.html',
    title: 'Mock Test Articles | CLATutor Blog',
    description: 'How to take and analyse CLAT mock tests effectively.',
    canonical: 'blog-mock-tests.html',
    activeFilter: 'mock',
    wide: true,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / Mock Tests</p>
      <span class="ba-kicker">Mock Tests</span>
      <h1 class="ba-title">Mock tests</h1>
      <p class="ba-lead">Quality mocks and sharp analysis — the core of rigorous preparation at CLATutor, not a pile of unscored papers.</p>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time></p>
      <div class="ba-grid">
          ${card('blog-analyse-mocks.html', 'Guide', 'Analyse mock tests effectively', 'Score → error log → next plan: turn every paper into accuracy, speed and strategy gains.')}
          ${card('blog-preparation.html', 'Approach', 'Why mock quality matters', 'CLATutor’s philosophy: carefully designed mocks that mirror the real pattern.')}
          ${card('clat-courses.html', 'Courses', 'Courses &amp; mocks', 'Batch options, practice cadence and how mocks sit inside CLATutor courses.')}
          ${card('admission.html', 'Counselling', 'Book a counselling session', 'Get help picking a mock rhythm that matches your stage of prep.')}
      </div>`,
  },
  {
    file: 'blog-current-affairs.html',
    title: 'Current Affairs &amp; GK Articles | CLATutor Blog',
    description: 'Current affairs and General Knowledge guides for CLAT aspirants.',
    activeFilter: 'ca',
    wide: true,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / Current Affairs &amp; GK</p>
      <span class="ba-kicker">Current Affairs &amp; GK</span>
      <h1 class="ba-title">Current Affairs &amp; GK</h1>
      <p class="ba-lead">Law-entrance current affairs and General Knowledge — what to note, how to revise, and where to practise without drowning in generic news dumps.</p>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time></p>
      <div class="ba-grid">
          ${card('blog-ca-for-clat.html', 'Guide', 'Important CA for CLAT', 'Sources worth trusting, short notes that stick, and a weekly revision loop.')}
          ${card('clatgk&amp;ck.html', 'Hub', 'CLAT GK &amp; CA hub', 'Daily and monthly resources organised for CLAT-style current affairs and GK.')}
          ${card('blog-winning-strategy.html', 'Strategy', 'Fit CA into your week', 'Sustainable news habits that survive a long prep year.')}
      </div>`,
  },
  {
    file: 'blog-nlus.html',
    title: 'NLU Articles | CLATutor Blog',
    description: 'National Law Universities — admissions, CLAT and counselling guides.',
    canonical: 'blog-nlus.html',
    activeFilter: 'nlus',
    wide: true,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / NLUs</p>
      <span class="ba-kicker">NLUs</span>
      <h1 class="ba-title">NLUs</h1>
      <p class="ba-lead">National Law Universities accepting CLAT — colleges, counselling and the next steps from scorecard to seat.</p>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time></p>
      <div class="ba-grid">
          ${card('clat-nlus.html', 'Colleges', 'NLUs accepting CLAT', 'Campus list and the basics you need before counselling season.')}
          ${card('clat-results.html', 'Results', 'Results &amp; counselling', 'From scorecard to seat — what to expect after the exam.')}
          ${card('clat-overview.html', 'Overview', 'CLAT overview', 'How NLU admissions work through the Common Law Admission Test.')}
          ${card('admission.html', 'Help', 'Talk to CLATutor', 'Free counselling in Bengaluru if you want a clear next step.')}
      </div>`,
  },
  {
    file: 'blog-preparation.html',
    title: 'How CLATutor Prepares Students | CLATutor Blog',
    description: 'Experienced faculty, rigorous mocks and quality learning at CLATutor.',
    canonical: 'blog-preparation.html',
    activeFilter: 'all',
    wide: false,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / Preparation</p>
      <span class="ba-kicker">Preparation</span>
      <h1 class="ba-title">Experienced Faculty. Rigorous Preparation. Quality Learning.</h1>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time> · CLATutor approach · Bengaluru</p>
      <div class="ba-prose">
        <h2>Experienced Faculty</h2>
        <p>At CLATutor, students are guided by a highly experienced faculty team, including several mentors from National Law School of India University (NLSIU), Bengaluru. Their academic expertise and practical insights help students develop a strong understanding of the subjects and build confidence for competitive law entrance examinations.</p>
        <h2>Rigorous Preparation</h2>
        <p>They place great emphasis on the quality of our mock tests. CLATutor conducts carefully designed, high-quality mock examinations that help students experience the actual examination pattern, improve accuracy, manage time effectively and develop strong test-taking strategies.</p>
        <h2>Quality Learning</h2>
        <p>Their study materials are comprehensive and practice-intensive, with extensive exercises, questions and revision resources. The focus is not merely on learning concepts but on applying them effectively through consistent practice.</p>
        <p class="ba-callout">At CLATutor, experienced mentorship, quality mock tests and intensive practice come together to help students prepare with confidence.</p>
      </div>
      <div class="ba-cta">
        <a class="ba-btn ba-btn--primary" href="admission.html">Book counselling</a>
        <a class="ba-btn ba-btn--yellow" href="../blog.html">Back to blog</a>
        <a class="ba-btn ba-btn--ghost" href="whyclattutor.html">Why CLATutor?</a>
      </div>
${related(
      `${card('blog-winning-strategy.html', 'CLAT', 'Winning CLAT preparation strategy', 'Turn mentorship and mocks into a year-long plan you can actually follow.')}
          ${card('blog-analyse-mocks.html', 'Mock Tests', 'Analyse mock tests effectively', 'Get more from every paper with an error log and a next-48-hours drill.')}`,
    )}`,
  },
  {
    file: 'blog-winning-strategy.html',
    title: 'How to Build a Winning CLAT Preparation Strategy | CLATutor',
    description: 'A complete CLAT preparation guide with study plan, time management and expert advice.',
    canonical: 'blog-winning-strategy.html',
    activeFilter: 'clat',
    wide: false,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / <a href="blog-clat.html">CLAT</a> / Strategy</p>
      <span class="ba-kicker">CLAT Preparation</span>
      <h1 class="ba-title">How to Build a Winning CLAT Preparation Strategy</h1>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time> · 8 min read · CLATutor Team</p>
      <p class="ba-lead">A complete guide with a smart study plan, time management tips and expert advice — built for students who want consistency, not last-minute panic.</p>
      <div class="ba-prose">
        <h2>Start with the skills CLAT actually tests</h2>
        <p>CLAT rewards reading speed, comprehension and application. Your plan should protect daily reading and current affairs first, then build section drills around Legal Reasoning, Logical Reasoning, English and Quantitative Techniques.</p>
        <h2>A simple yearly shape</h2>
        <ul>
          <li><strong>Foundation:</strong> concepts + short drills; build a CA notebook.</li>
          <li><strong>Practice:</strong> timed sectional sets; weekly full-length when ready.</li>
          <li><strong>Simulation:</strong> mocks under exam conditions; deep error logs.</li>
          <li><strong>Polish:</strong> revise weak topics; protect sleep and accuracy.</li>
        </ul>
        <h2>Time management that sticks</h2>
        <p>Block a fixed CA slot every day. Keep one longer weekend window for a mock or a long LR/LR set. Track only a few metrics: accuracy by section, time per passage, and repeat mistakes.</p>
        <p class="ba-callout">Experienced mentors, quality mocks and practice-intensive materials make this plan executable — that is the CLATutor approach.</p>
        <h2>Next reads</h2>
        <ul>
          <li><a href="blog-analyse-mocks.html">How to analyse mock tests effectively</a></li>
          <li><a href="blog-crack-legal-reasoning.html">Crack Legal Reasoning with confidence</a></li>
          <li><a href="clat-ailet-1-year-roadmap.html">1-year CLAT &amp; AILET roadmap</a></li>
        </ul>
      </div>
      <div class="ba-cta">
        <a class="ba-btn ba-btn--primary" href="admission.html">Book counselling</a>
        <a class="ba-btn ba-btn--ghost" href="../blog.html">All articles</a>
      </div>
${related(
      `${card('blog-analyse-mocks.html', 'Mock Tests', 'Analyse mock tests effectively', 'Make simulation phase count — score, classify errors, fix within 48 hours.')}
          ${card('blog-crack-legal-reasoning.html', 'Legal Reasoning', 'Crack Legal Reasoning with confidence', 'The principle → facts → answer loop that belongs in every weekly plan.')}`,
    )}`,
  },
  {
    file: 'blog-crack-legal-reasoning.html',
    title: 'Crack Legal Reasoning with Confidence | CLATutor',
    description: 'A clear method for CLAT legal reasoning: principle, facts, answer.',
    canonical: 'blog-crack-legal-reasoning.html',
    activeFilter: 'legal',
    wide: false,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / <a href="blog-legal-reasoning.html">Legal Reasoning</a></p>
      <span class="ba-kicker">Legal Reasoning</span>
      <h1 class="ba-title">Crack Legal Reasoning with Confidence</h1>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time> · 6 min read · CLATutor Team</p>
      <p class="ba-lead">Principle, facts, answer — a repeatable method for passage-based legal reasoning without memorising statutes.</p>
      <div class="ba-prose">
        <h2>What the section really asks</h2>
        <p>Each passage gives you a principle. Your job is to apply that principle to new facts — even if real-world law feels different. Prior legal knowledge helps speed, but it must never override the principle on the page.</p>
        <h2>A three-step habit</h2>
        <ul>
          <li><strong>Underline the rule:</strong> who owes what duty, what exception exists, what outcome follows.</li>
          <li><strong>Map the facts:</strong> match each party and act to the rule’s conditions.</li>
          <li><strong>Eliminate:</strong> drop options that add outside knowledge or ignore an exception.</li>
        </ul>
        <h2>Practice that compounds</h2>
        <p>Do a small set of passages daily. Log every wrong option with the reason: misread principle, rushed facts, or outside knowledge. That log becomes your revision sheet.</p>
        <p class="ba-callout">CLATutor’s practice-intensive materials are built for this loop — concept, application, correction.</p>
      </div>
      <div class="ba-cta">
        <a class="ba-btn ba-btn--yellow" href="blog-legal-reasoning.html">More Legal Reasoning</a>
        <a class="ba-btn ba-btn--ghost" href="../blog.html">Blog home</a>
      </div>
${related(
      `${card('blog-winning-strategy.html', 'CLAT', 'Winning CLAT preparation strategy', 'See how Legal Reasoning fits into a full-year study shape.')}
          ${card('blog-analyse-mocks.html', 'Mock Tests', 'Analyse mock tests effectively', 'Track LR mistakes from mocks the same way you log daily passages.')}`,
    )}`,
  },
  {
    file: 'blog-analyse-mocks.html',
    title: 'How to Analyse Mock Tests Effectively | CLATutor',
    description: 'Turn every CLAT mock into accuracy, speed and strategy gains.',
    canonical: 'blog-analyse-mocks.html',
    activeFilter: 'mock',
    wide: false,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / <a href="blog-mock-tests.html">Mock Tests</a></p>
      <span class="ba-kicker">Mock Tests</span>
      <h1 class="ba-title">How to Analyse Mock Tests Effectively</h1>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time> · 7 min read · CLATutor Team</p>
      <p class="ba-lead">A mock without analysis is just a score. Here is how to turn each paper into better accuracy, timing and strategy.</p>
      <div class="ba-prose">
        <h2>Right after the mock</h2>
        <p>Note energy, timing panic points and any section you guessed heavily. Then wait until you can review calmly — same day if possible.</p>
        <h2>The error log</h2>
        <ul>
          <li>Concept gap vs careless slip vs time pressure</li>
          <li>Section and question type</li>
          <li>One corrective drill for the next 48 hours</li>
        </ul>
        <h2>Quality over quantity</h2>
        <p>CLATutor emphasises carefully designed, high-quality mocks that mirror the real pattern. Fewer serious papers with deep review beat a pile of unscored tests.</p>
        <p class="ba-callout">Improve accuracy, manage time and build test-taking strategy — that is what rigorous preparation looks like.</p>
      </div>
      <div class="ba-cta">
        <a class="ba-btn ba-btn--primary" href="clat-courses.html">See courses &amp; mocks</a>
        <a class="ba-btn ba-btn--ghost" href="blog-mock-tests.html">Mock hub</a>
      </div>
${related(
      `${card('blog-preparation.html', 'Preparation', 'Experienced faculty &amp; quality learning', 'Why CLATutor obsesses over mock quality — and what sits around it.')}
          ${card('blog-winning-strategy.html', 'CLAT', 'Winning CLAT preparation strategy', 'Place mocks inside foundation → practice → simulation → polish.')}`,
    )}`,
  },
  {
    file: 'blog-ca-for-clat.html',
    title: 'Important Current Affairs for CLAT | CLATutor',
    description: 'What current affairs to follow for CLAT and how to revise without drowning in news.',
    canonical: 'blog-ca-for-clat.html',
    activeFilter: 'ca',
    wide: false,
    body: `      <p class="ba-crumb"><a href="../blog.html">Blog</a> / <a href="blog-current-affairs.html">Current Affairs &amp; GK</a></p>
      <span class="ba-kicker">Current Affairs &amp; GK</span>
      <h1 class="ba-title">Important Current Affairs for CLAT</h1>
      <p class="ba-meta"><time datetime="2026-12-15">Updated 15 Dec 2026</time> · 5 min read · CLATutor Team</p>
      <p class="ba-lead">What to follow, how to note it, and how to revise CA without drowning in endless news.</p>
      <div class="ba-prose">
        <h2>Focus on usable news</h2>
        <p>Prioritise India: government and law, major judgments, schemes and constitutional bodies. Add international summits, treaties and conflicts, plus economy headlines that show up in passages.</p>
        <h2>A daily system</h2>
        <ul>
          <li>One trusted source + short notes (who / what / why it matters)</li>
          <li>Weekly revision of the same notes — not new articles only</li>
          <li>Monthly mixed CA quizzes under light time pressure</li>
        </ul>
        <p class="ba-callout">Pair this habit with CLATutor’s GK &amp; CA hub for organised revision, not generic news dumps.</p>
      </div>
      <div class="ba-cta">
        <a class="ba-btn ba-btn--yellow" href="clatgk&amp;ck.html">Open GK &amp; CA hub</a>
        <a class="ba-btn ba-btn--ghost" href="blog-current-affairs.html">CA articles</a>
      </div>
${related(
      `${card('blog-winning-strategy.html', 'CLAT', 'Winning CLAT preparation strategy', 'Protect a fixed daily CA slot inside a realistic year plan.')}
          ${card('blog-preparation.html', 'Preparation', 'Experienced faculty &amp; quality learning', 'How CLATutor pairs mentorship with practice-intensive CA resources.')}`,
    )}`,
  },
];

for (const p of pages) {
  const html = page(p);
  const target = path.join(OUT, p.file);
  fs.writeFileSync(target, html, 'utf8');
  console.log('Wrote', p.file);
}

console.log('Done:', pages.length, 'pages');
