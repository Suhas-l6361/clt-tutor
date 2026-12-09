/**
 * Fee due reminders — same unpaid / installment rules as CRM overview.
 * Kinds: before (due tomorrow), due (due today), after (due yesterday).
 * Calendar day is always Asia/Kolkata.
 */

export const FEE_DUE_KINDS = ['before', 'due', 'after'];
export const INSTALLMENT_CUTOFF_ISO = '2026-06-01';
const IST = 'Asia/Kolkata';

const pad2 = (n) => String(n).padStart(2, '0');

export const validEmail = (value) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

export const formatIsoDate = (d) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export const todayIsoIst = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

export const parseDueDate = (raw) => {
  if (raw == null || raw === '') return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return new Date(raw.getFullYear(), raw.getMonth(), raw.getDate());
  }
  const s = String(raw).trim();
  let m = s.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (m) {
    const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d3 = new Date(raw);
  if (Number.isNaN(d3.getTime())) return null;
  return new Date(d3.getFullYear(), d3.getMonth(), d3.getDate());
};

export const formatDisplayDate = (value) => {
  const d = value instanceof Date ? value : parseDueDate(value);
  if (!d) return '';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())));
};

export const formatInr = (value) => {
  const n = parseAmount(value);
  if (!Number.isFinite(n) || n <= 0) return '';
  return `₹ ${Math.round(n).toLocaleString('en-IN')}`;
};

export const ordinal = (n) => {
  const num = Number(n);
  if (!Number.isFinite(num)) return '';
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
  const mod10 = num % 10;
  if (mod10 === 1) return `${num}st`;
  if (mod10 === 2) return `${num}nd`;
  if (mod10 === 3) return `${num}rd`;
  return `${num}th`;
};

export const parseAmount = (v) => {
  if (v == null || v === '') return 0;
  const n = Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

const parseJsonList = (value) => {
  if (value == null) return [];
  let parsed = value;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (_) {
      return [];
    }
  }
  return Array.isArray(parsed) ? parsed : [];
};

export const normalizeInstallments = (plan) => {
  const out = [];
  for (const item of parseJsonList(plan)) {
    if (!item || typeof item !== 'object') continue;
    const dueDate = parseDueDate(item.due_date ?? item.dueDate);
    if (!dueDate) continue;
    out.push({
      dueDate,
      dueIso: formatIsoDate(dueDate),
      amount: item.amount != null ? String(item.amount).trim() : '',
    });
  }
  out.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  out.forEach((row, idx) => {
    row.number = idx + 1;
  });
  return out;
};

export const isInstallmentInScope = (dueDate) => {
  const d = dueDate instanceof Date ? dueDate : parseDueDate(dueDate);
  if (!d) return false;
  return formatIsoDate(d) >= INSTALLMENT_CUTOFF_ISO;
};

const getTuitionFromReceipt = (receipt) => {
  if (!receipt) return 0;
  const raw =
    receipt.tution_fess != null && receipt.tution_fess !== ''
      ? receipt.tution_fess
      : receipt.base_fees != null && receipt.base_fees !== ''
        ? receipt.base_fees
        : receipt.netPayable;
  return parseAmount(raw);
};

const getPaidFromReceipt = (receipt) => {
  if (!receipt) return 0;
  const hist = parseJsonList(receipt.payment_history);
  if (hist.length) {
    return hist.reduce((sum, row) => sum + parseAmount(row?.amount ?? row?.amt), 0);
  }
  return parseAmount(receipt.amount_paid);
};

const receiptRecencyTime = (receipt) => {
  const created = parseDueDate(receipt?.created_at);
  if (created) return created.getTime();
  const idNum = Number(receipt?.id);
  if (Number.isFinite(idNum)) return idNum;
  const paid = parseDueDate(receipt?.payment_date || receipt?.receipt_date);
  return paid ? paid.getTime() : 0;
};

export const studentGroupKey = (receipt) => {
  const sid = receipt?.student_id != null ? String(receipt.student_id).trim() : '';
  if (sid) return `id:${sid}`;
  const nm = receipt?.name != null ? String(receipt.name).trim().toLowerCase() : '';
  return nm ? `name:${nm}` : `receipt:${receipt?.id != null ? receipt.id : 'unknown'}`;
};

export const notificationStudentId = (receipt) => {
  const sid = receipt?.student_id != null ? String(receipt.student_id).trim() : '';
  if (sid) return sid.slice(0, 80);
  const nm = receipt?.name != null ? String(receipt.name).trim().toLowerCase() : '';
  if (nm) return `n:${nm}`.slice(0, 80);
  return `r:${receipt?.id != null ? receipt.id : 'unknown'}`.slice(0, 80);
};

export const groupReceiptsByStudent = (rows) => {
  const groups = Object.create(null);
  for (const receipt of rows || []) {
    if (!receipt) continue;
    const key = studentGroupKey(receipt);
    if (!groups[key]) groups[key] = [];
    groups[key].push(receipt);
  }
  return groups;
};

