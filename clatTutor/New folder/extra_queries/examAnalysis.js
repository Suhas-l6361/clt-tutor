/**
 * Student / CRM exam → All-India CLAT style analysis.
 * POST /examAnalysis
 *
 * Rank is DETERMINISTIC from RANK_BANDS (same CLAT-scale marks → same AIR every time).
 * Groq only writes tips/summary for that fixed band — it never invents a new rank.
 */
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = String(process.env.GROQ_MODEL || 'openai/gpt-oss-20b').trim();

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

const num = (v, fallback = null) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const TOPPERS = [
  { year: 2026, air1Marks: 112.75, note: 'CLAT UG 2026 AIR 1 (Geetali Gupta)' },
  { year: 2025, air1Marks: 103.5, note: 'CLAT UG 2025 AIR 1 (Saksham Gautam)' },
];

/** Fixed marks (/120) → AIR bands. Same score always maps here. */
const RANK_BANDS = [
  { min: 110, rankLow: 1, rankHigh: 30, band: '110+', nlu: 'Top ranks — NLSIU / NALSAR range in strong years' },
  { min: 105, rankLow: 1, rankHigh: 150, band: '105–109', nlu: 'Top NLUs (NLSIU, NALSAR) often in reach' },
  { min: 100, rankLow: 50, rankHigh: 300, band: '100–104', nlu: 'Strong shot at top-tier NLUs' },
  { min: 95, rankLow: 150, rankHigh: 600, band: '95–99', nlu: 'NUJS / NLU Jodhpur / GNLU type band' },
  { min: 90, rankLow: 1, rankHigh: 585, band: '90–94', nlu: 'Good NLU zone (mid–upper NLUs)' },
  { min: 85, rankLow: 586, rankHigh: 1955, band: '85–89', nlu: 'Many NLUs still possible' },
  { min: 80, rankLow: 2000, rankHigh: 3500, band: '80–84', nlu: 'Lower / newer NLUs in play' },
  { min: 75, rankLow: 3800, rankHigh: 8000, band: '75–79', nlu: 'Later rounds / newer NLUs — keep pushing' },
  { min: 70, rankLow: 6000, rankHigh: 10000, band: '70–74', nlu: 'Need a clear jump for safer NLU calls' },
  { min: 65, rankLow: 10000, rankHigh: 13000, band: '65–69', nlu: 'Build accuracy — big rank gains per mark here' },
  { min: 60, rankLow: 14000, rankHigh: 17000, band: '60–64', nlu: 'Foundation phase — target 80+ next' },
  { min: 55, rankLow: 18000, rankHigh: 24000, band: '55–59', nlu: 'Focus on accuracy & fewer negatives' },
  { min: 50, rankLow: 25000, rankHigh: 29000, band: '50–54', nlu: 'Rebuild section basics' },
  { min: 45, rankLow: 29000, rankHigh: 32000, band: '45–49', nlu: 'Serious practice needed before CLAT day' },
  { min: 40, rankLow: 34000, rankHigh: 37000, band: '40–44', nlu: 'Reset plan: mocks + weak sections daily' },
  { min: 0, rankLow: 37000, rankHigh: 55000, band: 'Below 40', nlu: 'Start from concepts; track weekly mock gain' },
];

const DISCLAIMER =
  'Approx. All-India rank from a fixed CLATutor marks→AIR band table (same marks = same rank every time). Not an official Consortium of NLUs rank.';

/** Short-lived tip cache so repeated clicks for the same score stay stable. */
const tipCache = new Map();
const TIP_CACHE_TTL_MS = 30 * 60 * 1000;
const TIP_CACHE_MAX = 200;

function scoreFingerprint(score) {
  return [
    score.clatScale,
    score.netMarks,
    score.maxMarks,
    score.correct,
    score.wrong,
    score.unanswered,
    score.grade || '',
  ].join('|');
}

function getCachedTips(key) {
  const hit = tipCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > TIP_CACHE_TTL_MS) {
    tipCache.delete(key);
    return null;
  }
  return hit.ai;
}

function setCachedTips(key, ai) {
  tipCache.set(key, { at: Date.now(), ai });
  if (tipCache.size > TIP_CACHE_MAX) {
    const oldest = tipCache.keys().next().value;
    tipCache.delete(oldest);
  }
}

