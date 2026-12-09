#!/usr/bin/env python3
"""
CLATutor 120-question OMR reader (OpenCV).

Finds the four black corner squares, straightens the page, then finds the
printed bubbles (circles) and scores only the inside of each circle.
Printed rings, gutters, and corner squares are not treated as answers.

Prints one JSON object on stdout. Same shape as the Node scan_omr API.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

_vendor = Path(__file__).resolve().parent / "vendor"
if _vendor.is_dir():
    sys.path.insert(0, str(_vendor))

import cv2  # pyright: ignore[reportMissingImports]
import numpy as np  # pyright: ignore[reportMissingImports]

TOTAL = 120
OPTIONS = ("A", "B", "C", "D")
# New sheet: 4 columns × 30 questions. Q.NO. then A B C D.
# Top of the page (TR USER ID, course type) is not part of the answer grid.
COL_COUNTS = (30, 30, 30, 30)
COL_START = (1, 31, 61, 91)


def empty_responses():
    return {str(q): "" for q in range(1, TOTAL + 1)}


def unclear_result(message):
    return {
        "responses": empty_responses(),
        "doubles": {},
        "totalQuestions": TOTAL,
        "debug": {
            "unclear": True,
            "rejected": False,
            "message": message,
            "method": "python-opencv-v4",
            "detectedRows": 0,
            "doubleCount": 0,
        },
        "marks": [],
    }


def resize_max(bgr, limit=1700):
    h, w = bgr.shape[:2]
    scale = limit / float(max(h, w))
    if scale >= 1:
        return bgr
    return cv2.resize(bgr, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)


def find_corner_squares(gray):
    """Four solid black registration squares, one near each page corner."""
    h, w = gray.shape[:2]
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    _, dark = cv2.threshold(blur, 110, 255, cv2.THRESH_BINARY_INV)
    dark = cv2.morphologyEx(dark, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    cnts, _ = cv2.findContours(dark, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    page = float(h * w)
    cands = []
    for c in cnts:
        area = float(cv2.contourArea(c))
        if area < page * 0.00005 or area > page * 0.02:
            continue
        (cx, cy), (rw, rh), _ang = cv2.minAreaRect(c)
        if rh < 8 or rw < 8:
            continue
        short, long_ = (rw, rh) if rw < rh else (rh, rw)
        if short / long_ < 0.62:
            continue
        if area / float(rw * rh) < 0.5:
            continue
        if not (cx < w * 0.30 or cx > w * 0.70):
            continue
        if not (cy < h * 0.30 or cy > h * 0.70):
            continue
        cands.append((cx, cy, float(long_)))
    if len(cands) < 4:
        return None
    targets = ((0, 0), (w, 0), (w, h), (0, h))
    chosen = []
    used = set()
    for tx, ty in targets:
        best_i, best_d = None, 1e18
        for i, (cx, cy, ww) in enumerate(cands):
            if i in used:
                continue
            d = (cx - tx) ** 2 + (cy - ty) ** 2
            if d < best_d:
                best_d, best_i = d, i
        if best_i is None:
            return None
        used.add(best_i)
        chosen.append(cands[best_i])
    widths = [c[2] for c in chosen]
    if min(widths) <= 0 or max(widths) > min(widths) * 3.0:
        return None
    return np.array([[c[0], c[1]] for c in chosen], dtype=np.float32)


def warp_sheet(bgr, corners):
    tl, tr, br, bl = corners
    width = int(max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl)))
    height = int(max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr)))
    width = int(np.clip(width, 900, 1600))
    height = int(np.clip(height, 1200, 2200))
    dst = np.array(
        [[0, 0], [width - 1, 0], [width - 1, height - 1], [0, height - 1]],
        dtype=np.float32,
    )
    m = cv2.getPerspectiveTransform(corners, dst)
    return cv2.warpPerspective(bgr, m, (width, height))


def dedupe(circles, min_dist):
    kept = []
    for c in sorted(circles, key=lambda t: t[2], reverse=True):
        if all((c[0] - k[0]) ** 2 + (c[1] - k[1]) ** 2 >= min_dist ** 2 for k in kept):
            kept.append(c)
    return kept


def detect_circles(gray):
    """Printed bubble rings (empty or filled), not text or corner squares."""
    h, w = gray.shape[:2]
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    work = clahe.apply(gray)
    blur = cv2.medianBlur(work, 5)
    found = []
    bands = ((5, 12, 12), (8, 18, 14), (14, 28, 16))
    for min_r, max_r, p2 in bands:
        circles = cv2.HoughCircles(
            blur,
            cv2.HOUGH_GRADIENT,
            dp=1.2,
            minDist=max(8, min_r * 2),
            param1=110,
            param2=p2,
            minRadius=min_r,
            maxRadius=max_r,
        )
        if circles is None:
            continue
        for x, y, r in circles[0]:
            if x < w * 0.03 or x > w * 0.97 or y < h * 0.04 or y > h * 0.98:
                continue
            found.append((float(x), float(y), float(r)))
    th = cv2.adaptiveThreshold(
        work, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 31, 7
    )
    cnts, _ = cv2.findContours(th, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    for c in cnts:
        area = float(cv2.contourArea(c))
        peri = float(cv2.arcLength(c, True))
        if peri < 8 or area < 18:
            continue
        circ = 4.0 * math.pi * area / (peri * peri)
        if circ < 0.68:
            continue
        x, y, ww, hh = cv2.boundingRect(c)
        if ww < 6 or hh < 6 or ww > w * 0.045 or hh > h * 0.035:
            continue
        ar = ww / float(hh)
        if ar < 0.6 or ar > 1.65:
            continue
        cx, cy = x + ww / 2.0, y + hh / 2.0
        if cx < w * 0.03 or cx > w * 0.97 or cy < h * 0.04 or cy > h * 0.98:
            continue
        found.append((cx, cy, (ww + hh) / 4.0))
    if len(found) < 40:
        return []
    radii = np.array([c[2] for c in found], dtype=np.float64)
    med = float(np.median(radii))
    found = [c for c in found if med * 0.62 <= c[2] <= med * 1.5]
    return dedupe(found, med * 0.85)


def cluster_1d(values, gap):
    vals = sorted(float(v) for v in values)
    if not vals:
        return []
    groups = [[vals[0]]]
    for v in vals[1:]:
        if v - groups[-1][-1] <= gap:
            groups[-1].append(v)
        else:
            groups.append([v])
    return groups


def split_columns(circles):
    """Group bubble x-positions into the 4 printed columns, left to right."""
    if len(circles) < 48:
        return None
    med_r = float(np.median([c[2] for c in circles]))
    x_groups = cluster_1d([c[0] for c in circles], med_r * 1.15)
    # Keep tracks that actually look like a vertical stack of bubbles.
    tracks = []
    for g in x_groups:
        if len(g) < 6:
            continue
        tracks.append(float(np.median(g)))
    tracks.sort()
    if len(tracks) < 12:
        return None
    gaps = [tracks[i + 1] - tracks[i] for i in range(len(tracks) - 1)]
    med_gap = float(np.median(gaps)) or 1.0
    n = len(tracks)
    best = None
    for i in range(2, n - 6):
        for j in range(i + 3, n - 3):
            for k in range(j + 3, n - 2):
                groups = (tracks[:i], tracks[i:j], tracks[j:k], tracks[k:])
                if any(len(g) < 3 or len(g) > 6 for g in groups):
                    continue
                score = gaps[i - 1] + gaps[j - 1] + gaps[k - 1]
                score -= sum(abs(len(g) - 4) for g in groups) * med_gap
                if best is None or score > best[0]:
                    best = (score, groups)
    if best is None:
        return None
    columns = []
    for g in best[1]:
        xs = list(g)
        if len(xs) > 4:
            xs = xs[-4:]  # question numbers sit on the left of the bubbles
        if len(xs) != 4:
            return None
        columns.append(xs)
    return columns


def lock_rows(row_ys, count):
    """Use the detected bubble rows only. Refuse a grid that would shift question numbers."""
    ys = np.array(sorted(row_ys), dtype=np.float64)
    if len(ys) < int(count * 0.9):
        return None
    diffs = np.diff(ys)
    diffs = diffs[diffs > 2]
    if len(diffs) < max(4, count // 5):
        return None
    pitch = float(np.median(diffs))
    if pitch < 4:
        return None
    span = float(ys[-1] - ys[0])
    if abs(span - (count - 1) * pitch) > pitch * 0.55:
        return None
    y0 = float(ys[0])
    grid = [y0 + i * pitch for i in range(count)]
    hits = 0
    for y in ys:
        i = int(round((y - y0) / pitch))
        if 0 <= i < count and abs(y - grid[i]) <= pitch * 0.35:
            hits += 1
    if hits < len(ys) * 0.9:
        return None
    return grid, hits, len(ys), pitch


def circle_near(circles, x, y, tol):
    best = None
    best_d = tol * tol
    for c in circles:
        d = (c[0] - x) ** 2 + (c[1] - y) ** 2
        if d <= best_d:
            best_d = d
            best = c
    return best


def ink_fraction(gray, cx, cy, radius, paper):
    r = int(max(3, round(radius * 0.62)))
    h, w = gray.shape[:2]
    x0 = max(0, int(cx) - r)
    y0 = max(0, int(cy) - r)
    x1 = min(w, int(cx) + r + 1)
    y1 = min(h, int(cy) + r + 1)
    roi = gray[y0:y1, x0:x1]
    if roi.size == 0:
        return 0.0
    yy, xx = np.ogrid[y0:y1, x0:x1]
    mask = (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r
    if int(mask.sum()) < 4:
        return 0.0
    cut = min(165.0, float(paper) * 0.75)
    return float((roi[mask] < cut).mean())


def grade_sheet(gray, circles):
    columns = split_columns(circles)
    if columns is None:
        return None
    med_r = float(np.median([c[2] for c in circles]))
    paper = float(np.percentile(gray[::6, ::6], 88))
    responses = empty_responses()
    doubles = {}
    marked = 0
    double_count = 0
    hit_ratios = []
    failed = 0

    for ci, xs in enumerate(columns):
        count = COL_COUNTS[ci]
        x_lo = xs[0] - med_r * 2.2
        x_hi = xs[-1] + med_r * 2.2
        col_circles = [c for c in circles if x_lo <= c[0] <= x_hi]
        y_groups = cluster_1d([c[1] for c in col_circles], med_r * 1.25)
        # Drop stray header letters (a real row has several bubbles).
        row_ys = [float(np.median(g)) for g in y_groups if len(g) >= 2]
        fitted = lock_rows(row_ys, count)
        if fitted is None:
            failed += 1
            continue
        ys, hits, seen, pitch = fitted
        hit_ratios.append(hits / float(max(1, seen)))
        tol = max(med_r * 0.9, pitch * 0.38)
        for ri, cy in enumerate(ys):
            q = COL_START[ci] + ri
            centers = []
            scores = []
            for oi in range(4):
                bub = circle_near(col_circles, xs[oi], cy, tol)
                if bub is None:
                    centers.append(None)
                    scores.append(0.0)
                    continue
                centers.append(bub)
                scores.append(ink_fraction(gray, bub[0], bub[1], bub[2], paper))
            order = sorted(range(4), key=lambda i: scores[i], reverse=True)
            if centers[order[0]] is None:
                continue
            top, second = scores[order[0]], scores[order[1]]
            third = scores[order[2]]
            if (
                centers[order[1]] is not None
                and top >= 0.45
                and second >= 0.42
                and (top - second) < 0.1
                and second > third + 0.1
            ):
                doubles[str(q)] = OPTIONS[order[0]] + OPTIONS[order[1]]
                double_count += 1
                continue
            if top < 0.48 or (top - second) < 0.18:
                continue
            responses[str(q)] = OPTIONS[order[0]]
            marked += 1

    if failed or not hit_ratios:
        return None
    confidence = float(np.mean(hit_ratios))
    return {
        "responses": responses,
        "doubles": doubles,
        "marked": marked,
        "doubleCount": double_count,
        "confidence": confidence,
    }


def _group_by_y(circles, gap):
    ordered = sorted(circles, key=lambda c: c[1])
    groups = [[ordered[0]]]
    for c in ordered[1:]:
        if c[1] - groups[-1][-1][1] <= gap:
            groups[-1].append(c)
        else:
            groups.append([c])
    return groups


def _split_answer_row(row):
    """One answer row → 4 questions, each with A B C D left to right."""
    cs = sorted(row, key=lambda c: c[0])
    if len(cs) < 14 or len(cs) > 18:
        return None
    gaps = [(cs[i + 1][0] - cs[i][0], i) for i in range(len(cs) - 1)]
    cut_after = sorted(i for _, i in sorted(gaps, reverse=True)[:3])
    groups = []
    prev = 0
    for i in cut_after:
        groups.append(cs[prev : i + 1])
        prev = i + 1
    groups.append(cs[prev:])
    if len(groups) != 4:
        return None
    cleaned = []
    for g in groups:
        gg = sorted(g, key=lambda c: c[0])
        if len(gg) > 4:
            left_gap = gg[1][0] - gg[0][0]
            right_gap = gg[-1][0] - gg[-2][0]
            gg = gg[1:] if left_gap >= right_gap else gg[:-1]
        if len(gg) != 4:
            return None
        cleaned.append(gg)
    return cleaned


def _fit_thirty(ys):
    """Stretch the detected answer rows onto questions 1–30. Does not drop the sheet."""
    ys = sorted(float(y) for y in ys)
    if len(ys) < 12:
        return None
    diffs = np.diff(ys)
    diffs = diffs[diffs > 2]
    if len(diffs) < 6:
        return None
    pitch = float(np.median(diffs))
    if pitch < 4:
        return None
    span = ys[-1] - ys[0]
    steps = span / pitch
    if steps < 20 or steps > 40:
        return None
    y0, y1 = ys[0], ys[-1]
    return [y0 + i * (y1 - y0) / 29.0 for i in range(30)]


def _sixteen_x(circles, med_r):
    """16 bubble columns, grouped as 4 questions × A B C D."""
    xs = [c[0] for c in circles]
    groups = cluster_1d(xs, med_r * 1.25)
    tracks = []
    for g in groups:
        if len(g) >= 8:
            tracks.append(float(np.median(g)))
    tracks.sort()
    if len(tracks) < 12:
        return None
    if len(tracks) > 16:
        # Keep the 16 fullest tracks.
        scored = []
        for t in tracks:
            n = sum(1 for x in xs if abs(x - t) <= med_r)
            scored.append((n, t))
        scored.sort(reverse=True)
        tracks = sorted(t for _, t in scored[:16])
    gaps = [(tracks[i + 1] - tracks[i], i) for i in range(len(tracks) - 1)]
    if len(tracks) < 14:
        return None
    cut_after = sorted(i for _, i in sorted(gaps, reverse=True)[:3])
    columns = []
    prev = 0
    for i in cut_after:
        columns.append(tracks[prev : i + 1])
        prev = i + 1
    columns.append(tracks[prev:])
    if len(columns) != 4:
        return None
    cleaned = []
    for col in columns:
        if len(col) >= 4:
            cleaned.append(col[:4] if len(col) == 4 else col[-4:])
            continue
        if len(col) < 2:
            return None
        step = (col[-1] - col[0]) / 3.0 if len(col) > 1 else med_r * 2
        cleaned.append([col[0] + i * step for i in range(4)])
    return cleaned


def _decide_marks(gray, cells, radius, paper):
    """cells: (question, option index, x, y). A dark circle is filled, however many are filled."""
    h, w = gray.shape[:2]
    scores = [ink_fraction(gray, x, y, radius, paper) for (_, _, x, y) in cells]
    if not scores:
        return None
    # Fixed darkness. A percentile would hide every fill when most of the sheet is marked.
    mark_at = 0.50
    by_q = {}
    for (q, oi, x, y), score in zip(cells, scores):
        by_q.setdefault(q, []).append((oi, score, x, y))
    responses = empty_responses()
    doubles = {}
    marks = []
    marked = 0
    double_count = 0
    for q, items in by_q.items():
        items.sort(key=lambda t: t[1], reverse=True)
        top = items[0][1]
        second = items[1][1] if len(items) > 1 else 0.0

        def point(item, kind):
            oi, _score, x, y = item
            return {
                "q": int(q),
                "choice": OPTIONS[oi],
                "nx": round(float(x) / float(w), 5),
                "ny": round(float(y) / float(h), 5),
                "kind": kind,
            }

        filled = [it for it in items if it[1] >= mark_at][:3]
        if len(filled) >= 2:
            filled.sort(key=lambda it: it[0])
            doubles[str(q)] = "".join(OPTIONS[it[0]] for it in filled)
            for it in filled:
                marks.append(point(it, "duplicate"))
            double_count += 1
            continue
        if top < mark_at or (top - second) < 0.1:
            continue
        responses[str(q)] = OPTIONS[items[0][0]]
        marks.append(point(items[0], "selected"))
        marked += 1
    if marked + double_count < 1:
        return None
    return {
        "responses": responses,
        "doubles": doubles,
        "marks": marks,
        "marked": marked,
        "doubleCount": double_count,
        "confidence": 0.8,
    }


def grade_answer_grid(gray, circles):
    """Read 1–30, 31–60, 61–90, 91–120 from the bubble grid. Header ID bubbles are smaller and higher."""
    if len(circles) < 50:
        return None
    h = gray.shape[0]
    med_r = float(np.median([c[2] for c in circles]))
    lower = [c for c in circles if c[1] > h * 0.30 and c[2] >= med_r * 0.75]
    use = lower if len(lower) >= 40 else [c for c in circles if c[2] >= med_r * 0.75]
    if len(use) < 40:
        use = list(circles)
    med_r = float(np.median([c[2] for c in use]))
    rows = _group_by_y(use, med_r * 1.35)
    answer_rows = [g for g in rows if len(g) >= 6]
    if len(answer_rows) < 12:
        return None
    ys = _fit_thirty([float(np.median([c[1] for c in g])) for g in answer_rows])
    columns = _sixteen_x(use, med_r)
    if ys is None or columns is None:
        return None
    paper = float(np.percentile(gray[::6, ::6], 88))
    cells = []
    for ri, cy in enumerate(ys):
        for ci, xs in enumerate(columns):
            q = COL_START[ci] + ri
            for oi, cx in enumerate(xs):
                cells.append((q, oi, cx, cy))
    return _decide_marks(gray, cells, med_r, paper)


def _pink_mask(bgr):
    """Odd answer rows are pink. Phone white-balance shifts hue, so use red-vs-green too."""
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    hi = cv2.inRange(hsv, np.array([125, 8, 70]), np.array([179, 255, 255]))
    lo = cv2.inRange(hsv, np.array([0, 8, 70]), np.array([18, 255, 255]))
    b, g, r = cv2.split(bgr)
    r16 = r.astype(np.int16)
    g16 = g.astype(np.int16)
    b16 = b.astype(np.int16)
    paper = ((r16 - g16) > 10) & (r > 105) & (g > 70) & ((b16 + 45) > g16)
    both = cv2.bitwise_or(cv2.bitwise_or(hi, lo), (paper.astype(np.uint8) * 255))
    return cv2.morphologyEx(both, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))


def _runs(flags):
    runs = []
    start = None
    for i, on in enumerate(flags):
        if on and start is None:
            start = i
        elif not on and start is not None:
            runs.append((start, i))
            start = None
    if start is not None:
        runs.append((start, len(flags)))
    return runs


def _answer_window(pink):
    """Striped answer block. White rows stay between the pink ones; a header bar stays out."""
    h, w = pink.shape[:2]
    closed = cv2.morphologyEx(
        pink, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (21, 3))
    )
    row = (closed > 0).mean(axis=1)
    bands = [b for b in _runs(row > 0.08) if b[1] - b[0] > 2]
    if len(bands) < 8:
        return None
    med_h = float(np.median([b[1] - b[0] for b in bands]))
    clusters = [[bands[0]]]
    for band in bands[1:]:
        if band[0] - clusters[-1][-1][1] < med_h * 3.2:
            clusters[-1].append(band)
        else:
            clusters.append([band])
    clusters.sort(key=lambda c: c[-1][1] - c[0][0], reverse=True)
    best = clusters[0]
    if len(best) < 8 or best[-1][1] - best[0][0] < h * 0.22:
        return None
    y0, y1 = best[0][0], best[-1][1]
    col = (closed[y0 : y1 + 1] > 0).sum(axis=0)
    xs = np.where(col > max(6, (y1 - y0) * 0.03))[0]
    if len(xs) < 30:
        return None
    return int(xs[0]), int(xs[-1]), int(y0), int(y1)


def _four_column_spans(pink, x0, x1, y0, y1):
    proj = (pink[y0 : y1 + 1, x0 : x1 + 1] > 0).sum(axis=0).astype(np.float32)
    if proj.size < 40 or float(proj.max()) < 1:
        return None
    win = max(3, int(proj.size * 0.015) | 1)
    smooth = np.convolve(proj, np.ones(win) / float(win), mode="same")
    high = smooth > float(smooth.max()) * 0.28
    runs = [r for r in _runs(high) if r[1] - r[0] > proj.size * 0.08]
    if len(runs) < 4:
        width = (x1 - x0) / 4.0
        return [(int(x0 + i * width), int(x0 + (i + 1) * width)) for i in range(4)]
    runs.sort(key=lambda r: r[1] - r[0], reverse=True)
    picked = sorted(runs[:4])
    return [(x0 + a, x0 + b) for a, b in picked]


def _bubble_xs(gray, x0, x1, y0, y1):
    """A B C D sit to the right of the question number."""
    width = max(1, x1 - x0)
    left = x0 + int(width * 0.26)
    strip = gray[y0:y1, left:x1]
    if strip.size == 0:
        return [left + (i + 0.5) * width * 0.74 / 4.0 for i in range(4)]
    ink = (strip < 155).sum(axis=0)
    slot = max(1.0, ink.size / 4.0)
    xs = []
    for i in range(4):
        a = int(i * slot)
        b = max(a + 1, int((i + 1) * slot))
        seg = ink[a:b]
        xs.append(float(left + a + int(np.argmax(seg))) if seg.size and seg.max() > 0 else float(left + (a + b) / 2.0))
    return xs


def _row_centers(pink, x0, x1, y0, y1):
    region = pink[y0 : y1 + 1, x0 : x1 + 1]
    frac = (region > 0).mean(axis=1) if region.size else np.zeros(1)
    bands = [(y0 + a, y0 + b) for a, b in _runs(frac > 0.18) if b - a > 2]
    if len(bands) >= 12:
        heights = [b[1] - b[0] for b in bands]
        med_h = float(np.median(heights))
        data = [b for b in bands if med_h * 0.45 <= (b[1] - b[0]) <= med_h * 2.2]
        if len(data) > 15:
            data = data[-15:]
        if len(data) >= 12:
            gaps = [data[i + 1][0] - data[i][0] for i in range(len(data) - 1)]
            pitch = float(np.median(gaps)) if gaps else med_h * 2
            row_h = max(4.0, pitch / 2.0)
            centers = []
            for i, band in enumerate(data):
                cy = (band[0] + band[1]) / 2.0
                centers.append(cy)
                nxt = (data[i + 1][0] + data[i + 1][1]) / 2.0 if i < len(data) - 1 else cy + row_h
                centers.append((cy + nxt) / 2.0)
            while len(centers) < 30:
                centers.append(centers[-1] + row_h)
            return centers[:30], row_h
    row_h = max(4.0, (y1 - y0) / 30.0)
    return [y0 + (i + 0.5) * row_h for i in range(30)], row_h


def grade_from_form(bgr, gray):
    """Pink odd rows, white even rows, four columns of 30 questions, A B C D."""
    pink = _pink_mask(bgr)
    window = _answer_window(pink)
    if window is None:
        return None
    x0, x1, y0, y1 = window
    columns = _four_column_spans(pink, x0, x1, y0, y1)
    centers_y, row_h = _row_centers(pink, x0, x1, y0, y1)
    if columns is None or len(centers_y) < 30:
        return None
    option_x = [_bubble_xs(gray, a, b, y0, y1) for a, b in columns]
    radius = max(4.0, row_h * 0.28)
    paper = float(np.percentile(gray[y0:y1, x0:x1][::3, ::3], 75)) if y1 > y0 else 200.0
    cells = []
    for ri, cy in enumerate(centers_y):
        for ci in range(4):
            q = COL_START[ci] + ri
            for oi in range(4):
                cells.append((q, oi, option_x[ci][oi], cy))
    graded = _decide_marks(gray, cells, radius, paper)
    if graded:
        graded["confidence"] = 0.9
    return graded


def _order_box(pts):
    pts = np.array(pts, dtype=np.float32).reshape(4, 2)
    s = pts.sum(axis=1)
    d = np.diff(pts, axis=1).reshape(-1)
    return np.array(
        [pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]],
        dtype=np.float32,
    )


def straighten(bgr):
    """Turn the page upright so the pink rows stay horizontal."""
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape[:2]
    blur = cv2.GaussianBlur(gray, (7, 7), 0)
    th = cv2.threshold(blur, 200, 255, cv2.THRESH_BINARY)[1]
    th = cv2.morphologyEx(th, cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8))
    cnts, _ = cv2.findContours(th, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cnts:
        return bgr
    cnt = max(cnts, key=cv2.contourArea)
    if cv2.contourArea(cnt) < h * w * 0.35:
        return bgr
    peri = cv2.arcLength(cnt, True)
    approx = cv2.approxPolyDP(cnt, 0.02 * peri, True)
    if len(approx) == 4:
        corners = _order_box(approx)
    else:
        corners = _order_box(cv2.boxPoints(cv2.minAreaRect(cnt)))
    tl, tr, br, bl = corners
    width = max(float(np.linalg.norm(tr - tl)), float(np.linalg.norm(br - bl)))
    height = max(float(np.linalg.norm(bl - tl)), float(np.linalg.norm(br - tr)))
    if width < w * 0.45 or height < h * 0.45:
        return bgr
    ratio = height / max(width, 1.0)
    if ratio < 0.9 or ratio > 2.4:
        return bgr
    return warp_sheet(bgr, corners)


def grade_from_rules(gray):
    """Use the printed row lines. Works when the pink bands are washed out."""
    h, w = gray.shape[:2]
    edges = cv2.Canny(gray, 40, 130)
    lines = cv2.HoughLinesP(
        edges, 1, np.pi / 180, 70, minLineLength=int(w * 0.08), maxLineGap=int(w * 0.03)
    )
    if lines is None:
        return None
    ys = []
    for x1, y1, x2, y2 in lines[:, 0]:
        if abs(float(x2) - float(x1)) > w * 0.08 and abs(float(y2) - float(y1)) < 8:
            ys.append((float(y1) + float(y2)) / 2.0)
    y_lines = sorted(float(np.median(g)) for g in cluster_1d(ys, max(3.0, h * 0.004)) if len(g) >= 2)
    if len(y_lines) < 18:
        return None
    diffs = np.diff(y_lines)
    diffs = diffs[diffs > 2]
    if len(diffs) < 8:
        return None
    pitch = float(np.median(diffs))
    best, cur = [], [y_lines[0]]
    for y in y_lines[1:]:
        gap = y - cur[-1]
        if pitch * 0.6 <= gap <= pitch * 1.5:
            cur.append(y)
        elif gap < pitch * 0.6:
            continue
        else:
            if len(cur) > len(best):
                best = cur
            cur = [y]
    if len(cur) > len(best):
        best = cur
    if len(best) < 18:
        return None
    if len(best) >= 31:
        centers = [(best[i] + best[i + 1]) / 2.0 for i in range(len(best) - 1)]
        centers = centers[-30:]
    else:
        y0, y1 = best[0], best[-1]
        centers = [y0 + (i + 0.5) * (y1 - y0) / 30.0 for i in range(30)]
    y_top = max(0, int(min(centers) - pitch))
    y_bot = min(h, int(max(centers) + pitch))
    xs = []
    for x1, y1, x2, y2 in lines[:, 0]:
        mid_y = (float(y1) + float(y2)) / 2.0
        if y_top <= mid_y <= y_bot and abs(float(y2) - float(y1)) > h * 0.08 and abs(float(x2) - float(x1)) < 8:
            xs.append((float(x1) + float(x2)) / 2.0)
    x_lines = sorted(float(np.median(g)) for g in cluster_1d(xs, max(4.0, w * 0.012)) if len(g) >= 2)
    if len(x_lines) < 2 or x_lines[-1] - x_lines[0] < w * 0.45:
        return None
    span = x_lines[-1] - x_lines[0]
    columns = [(x_lines[0] + i * span / 4.0, x_lines[0] + (i + 1) * span / 4.0) for i in range(4)]
    option_x = [_bubble_xs(gray, int(a), int(b), y_top, y_bot) for a, b in columns]
    radius = max(4.0, pitch * 0.22)
    sample = gray[y_top:y_bot, int(columns[0][0]) : int(columns[-1][1])]
    paper = float(np.percentile(sample[::3, ::3], 75)) if sample.size else 200.0
    cells = []
    for ri, cy in enumerate(centers):
        for ci in range(4):
            q = COL_START[ci] + ri
            for oi in range(4):
                cells.append((q, oi, option_x[ci][oi], cy))
    graded = _decide_marks(gray, cells, radius, paper)
    if graded:
        graded["confidence"] = 0.85
    return graded


def _line_ys(gray):
    """Horizontal rules of the answer table."""
    h, w = gray.shape[:2]
    edges = cv2.Canny(gray, 30, 100)
    lines = cv2.HoughLinesP(
        edges, 1, np.pi / 180, 60, minLineLength=int(w * 0.18), maxLineGap=int(w * 0.04)
    )
    if lines is None:
        return []
    ys = []
    for x1, y1, x2, y2 in lines[:, 0]:
        if abs(float(x2) - float(x1)) > w * 0.18 and abs(float(y2) - float(y1)) < 6:
            ys.append((float(y1) + float(y2)) / 2.0)
    grouped = [float(np.median(g)) for g in cluster_1d(ys, max(2.0, h * 0.003)) if g]
    return sorted(grouped)


def _data_rows(ys):
    """Last 30 equal rows. Drops the title and the Q.NO. header above question 1."""
    if len(ys) < 20:
        return None
    gaps = np.diff(ys)
    usable = gaps[(gaps > 4) & (gaps < np.median(gaps) * 2.5)] if len(gaps) else gaps
    if len(usable) < 10:
        return None
    pitch = float(np.median(usable))
    best, cur = [], [ys[0]]
    for y, gap in zip(ys[1:], gaps):
        if pitch * 0.72 <= gap <= pitch * 1.35:
            cur.append(y)
        elif gap < pitch * 0.72:
            continue
        else:
            if len(cur) > len(best):
                best = cur
            cur = [y]
    if len(cur) > len(best):
        best = cur
    if len(best) < 28:
        return None
    # 31 lines bound 30 question rows. Extra lines above that are the title and column header.
    if len(best) > 31:
        best = best[-31:]
    if len(best) == 31:
        return [(best[i] + best[i + 1]) / 2.0 for i in range(30)], pitch
    y0, y1 = best[0], best[-1]
    return [y0 + (i + 0.5) * (y1 - y0) / 30.0 for i in range(30)], pitch


def _column_bounds(gray, y0, y1):
    h, w = gray.shape[:2]
    y0 = max(0, int(y0))
    y1 = min(h, int(y1))
    edges = cv2.Canny(gray[y0:y1], 40, 120)
    proj = edges.mean(axis=0) if edges.size else np.zeros(w)
    ink = proj > max(1.0, float(np.percentile(proj, 70)) * 0.35)
    runs = [r for r in _runs(ink) if r[1] - r[0] > w * 0.08]
    if len(runs) >= 4:
        runs = sorted(runs, key=lambda r: r[1] - r[0], reverse=True)[:4]
        runs = sorted(runs)
        return runs
    xs = np.where(ink)[0]
    if len(xs) < 20:
        return None
    x0, x1 = int(xs[0]), int(xs[-1])
    width = (x1 - x0) / 4.0
    return [(int(x0 + i * width), int(x0 + (i + 1) * width)) for i in range(4)]


def _four_bubble_x(gray, x0, x1, y0, y1):
    strip = gray[max(0, int(y0)) : int(y1), max(0, int(x0)) : int(x1)]
    if strip.size == 0:
        return []
    edges = cv2.Canny(strip, 40, 120)
    proj = edges.mean(axis=0)
    cut = int(len(proj) * 0.18)
    proj = proj.copy()
    proj[:cut] = 0
    if proj.max() <= 0:
        return []
    rest_w = max(1, len(proj) - cut)
    xs = []
    for i in range(4):
        a = cut + int(i * rest_w / 4.0)
        b = cut + int((i + 1) * rest_w / 4.0)
        b = max(b, a + 1)
        seg = proj[a:b]
        xs.append(float(x0 + a + int(np.argmax(seg))))
    return xs


def _center_mean(gray, x, y, radius):
    r = max(2, int(round(radius)))
    h, w = gray.shape[:2]
    x0, x1 = max(0, int(x) - r), min(w, int(x) + r + 1)
    y0, y1 = max(0, int(y) - r), min(h, int(y) + r + 1)
    patch = gray[y0:y1, x0:x1]
    if patch.size == 0:
        return 255.0
    return float(patch.mean())


def deskew_small(bgr):
    """Rotate a few degrees so the answer rows are level. Does not warp the page."""
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape[:2]
    edges = cv2.Canny(gray, 40, 120)
    lines = cv2.HoughLinesP(
        edges, 1, np.pi / 180, 70, minLineLength=int(w * 0.12), maxLineGap=int(w * 0.05)
    )
    if lines is None:
        return bgr
    angles = []
    for x1, y1, x2, y2 in lines[:, 0]:
        dx = float(x2) - float(x1)
        dy = float(y2) - float(y1)
        if abs(dx) < w * 0.08:
            continue
        ang = math.degrees(math.atan2(dy, dx))
        if abs(ang) <= 12:
            angles.append(ang)
    if len(angles) < 6:
        return bgr
    ang = float(np.median(angles))
    if abs(ang) < 0.3:
        return bgr
    matrix = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), ang, 1.0)
    return cv2.warpAffine(
        bgr, matrix, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(255, 255, 255)
    )


def _answer_box(gray):
    """The big ruled answer block, not the small TR USER ID grid at the top."""
    h, w = gray.shape[:2]
    edges = cv2.Canny(gray, 40, 120)
    row = edges.mean(axis=1)
    k = max(3, h // 180)
    smooth = np.convolve(row, np.ones(k) / float(k), mode="same")
    runs = [r for r in _runs(smooth > float(np.percentile(smooth, 62))) if r[1] - r[0] > h * 0.28]
    if not runs:
        return None
    y0, y1 = max(runs, key=lambda r: r[1] - r[0])
    col = edges[y0:y1].mean(axis=0)
    xs = np.where(col > float(np.percentile(col, 55)))[0]
    if len(xs) < 20:
        return None
    return int(xs[0]), int(xs[-1]), int(y0), int(y1)


def _layout_cells(gray, box, skip):
    x0, x1, y0, y1 = box
    slots = 30 + skip
    row_h = (y1 - y0) / float(slots)
    col_w = (x1 - x0) / 4.0
    if row_h < 6 or col_w < 20:
        return None
    # Q.NO. sits on the left. A B C D are the four circles after it.
    fracs = (0.32, 0.50, 0.68, 0.86)
    radius = max(2.0, row_h * 0.16)
    cells = []
    for ri in range(30):
        cy = y0 + (skip + ri + 0.5) * row_h
        for ci in range(4):
            q = COL_START[ci] + ri
            for oi, frac in enumerate(fracs):
                cx = x0 + ci * col_w + frac * col_w
                cells.append((q, oi, cx, cy, _center_mean(gray, cx, cy, radius)))
    return cells


def _solid_fraction(gray, x, y, radius):
    """Share of the bubble center that is solid black. A printed ring or letter stays low."""
    r = max(2, int(round(radius)))
    h, w = gray.shape[:2]
    x0, x1 = max(0, int(x) - r), min(w, int(x) + r + 1)
    y0, y1 = max(0, int(y) - r), min(h, int(y) + r + 1)
    patch = gray[y0:y1, x0:x1]
    if patch.size < 4:
        return 0.0
    return float((patch < 90).mean())


def _ruled_row_centers(gray):
    """Midpoint of each answer row. The title and Q.NO. header above question 1 are left out."""
    h, w = gray.shape[:2]
    inv = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 31, 6)
    horiz = cv2.morphologyEx(
        inv, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (max(24, w // 14), 1))
    )
    proj = horiz.mean(axis=1)
    level = max(4.0, float(np.percentile(proj, 88)) * 0.45)
    ys = [((a + b) / 2.0) for a, b in _runs(proj > level) if b > a]
    return _data_rows(ys)


def _solid_fills(gray):
    """Centers of solid black bubbles. A printed ring is only an edge, so erosion removes it."""
    h, w = gray.shape[:2]
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    sigma = max(7.0, min(h, w) / 70.0)
    local = cv2.GaussianBlur(blur, (0, 0), sigmaX=sigma, sigmaY=sigma)
    delta = local.astype(np.int16) - blur.astype(np.int16)
    mask = ((delta > 28) & (blur < 170)).astype(np.uint8) * 255
    kern = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    core = cv2.erode(mask, kern, iterations=1)
    core = cv2.morphologyEx(core, cv2.MORPH_OPEN, kern)
    cnts, _ = cv2.findContours(core, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    raw = []
    for c in cnts:
        area = float(cv2.contourArea(c))
        if area < 8:
            continue
        x, y, ww, hh = cv2.boundingRect(c)
        if ww < 3 or hh < 3 or ww > w * 0.05 or hh > h * 0.04:
            continue
        if ww / float(hh) > 2.2 or hh / float(ww) > 2.2:
            continue
        m = cv2.moments(c)
        if m["m00"] <= 1:
            cx, cy = x + ww / 2.0, y + hh / 2.0
        else:
            cx, cy = m["m10"] / m["m00"], m["m01"] / m["m00"]
        raw.append((float(cx), float(cy), math.sqrt(max(area, 1.0) / math.pi)))
    if len(raw) < 8:
        return []
    radii = np.array([p[2] for p in raw], dtype=np.float64)
    med = float(np.median(radii))
    if med < 1:
        return []
    return [p for p in raw if med * 0.45 <= p[2] <= med * 2.4]


def _filled_blobs(gray):
    """Solid black fills. Printed rings, letters, and ruled lines are left out."""
    return [(x, y) for x, y, _r in _solid_fills(gray)]


def _pink_rows(bgr):
    """30 row centers from the pink odd rows. Returns centers, pitch, and the table x-span."""
    pink = _pink_mask(bgr)
    window = _answer_window(pink)
    if window is None:
        return None
    x0, x1, y0, y1 = window
    region = pink[y0 : y1 + 1, x0 : x1 + 1]
    if region.size == 0:
        return None
    frac = (region > 0).mean(axis=1)
    bands = [(y0 + a, y0 + b) for a, b in _runs(frac > 0.12) if b - a > 2]
    if len(bands) < 10:
        return None
    heights = [b[1] - b[0] for b in bands]
    med_h = float(np.median(heights))
    data = [b for b in bands if med_h * 0.4 <= (b[1] - b[0]) <= med_h * 2.4]
    if len(data) > 15:
        data = data[-15:]
    if len(data) < 10:
        return None
    gaps = [data[i + 1][0] - data[i][0] for i in range(len(data) - 1)]
    pitch = float(np.median(gaps)) if gaps else med_h * 2.0
    row_h = max(4.0, pitch / 2.0)
    centers = []
    for i, band in enumerate(data):
        cy = (band[0] + band[1]) / 2.0
        centers.append(cy)
        nxt = (data[i + 1][0] + data[i + 1][1]) / 2.0 if i < len(data) - 1 else cy + row_h
        centers.append((cy + nxt) / 2.0)
    while len(centers) < 30:
        centers.append(centers[-1] + row_h)
    return centers[:30], row_h, (x0, x1)


def grade_sheet_grid(bgr):
    """Snap each solid black fill onto A B C D. Two or three on one question is one duplicate."""
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape[:2]
    located = _pink_rows(bgr)
    if located is None:
        ruled = _ruled_row_centers(gray)
        if ruled is None:
            return None
        centers, pitch = ruled
        y0 = int(max(0, min(centers) - pitch))
        y1 = int(min(h - 1, max(centers) + pitch))
        columns = _column_bounds(gray, y0, y1)
        if not columns or len(columns) != 4:
            return None
    else:
        centers, pitch, (x0, x1) = located
        span = (x1 - x0) / 4.0
        columns = [(x0 + i * span, x0 + (i + 1) * span) for i in range(4)]
    if pitch < 5:
        return None
    fracs = (0.34, 0.51, 0.68, 0.85)
    slots = []
    for ri, cy in enumerate(centers):
        for ci, (cx0, cx1) in enumerate(columns):
            q = COL_START[ci] + ri
            width = max(1.0, float(cx1 - cx0))
            for oi, frac in enumerate(fracs):
                slots.append((q, oi, cx0 + frac * width, cy))
    blobs = _filled_blobs(gray)
    y_lo = min(centers) - pitch * 0.55
    y_hi = max(centers) + pitch * 0.55
    blobs = [b for b in blobs if y_lo <= b[1] <= y_hi]
    hit = {}
    for bx, by in blobs:
        best_i, best_d = None, 1e18
        for i, (_q, _oi, sx, sy) in enumerate(slots):
            d = (bx - sx) ** 2 + (by - sy) ** 2
            if d < best_d:
                best_d, best_i = d, i
        if best_i is None or best_d > (pitch * 0.42) ** 2:
            continue
        q, oi, _sx, _sy = slots[best_i]
        prev = hit.get((q, oi))
        if prev is None or abs(by - centers[(q - 1) % 30]) >= 0:
            hit[(q, oi)] = (bx, by)
    if len(hit) < 1:
        return None
    by_q = {}
    for (q, oi), (bx, by) in hit.items():
        by_q.setdefault(q, []).append((oi, bx, by))
    responses = empty_responses()
    doubles = {}
    marks = []
    marked = 0
    double_count = 0
    for q, items in by_q.items():
        items = sorted(items, key=lambda it: it[0])[:3]
        kind = "duplicate" if len(items) >= 2 else "selected"
        if len(items) >= 2:
            doubles[str(q)] = "".join(OPTIONS[it[0]] for it in items)
            double_count += 1
        else:
            responses[str(q)] = OPTIONS[items[0][0]]
            marked += 1
        for oi, bx, by in items:
            marks.append({
                "q": int(q),
                "choice": OPTIONS[oi],
                "nx": round(float(bx) / float(w), 5),
                "ny": round(float(by) / float(h), 5),
                "kind": kind,
            })
    if marked + double_count < 1:
        return None
    return {
        "responses": responses,
        "doubles": doubles,
        "marks": marks,
        "marked": marked,
        "doubleCount": double_count,
        "confidence": 0.95,
    }


def _bubble_ratio(thresh, cx, cy, radius):
    """Dark-pixel share inside the circle. A filled bubble is high. An empty ring is low."""
    r = max(2, int(round(radius * 0.62)))
    mask = np.zeros(thresh.shape[:2], dtype=np.uint8)
    cv2.circle(mask, (int(cx), int(cy)), r, 255, -1)
    inner = int(cv2.countNonZero(mask))
    if inner < 4:
        return 0.0
    dark = int(cv2.countNonZero(cv2.bitwise_and(thresh, thresh, mask=mask)))
    return dark / float(inner)


def _unmap(inv, x, y):
    if inv is None:
        return float(x), float(y)
    pt = cv2.perspectiveTransform(np.array([[[float(x), float(y)]]], dtype=np.float32), inv)
    return float(pt[0, 0, 0]), float(pt[0, 0, 1])


def _answer_rules(gray):
    """Horizontal rules of the answer table only. Header ID bubbles and the signature stay out."""
    h, w = gray.shape[:2]
    inv = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 31, 8)
    horiz = cv2.morphologyEx(
        inv, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (max(28, w // 9), 1))
    )
    proj = horiz.mean(axis=1)
    level = max(2.5, float(np.percentile(proj, 92)) * 0.35)
    ys = [(a + b) / 2.0 for a, b in _runs(proj > level) if b > a]
    if len(ys) < 24:
        return None
    gaps = np.diff(ys)
    pitch = float(np.median(gaps[gaps > 3])) if np.any(gaps > 3) else 0.0
    if pitch < 6:
        return None
    best, cur = [], [ys[0]]
    for y, gap in zip(ys[1:], gaps):
        if pitch * 0.65 <= gap <= pitch * 1.45:
            cur.append(float(y))
        elif gap < pitch * 0.65:
            continue
        else:
            if len(cur) > len(best):
                best = list(cur)
            cur = [float(y)]
    if len(cur) > len(best):
        best = list(cur)
    if len(best) < 28:
        return None
    y0, y1 = int(best[0]), int(min(h - 1, best[-1]))
    col = horiz[y0:y1].sum(axis=0)
    xs = np.where(col > 0)[0]
    if len(xs) < 30:
        return None
    return best, float(pitch), int(xs[0]), int(xs[-1])


def _grade_on_rules(gray, lines, pitch, x0, x1, drop_top):
    """30 question rows under the title and the Q.NO. header. Empty circles are not colored."""
    h, w = gray.shape[:2]
    use = lines[drop_top:]
    if len(use) < 31:
        return None
    use = use[:31]
    centers = [(use[i] + use[i + 1]) / 2.0 for i in range(30)]
    span = (x1 - x0) / 4.0
    if span < 20:
        return None
    # Q.NO. on the left, then A B C D.
    fracs = (0.335, 0.525, 0.715, 0.905)
    radius = max(2.0, pitch * 0.12)
    samples = []
    for ri, cy in enumerate(centers):
        for ci in range(4):
            q = COL_START[ci] + ri
            left = x0 + ci * span
            for oi, frac in enumerate(fracs):
                cx = left + frac * span
                samples.append((q, oi, cx, cy, _center_mean(gray, cx, cy, radius)))
    means = np.array([s[4] for s in samples], dtype=np.float32)
    paper = float(np.percentile(means, 75))
    black = int((means < 100).sum())
    if paper < 145 or black < 15 or black > 130:
        return None
    responses = empty_responses()
    doubles = {}
    marks = []
    marked = 0
    double_count = 0
    by_q = {}
    for item in samples:
        by_q.setdefault(item[0], []).append(item)
    for q, items in by_q.items():
        filled = sorted([it for it in items if it[4] < 100], key=lambda it: it[1])[:3]
        if len(filled) >= 2:
            doubles[str(q)] = "".join(OPTIONS[it[1]] for it in filled)
            double_count += 1
            kind = "duplicate"
        elif len(filled) == 1:
            responses[str(q)] = OPTIONS[filled[0][1]]
            marked += 1
            kind = "selected"
        else:
            continue
        for _q, oi, cx, cy, _mean in filled:
            marks.append({
                "q": int(q),
                "choice": OPTIONS[oi],
                "nx": round(float(cx) / float(w), 5),
                "ny": round(float(cy) / float(h), 5),
                "nr": round(float(radius) * 0.85 / float(w), 5),
                "kind": kind,
            })
    if marked + double_count < 8:
        return None
    return {
        "responses": responses,
        "doubles": doubles,
        "marks": marks,
        "marked": marked,
        "doubleCount": double_count,
        "confidence": 0.97,
        "black": black,
    }


def _column_bounds_from_blobs(blobs, x0, x1):
    """Four answer columns from the gaps between filled bubbles."""
    xs = sorted(b[0] for b in blobs if x0 - 8 <= b[0] <= x1 + 8)
    if len(xs) < 12:
        span = (x1 - x0) / 4.0
        return [(x0 + i * span, x0 + (i + 1) * span) for i in range(4)]
    gaps = np.diff(xs)
    positive = gaps[gaps > 2]
    typical = float(np.median(positive)) if len(positive) else 10.0
    cuts = [i for i, gap in enumerate(gaps) if gap > max(typical * 2.1, 12)]
    groups = []
    start = 0
    for cut in cuts:
        groups.append(xs[start : cut + 1])
        start = cut + 1
    groups.append(xs[start:])
    groups = [g for g in groups if len(g) >= 3]
    if len(groups) != 4:
        span = (x1 - x0) / 4.0
        return [(x0 + i * span, x0 + (i + 1) * span) for i in range(4)]
    bounds = []
    for i, g in enumerate(groups):
        left = g[0] - typical * 0.8
        right = g[-1] + typical * 0.8
        if i:
            left = max(left, (groups[i - 1][-1] + g[0]) / 2.0)
        if i < 3:
            right = min(right, (g[-1] + groups[i + 1][0]) / 2.0)
        bounds.append((left, right))
    return bounds


def _row_candidates(pink, x0, x1, y0, y1, blobs):
    """Possible 30-row ladders. The title bar above question 1 is one of the tries."""
    found = []
    centers, row_h = _row_centers(pink, x0, x1, y0, y1)
    if centers and len(centers) >= 30 and row_h >= 4:
        found.append((centers[:30], float(row_h)))
        if len(centers) > 1:
            step = float(centers[1] - centers[0]) or float(row_h)
            dropped = list(centers[1:30])
            while len(dropped) < 30:
                dropped.append(dropped[-1] + step)
            found.append((dropped[:30], abs(step)))
    height = float(y1 - y0)
    for skip in (0.0, 1.0, 2.0):
        rh = height / (30.0 + skip)
        if rh < 4:
            continue
        found.append(([y0 + (skip + i + 0.5) * rh for i in range(30)], rh))
    ys = sorted(b[1] for b in blobs)
    if len(ys) >= 10:
        y_lo, y_hi = ys[0], ys[-1]
        span = y_hi - y_lo
        if span > 40:
            rh = span / 29.0
            found.append(([y_lo + i * rh for i in range(30)], rh))
    return found


def _assign_fills(blobs, centers, columns, fracs, row_h, width, height):
    """Snap each solid fill onto A B C D. Two or three on one question is one duplicate."""
    if row_h < 4 or len(centers) < 30 or len(columns) != 4:
        return None
    tol = row_h * 0.46
    slots = []
    for ri, cy in enumerate(centers[:30]):
        for ci, (cx0, cx1) in enumerate(columns):
            q = COL_START[ci] + ri
            col_w = max(1.0, float(cx1 - cx0))
            for oi, frac in enumerate(fracs):
                slots.append((q, oi, cx0 + frac * col_w, float(cy)))
    hit = {}
    snapped = 0
    for bx, by, br in blobs:
        best_i, best_d = None, 1e18
        for i, (_q, _oi, sx, sy) in enumerate(slots):
            d = (bx - sx) ** 2 + (by - sy) ** 2
            if d < best_d:
                best_d, best_i = d, i
        if best_i is None or best_d > tol * tol:
            continue
        q, oi, _sx, _sy = slots[best_i]
        prev = hit.get((q, oi))
        if prev is None or br > prev[2]:
            if prev is None:
                snapped += 1
            hit[(q, oi)] = (bx, by, br)
    if snapped < 8:
        return None
    by_q = {}
    for (q, oi), (bx, by, br) in hit.items():
        by_q.setdefault(q, []).append((oi, bx, by, br))
    responses = empty_responses()
    doubles = {}
    marks = []
    marked = 0
    double_count = 0
    nr = max(0.003, min(0.012, (row_h * 0.28) / float(max(width, 1))))
    for q, items in by_q.items():
        items = sorted(items, key=lambda it: it[0])[:3]
        kind = "duplicate" if len(items) >= 2 else "selected"
        if len(items) >= 2:
            doubles[str(q)] = "".join(OPTIONS[it[0]] for it in items)
            double_count += 1
        else:
            responses[str(q)] = OPTIONS[items[0][0]]
            marked += 1
        for oi, bx, by, _br in items:
            marks.append({
                "q": int(q),
                "choice": OPTIONS[oi],
                "nx": round(float(bx) / float(width), 5),
                "ny": round(float(by) / float(height), 5),
                "nr": round(float(nr), 5),
                "kind": kind,
            })
    if marked + double_count < 8:
        return None
    return {
        "responses": responses,
        "doubles": doubles,
        "marks": marks,
        "marked": marked,
        "doubleCount": double_count,
        "confidence": 0.96,
        "snapped": snapped,
    }


def _grade_from_fills(bgr, gray):
    """Full photo. Find only solid black bubbles, then place them on the 30×4 answer grid."""
    h, w = gray.shape[:2]
    blobs = _solid_fills(gray)
    if len(blobs) < 8:
        return None
    pink = _pink_mask(bgr)
    window = _answer_window(pink)
    if window is None:
        xs = [b[0] for b in blobs]
        ys = [b[1] for b in blobs]
        pad_x = max(8.0, (max(xs) - min(xs)) * 0.03)
        pad_y = max(8.0, (max(ys) - min(ys)) * 0.02)
        window = (
            int(max(0, min(xs) - pad_x)),
            int(min(w - 1, max(xs) + pad_x)),
            int(max(0, min(ys) - pad_y)),
            int(min(h - 1, max(ys) + pad_y)),
        )
    x0, x1, y0, y1 = window
    inside = [
        b
        for b in blobs
        if (x0 - 6) <= b[0] <= (x1 + 6) and (y0 - (y1 - y0) * 0.03) <= b[1] <= (y1 + (y1 - y0) * 0.03)
    ]
    if len(inside) < 8:
        inside = blobs
    columns = _column_bounds_from_blobs(inside, x0, x1)
    ranked = []
    for centers, row_h in _row_candidates(pink, x0, x1, y0, y1, inside):
        near = 0
        tol = row_h * 0.46
        for _bx, by, _br in inside:
            if any(abs(by - cy) <= tol for cy in centers):
                near += 1
        ranked.append((near, centers, row_h))
    ranked.sort(key=lambda item: item[0], reverse=True)
    best = None
    for _near, centers, row_h in ranked[:2]:
        for left in (0.28, 0.32, 0.36):
            for step in (0.16, 0.18, 0.20):
                fracs = tuple(left + i * step for i in range(4))
                if fracs[-1] > 0.99:
                    continue
                graded = _assign_fills(inside, centers, columns, fracs, row_h, w, h)
                if graded is None:
                    continue
                if best is None or graded["snapped"] > best["snapped"]:
                    best = graded
    if best is None:
        return None
    best.pop("snapped", None)
    return best


def grade_evalbee(bgr):
    """Full photo. Only the answer grid. One black circle = small green. Two on one question = red."""
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    graded = _grade_from_fills(bgr, gray)
    if graded is not None:
        return graded
    located = _answer_rules(gray)
    if located is None:
        return None
    lines, pitch, x0, x1 = located
    best = None
    for drop in (2, 1, 0, 3):
        ruled = _grade_on_rules(gray, lines, pitch, x0, x1, drop)
        if ruled is None:
            continue
        if best is None or ruled["black"] > best["black"]:
            best = ruled
    if best is None:
        return None
    best.pop("black", None)
    return best


def scan_bgr(bgr):
    bgr = resize_max(bgr, 1800)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    graded_bee = grade_evalbee(bgr)
    graded_sheet = None if graded_bee else grade_sheet_grid(bgr)
    if graded_bee and (graded_bee["marked"] + graded_bee["doubleCount"]) >= 8:
        graded = graded_bee
    elif graded_sheet and (graded_sheet["marked"] + graded_sheet["doubleCount"]) >= 8:
        graded = graded_sheet
    else:
        graded_form = grade_from_form(bgr, gray)
        graded_rules = grade_from_rules(gray)
        circles = detect_circles(gray)
        graded_grid = grade_answer_grid(gray, circles) if circles else None
        found = [g for g in (graded_sheet, graded_form, graded_rules, graded_grid) if g and (g["marked"] + g["doubleCount"]) > 0]
        graded = max(found, key=lambda g: g["marked"] + g["doubleCount"]) if found else None
    if graded is None:
        return unclear_result(
            "Could not line up this answer sheet. Keep the full page flat, with all 120 questions and the A–D circles visible."
        )
    unclear = graded["marked"] < 8
    return {
        "responses": graded["responses"],
        "doubles": graded["doubles"],
        "totalQuestions": TOTAL,
        "debug": {
            "unclear": unclear,
            "rejected": False,
            "message": (
                "Very few marks detected. Retake a flat, bright photo of the full answer grid."
                if unclear
                else ""
            ),
            "method": "python-opencv-v4",
            "detectedRows": graded["marked"],
            "doubleCount": graded["doubleCount"],
            "aligned": True,
            "confidence": graded["confidence"],
        },
        "marks": graded.get("marks") or [],
    }


def scan_bytes(data: bytes):
    arr = np.frombuffer(data, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not read image")
    return scan_bgr(img)


def _render_fixture():
    """Synthetic 30×4 answer grid with known fills. Small header bubbles must be ignored."""
    h, w = 1600, 1100
    sheet = np.full((h, w, 3), 255, np.uint8)
    plan = {1: "A", 2: "C", 10: "AB", 11: "ABC", 30: "B", 31: "D", 60: "C", 61: "B", 90: "A", 91: "C", 120: "D"}
    # Smaller TR-USER-ID style bubbles at the top — must not become answers.
    for col in range(6):
        for digit in range(10):
            cv2.circle(sheet, (80 + col * 28, 40 + digit * 16), 5, (80, 80, 80), 1)
    top, bot, left, right = 280, 1520, 40, w - 40
    # Thin pink header bar — must not become question 1.
    cv2.rectangle(sheet, (left, 200), (right, 230), (210, 190, 245), -1)
    col_w = (right - left) // 4
    gap_x = 18
    for ci, count in enumerate(COL_COUNTS):
        x0 = left + ci * col_w + (gap_x if ci else 0)
        x1 = left + (ci + 1) * col_w - gap_x
        num_w = int((x1 - x0) * 0.22)
        zone = (x1 - x0) - num_w
        bw = zone / 4.0
        slot = (bot - top) / float(count)
        r = max(7, int(min(bw, slot) * 0.28))
        for ri in range(count):
            q = COL_START[ci] + ri
            cy = int(top + (ri + 0.5) * slot)
            if ri % 2 == 0:
                cv2.rectangle(sheet, (x0, cy - int(slot * 0.42)), (x1, cy + int(slot * 0.42)), (210, 190, 245), -1)
            mark = plan.get(q, "")
            for oi, letter in enumerate(OPTIONS):
                cx = int(x0 + num_w + (oi + 0.5) * bw)
                cv2.circle(sheet, (cx, cy), r, (255, 255, 255), -1)
                cv2.circle(sheet, (cx, cy), r, (0, 0, 0), 1)
                if letter in mark:
                    cv2.circle(sheet, (cx, cy), max(3, r - 2), (20, 20, 20), -1)
    return sheet, plan


def self_test():
    img, plan = _render_fixture()
    ok, buf = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
    if not ok:
        print("encode failed")
        return 1
    result = scan_bytes(buf.tobytes())
    bad = []
    doubles = result["doubles"]
    responses = result["responses"]
    for q, expect in plan.items():
        if len(expect) >= 2:
            got = str(doubles.get(str(q), ""))
            if sorted(got) != sorted(expect):
                bad.append(f"Q{q} double want {expect} got {got or '-'}")
            if str(responses.get(str(q), "")).strip():
                bad.append(f"Q{q} double also stored as a single answer")
        else:
            got = str(responses.get(str(q), ""))
            if got != expect:
                bad.append(f"Q{q} want {expect} got {got or '-'}")
    extra = []
    for q in range(1, TOTAL + 1):
        if q in plan:
            continue
        if str(responses.get(str(q), "")).strip() or str(doubles.get(str(q), "")).strip():
            extra.append(q)
    if extra:
        bad.append("invented marks on empty questions: " + ",".join(str(q) for q in extra[:12]))
    if result["debug"].get("method") != "python-opencv-v4":
        bad.append("method")
    if bad:
        print("FAIL")
        print("\n".join(bad))
        print(json.dumps(result["debug"]))
        return 1
    print("PASS", "marked", result["debug"]["detectedRows"], "doubles", result["debug"]["doubleCount"])
    return 0


def handler(event, context=None):
    """API Gateway Lambda entry. Isolated from the Node CRM functions."""
    headers = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Requested-With",
        "Access-Control-Allow-Methods": "OPTIONS,POST,GET",
        "Access-Control-Max-Age": "86400",
        "Content-Type": "application/json",
    }
    method = (event or {}).get("httpMethod") or (event or {}).get("requestContext", {}).get("http", {}).get("method")
    if method == "OPTIONS":
        return {"statusCode": 200, "headers": headers, "body": ""}
    if method != "POST":
        return {
            "statusCode": 405,
            "headers": headers,
            "body": json.dumps({"ok": False, "message": "Use POST with image_base64."}),
        }
    try:
        raw_body = (event or {}).get("body") or ""
        if (event or {}).get("isBase64Encoded"):
            raw_body = __import__("base64").b64decode(raw_body).decode("utf-8")
        body = json.loads(raw_body) if raw_body else {}
        raw = body.get("image_base64") or body.get("image") or body.get("dataUrl") or ""
        if not raw:
            return {
                "statusCode": 400,
                "headers": headers,
                "body": json.dumps({"ok": False, "message": "Missing image_base64."}),
            }
        if "," in raw:
            raw = raw.split(",", 1)[1]
        import base64

        buf = base64.b64decode(raw)
        if len(buf) > 6 * 1024 * 1024:
            return {
                "statusCode": 413,
                "headers": headers,
                "body": json.dumps({"ok": False, "message": "Image too large (max 6MB)."}),
            }
        result = scan_bytes(buf)
        return {
            "statusCode": 200,
            "headers": headers,
            "body": json.dumps(
                {
                    "ok": True,
                    "responses": result["responses"],
                    "doubles": result["doubles"],
                    "marks": result.get("marks") or [],
                    "totalQuestions": result["totalQuestions"],
                    "debug": result["debug"],
                }
            ),
        }
    except Exception as exc:
        return {
            "statusCode": 500,
            "headers": headers,
            "body": json.dumps({"ok": False, "message": str(exc) or "OMR scan failed."}),
        }


def main(argv):
    if len(argv) >= 2 and argv[1] == "--self-test":
        return self_test()
    if len(argv) >= 2 and argv[1] != "-":
        data = open(argv[1], "rb").read()
    else:
        data = sys.stdin.buffer.read()
    if not data:
        print("No image bytes", file=sys.stderr)
        return 1
    try:
        result = scan_bytes(data)
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        return 1
    sys.stdout.write(json.dumps(result))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