const sortReceiptsNewestFirst = (receipts) =>
  (receipts || []).slice().sort((a, b) => {
    const tb = receiptRecencyTime(b);
    const ta = receiptRecencyTime(a);
    if (tb !== ta) return tb - ta;
    return Number(b.id || 0) - Number(a.id || 0);
  });

export const getCanonicalFeeState = (receipts) => {
  const sorted = sortReceiptsNewestFirst(receipts);
  const latest = sorted[0] || null;
  const planReceipt =
    sorted.find((r) => normalizeInstallments(r.installment_plan).length > 0) || null;
  if (!latest && !planReceipt) return null;
  const finance = latest || planReceipt;
  let tuition = getTuitionFromReceipt(finance);
  if (tuition <= 0) {
    for (const r of receipts || []) {
      const t = getTuitionFromReceipt(r);
      if (t > tuition) tuition = t;
    }
  }
  const totalPaid = getPaidFromReceipt(finance);
  return {
    latest: finance,
    planReceipt: planReceipt || finance,
    tuition,
    totalPaid,
    balance: tuition - totalPaid,
    installments: planReceipt ? normalizeInstallments(planReceipt.installment_plan) : [],
  };
};

const daysBetweenIso = (fromIso, toIso) => {
  const a = parseDueDate(fromIso);
  const b = parseDueDate(toIso);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
};

const kindForDaysUntil = (daysUntil) => {
  if (daysUntil === 1) return 'before';
  if (daysUntil === 0) return 'due';
  if (daysUntil === -1) return 'after';
  return null;
};

/**
 * In-scope installments that still have an unpaid remainder.
 */
export const getUnpaidInstallments = (receipts) => {
  const state = getCanonicalFeeState(receipts);
  if (!state || state.balance <= 0.5) return [];
  const installments = state.installments;
  if (!installments.length) return [];

  const planSum = installments.reduce((sum, inst) => sum + parseAmount(inst.amount), 0);
  let remainingPaid = Math.max(0, planSum - Math.max(0, state.balance));
  const unpaid = [];

  for (const inst of installments) {
    const instAmt = parseAmount(inst.amount);
    if (!isInstallmentInScope(inst.dueDate)) {
      if (instAmt > 0 && remainingPaid >= instAmt) remainingPaid -= instAmt;
      else if (instAmt > 0) remainingPaid = 0;
      continue;
    }
    if (instAmt > 0 && remainingPaid >= instAmt) {
      remainingPaid -= instAmt;
      continue;
    }
    const unpaidAmount = instAmt > 0 ? Math.max(0, instAmt - remainingPaid) : state.balance;
    remainingPaid = 0;
    if (unpaidAmount <= 0.5 && instAmt > 0) continue;
    unpaid.push({
      dueDate: inst.dueDate,
      dueIso: inst.dueIso,
      amount: inst.amount,
      number: inst.number,
      label: `${ordinal(inst.number)} installment`,
      unpaidAmount: unpaidAmount > 0 ? unpaidAmount : state.balance,
    });
  }

  return unpaid;
};

export const pickRecipientEmail = (receipt, studentRow) => {
  const fromStudent = String(studentRow?.email || '').trim();
  if (validEmail(fromStudent)) return fromStudent;
  const fromReceipt = String(receipt?.email || '').trim();
  if (validEmail(fromReceipt)) return fromReceipt;
  return '';
};

/**
 * Students who should get a reminder for the given IST calendar day.
 * One row per student + due date + kind.
 */
export const collectFeeDueReminders = (feeRows, studentById, todayIso = todayIsoIst()) => {
  const groups = groupReceiptsByStudent(feeRows);
  const reminders = [];

  for (const key of Object.keys(groups)) {
    const receipts = groups[key];
    const state = getCanonicalFeeState(receipts);
    if (!state || state.balance <= 0.5) continue;
    const receipt = state.latest;
    const studentId = notificationStudentId(receipt);
    const studentRow = studentById?.get(String(receipt.student_id || '').trim()) || null;
    const recipientEmail = pickRecipientEmail(receipt, studentRow);
    const unpaid = getUnpaidInstallments(receipts);

    for (const inst of unpaid) {
      const daysUntil = daysBetweenIso(todayIso, inst.dueIso);
      const kind = kindForDaysUntil(daysUntil);
      if (!kind) continue;
      reminders.push({
        studentId,
        studentName: String(studentRow?.name || receipt.name || 'Student').trim().slice(0, 100),
        recipientEmail,
        branch: String(studentRow?.branch || receipt.branch || '').trim().slice(0, 50),
        batch: String(receipt.batch || '').trim().slice(0, 50),
        dueIso: inst.dueIso,
        kind,
        installmentNumber: inst.number,
        installmentAmount: inst.amount,
        unpaidAmount: inst.unpaidAmount,
        balance: state.balance,
        label: inst.label,
      });
    }
  }

  return reminders;
};

export const isInstallmentStillUnpaid = (receipts, dueIso) => {
  const parsed = parseDueDate(dueIso);
  const want = parsed ? formatIsoDate(parsed) : String(dueIso || '').slice(0, 10);
  return getUnpaidInstallments(receipts).some((inst) => inst.dueIso === want);
};