function estimateAllIndia(clatScale) {
  const score = Math.max(0, Math.min(120, Number(clatScale) || 0));
  // Round to 1 decimal so tiny float noise does not flip bands
  const rounded = Math.round(score * 10) / 10;
  const band = RANK_BANDS.find((b) => rounded >= b.min) || RANK_BANDS[RANK_BANDS.length - 1];
  const vsToppers = TOPPERS.map((t) => ({
    year: t.year,
    air1Marks: t.air1Marks,
    note: t.note,
    gap: Math.round((t.air1Marks - rounded) * 100) / 100,
  }));
  return {
    clatScale: rounded,
    approxRankLabel: `AIR ~${band.rankLow.toLocaleString('en-IN')} – ${band.rankHigh.toLocaleString('en-IN')}`,
    rankLow: band.rankLow,
    rankHigh: band.rankHigh,
    band: band.band,
    nluHint: band.nlu,
    vsToppers,
    sources: [],
    searchBased: false,
    deterministic: true,
    disclaimer: DISCLAIMER,
  };
}

function normalizeScoreInput(body) {
  const correct = num(body.correct, 0);
  const wrong = num(body.wrong, 0);
  const unanswered = num(body.unanswered, 0);
  const totalKey = num(body.total_questions, num(body.total_questions_in_key, 0));
  const marksCorrect = num(body.marks_correct, 1) || 1;
  const marksNegative = num(body.marks_negative, 0.25);
  const percentageIn = num(body.percentage, null);
  const grade = String(body.grade || body.letter_grade || '').trim().toUpperCase().slice(0, 3) || null;
  const title = String(body.title || body.test_title || 'Mock test').trim().slice(0, 160);
  const isOmr = !!(body.isOmr === true || body.isOmr === 1 || Number(body.isOmr) === 1);
  const mode = isOmr ? 'OMR mock' : 'Online test';

  let netMarks = num(body.net_marks, null);
  let maxMarks = num(body.max_marks, null);
  if (netMarks == null) {
    netMarks = correct * marksCorrect - wrong * Math.max(0, marksNegative);
  }
  if (maxMarks == null || maxMarks <= 0) {
    maxMarks = totalKey > 0 ? totalKey * marksCorrect : 120;
  }
  if (maxMarks <= 0) maxMarks = 120;

  let percentage = percentageIn;
  if (percentage == null && maxMarks > 0) {
    percentage = Math.max(0, (netMarks / maxMarks) * 100);
  }
  percentage = Math.round((Number(percentage) || 0) * 10) / 10;

  const clatScale = Math.max(0, Math.min(120, (netMarks / maxMarks) * 120));
  let letter = grade;
  if (!letter) {
    if (percentage >= 90) letter = 'A';
    else if (percentage >= 80) letter = 'B';
    else if (percentage >= 70) letter = 'C';
    else if (percentage >= 60) letter = 'D';
    else letter = 'F';
  }

  return {
    title,
    mode,
    isOmr,
    correct: Math.max(0, Math.round(correct)),
    wrong: Math.max(0, Math.round(wrong)),
    unanswered: Math.max(0, Math.round(unanswered)),
    totalQuestions: Math.max(0, Math.round(totalKey)),
    marksCorrect,
    marksNegative: Math.max(0, marksNegative),
    netMarks: Math.round(netMarks * 100) / 100,
    maxMarks: Math.round(maxMarks * 100) / 100,
    percentage,
    grade: letter,
    clatScale: Math.round(clatScale * 10) / 10,
  };
}

function extractJsonObject(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    // ignore
  }
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch (_) {
    return null;
  }
}

function offlineTips(allIndia, score) {
  return {
    summary: `${allIndia.approxRankLabel} on a CLAT-style scale (~${score.clatScale}/120). Band ${allIndia.band}.`,
    tips: [
      'Review wrong answers today while memory is fresh.',
      'Next mock: protect easy marks; skip 50-50 guesses.',
      `Target the next band above ${allIndia.band} marks.`,
    ],
    offline: true,
    searchBased: false,
  };
}

/**
 * Tips only — rank is already fixed. No browser_search (that caused rank drift).
 */
async function tipsWithGroq(score, allIndia) {
  const apiKey = String(process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) return { ok: false, reason: 'GROQ_API_KEY missing' };

  const prompt = [
    'You are a CLATutor CLAT coach. The student All-India rank is ALREADY FIXED — do not invent or change it.',
    `Fixed rank label: ${allIndia.approxRankLabel}`,
    `Fixed marks band: ${allIndia.band}`,
    `Fixed NLU hint: ${allIndia.nluHint}`,
    `CLAT-scale marks: ${score.clatScale} / 120`,
    `Net: ${score.netMarks} / ${score.maxMarks} (${score.percentage}%)`,
    `Correct ${score.correct}, Wrong ${score.wrong}, Blank ${score.unanswered}`,
    `Test: ${score.title} (${score.mode})`,
    '',
    'Write coaching advice that ASSUMES the fixed rank above. Do not output a different AIR.',
    'Return ONLY valid JSON:',
    '{',
    '  "summary": "2 short sentences that mention the fixed rank band",',
    '  "tips": ["tip1","tip2","tip3"]',
    '}',
  ].join('\n');

  const res = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      max_completion_tokens: 600,
      messages: [
        {
          role: 'system',
          content:
            'Reply with JSON only. Never invent All-India ranks. Use only the fixed rank provided by the user.',
        },
        { role: 'user', content: prompt },
      ],
    }),
  });

  let data = {};
  try {
    data = await res.json();
  } catch (_) {
    data = {};
  }

  if (!res.ok) {
    return { ok: false, reason: data?.error?.message || `Groq failed (${res.status})` };
  }

  const raw = String(data?.choices?.[0]?.message?.content || '').trim();
  const parsed = extractJsonObject(raw);
  if (!parsed) return { ok: false, reason: 'Could not parse tips JSON' };

  const tips = Array.isArray(parsed.tips)
    ? parsed.tips.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 4)
    : [];

  return {
    ok: true,
    ai: {
      summary:
        String(parsed.summary || '').trim().slice(0, 800) ||
        `${allIndia.approxRankLabel} · band ${allIndia.band}.`,
      tips:
        tips.length > 0
          ? tips
          : [
              'Cut careless negatives — each wrong costs 0.25.',
              'Raise accuracy in your weakest section next mock.',
              `Aim for the next marks band above ${allIndia.band}.`,
            ],
      offline: false,
      searchBased: false,
    },
  };
}

export const handler = async (event) => {
  if (event?.httpMethod === 'OPTIONS' || event?.requestContext?.http?.method === 'OPTIONS') {
    return response(200, { ok: true });
  }

  try {
    const method = event?.httpMethod || event?.requestContext?.http?.method || 'GET';
    if (method !== 'POST') {
      return response(405, { message: 'Use POST with exam score fields' });
    }

    const body = parseBody(event);
    if (!body) return response(400, { message: 'Invalid JSON body' });

    const score = normalizeScoreInput(body);
    if (score.totalQuestions <= 0 && score.maxMarks <= 0) {
      return response(400, { message: 'Need total_questions or score fields to analyse' });
    }

    // Rank is always from the fixed table — same marks → same AIR
    const allIndia = estimateAllIndia(score.clatScale);
    const fp = scoreFingerprint(score);

    let ai = getCachedTips(fp);
    let tipMode = ai ? 'cache' : 'pending';

    if (!ai) {
      try {
        const live = await tipsWithGroq(score, allIndia);
        if (live.ok) {
          ai = live.ai;
          tipMode = 'groq_tips';
          setCachedTips(fp, ai);
        } else {
          ai = offlineTips(allIndia, score);
          ai.fallbackReason = live.reason || 'tips unavailable';
          tipMode = 'offline';
          setCachedTips(fp, ai);
        }
      } catch (err) {
        ai = offlineTips(allIndia, score);
        ai.fallbackReason = err?.message || 'tips error';
        tipMode = 'offline';
        setCachedTips(fp, ai);
      }
    }

    return response(200, {
      ok: true,
      score: {
        title: score.title,
        mode: score.mode,
        isOmr: score.isOmr,
        netMarks: score.netMarks,
        maxMarks: score.maxMarks,
        clatScale: score.clatScale,
        percentage: score.percentage,
        grade: score.grade,
        correct: score.correct,
        wrong: score.wrong,
        unanswered: score.unanswered,
      },
      allIndia,
      ai,
      model: MODEL,
      searchMode: tipMode,
      rankMode: 'deterministic_bands',
    });
  } catch (error) {
    return response(500, { message: error?.message || 'Unable to analyse right now' });
  }
};
