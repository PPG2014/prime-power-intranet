import { esc, $, $$, onClick } from '../core/dom.js';
import { list, listRecent, get, create, update, clearDataCache, RECENT_REQUESTS } from '../services/data.js';
import { settings, clearSettings } from '../utils/settings.js';
import { toast } from '../components/toast.js';
import { state, setState } from '../core/state.js';
import { thaiDateShort, thaiDateTime } from '../utils/format.js';
import { openModal, closeModal } from '../components/modal.js';
import { uploadFile, fileSize, fileKind, formFolder } from '../services/photos.js';
import { stepsOf, stepDiag, roleOnRequest, applicableSteps, parseLog, decide, loadResolved, buildRoute, flowFieldsFor,
  PURCHASE_ACTION, PURCHASE_DONE, PURCHASE_CANCEL, PURCHASE_STATUSES, purchaseStatusOf, purchaseStatusBy, stepProgress, slipOf, trackOf, trackFor, trackTone, reqCode } from '../services/requests.js';
import { isPR, renderPR, prFontsReady, mapSignatures, openPRWindow, thaiNumDate } from '../templates/pr-fm-pur-004.js';
import { prValues, normPR, todayISO, findDuplicatePR, duplicateMessage } from '../services/pr.js';
import { isCarRequest, dataOf as carData, spanOf, spanText, carPlates, plateClash, changePlate, cancelCar, returnCar, mapLink, CAR_PLACE, localDay } from '../services/car.js';
import { standardLabel, withStandard, NO_PROJECT } from '../components/form-renderer.js';
import { renderFormDoc } from '../templates/form-doc.js';
import { isWelfareRoom } from '../templates/welfare-room.js';
import { signaturePad, bindSignaturePads, readSignature, previewSignature } from '../components/signature-pad.js';
import { isUnread, markSeen, refreshBadges } from '../services/badges.js';
import { printWithNotice } from '../components/eta-notice.js';
import { findMe, myEmails } from '../services/me.js';
import { projectText } from '../services/om.js';
import { ensurePeople, thaiName } from '../services/names.js';
import { isSolar, SOLAR_FIELDS, SCHEDULE } from '../services/solar.js';
import { isEmpWelfare, empWelfareFields } from '../templates/emp-welfare.js';
import { personRef, personRefs, bindPersonCards } from '../components/person-card.js';
import { pastEntries } from '../services/project-sync.js';
import { QUEUE_FIELDS } from '../services/booking.js';
import { isInstallCode, INSTALL_FIELDS, INSTALL_STATUS, IF, thRange, installClashes, clashText } from '../services/install.js';
import { eqFieldsFor, eqFormKind, applyEqStatus } from '../services/equipment.js';
import { hasEqXlsx, openEqDoc } from '../templates/eq-xlsx.js';

export const meta = { route: 'requests', title: 'ติดตามสถานะ', nav: true, order: 4, adminOnly: false };

/** ลำดับตัวกรองสถานะในหน้าติดตามสถานะ */
const STATUS_FILTERS = ['รออนุมัติ', 'ส่งกลับแก้ไข', 'อนุมัติแล้ว', 'เสร็จสิ้น', 'ไม่อนุมัติ', 'ยกเลิก'];
/** ลำดับตัวกรองสถานะจัดซื้อ (ใบขอสั่งซื้อ) */
const PURCHASE_FILTERS = ['เบิก Store', 'รับ PR', 'รับใบเสนอราคา', 'ออก PO แล้ว', 'ส่ง Sup แล้ว', 'ส่งของแล้ว', 'Cancel'];
const STATUS_TONE = {
  'ร่าง': 'gray', 'รออนุมัติ': 'blue', 'อนุมัติแล้ว': 'green',
  'ไม่อนุมัติ': 'red', 'เสร็จสิ้น': 'green', 'ยกเลิก': 'red',
  'ส่งกลับแก้ไข': 'amber',
};

let allRequests = [];
let stepCache = {};
let me = '';
let meIds = [];
let mySig = '';        // ลายเซ็นของผู้ใช้ในทะเบียนบุคลากร (ใช้เป็นลายเซ็นผู้อนุมัติอัตโนมัติ)
let olderCount = 0;   // จำนวนคำขอเก่าที่ถูกซ่อนไว้
let notInDir = false; // หาผู้ใช้ในทะเบียนบุคลากรไม่เจอ → ระบบไม่รู้ว่าเป็นผู้อนุมัติใบไหน
let showBoard = false;   // แสดงกระดานคิว Messenger + การใช้รถ ด้านบนหน้า
let calFor = null;    // ปฏิทินของแบบฟอร์มที่เลือก (จองรถ / คิว Messenger / คิวงานติดตั้ง) { code, kind } หรือ null
let watchForms = [];  // ฟอร์มที่ผู้ใช้ติดตามได้ทุกใบตามฝ่าย (ดูอย่างเดียวถ้าไม่ได้อยู่ในเส้นทาง)

/**
 * ฟอร์มที่บุคลากรในฝ่ายหนึ่งดูได้ทุกคำขอ "อย่างเดียว" เพื่อตรวจสอบสถานะ
 * อนุมัติ/อัปเดตสถานะงานได้เฉพาะคนที่อยู่ในเส้นทางอนุมัติของใบนั้น (และแอดมิน)
 * ฝ่าย → รหัสฟอร์ม · ลงท้าย * = ทุกฟอร์มที่ขึ้นต้นแบบนี้ (เช่น FM-ACC-* = ทุกแบบฟอร์มฝ่ายบัญชี)
 */
export const DEPT_WATCH_FORMS = {
  'ฝ่ายบัญชีและการเงิน': ['FM-ACC-*'],                                  // ทุกแบบฟอร์มฝ่ายบัญชี
  'ฝ่ายขายและการตลาด': ['FM-SMD-001'],                                  // ใบจองโซลาร์เซลล์
};
/** ขั้นที่ไม่แสดงรายชื่อผู้มีสิทธิ์อนุมัติ (ชื่อขึ้นเมื่อมีคนกดแล้ว) — ขั้นผู้ทบทวนที่ส่งให้ทั้งฝ่าย */
const HIDE_NAMES_STEP = /ผู้ทบทวน/;
/** รายการฟอร์มที่ติดตาม (DEPT_WATCH_FORMS) ครอบคลุมรหัสนี้ไหม */
export const watchesForm = (list, code) => {
  const c = String(code || '').trim().toUpperCase();
  return !!c && (list || []).some((w) => (w.endsWith('*') ? c.startsWith(w.slice(0, -1).toUpperCase()) : c === w.toUpperCase()));
};
const deptName = (v) => String((v && typeof v === 'object' ? (v.LookupValue ?? v.Title) : v) || '').trim();

/**
 * หา FormCode ของคำขอให้ได้เป็นข้อความเสมอ เผื่อคอลัมน์เป็น Lookup/ออบเจ็กต์
 * ลำดับ: ค่าตรง → คลี่ออบเจ็กต์ → ชื่อคอลัมน์แปลก (FormCode0) → กู้จากเลขเอกสารในชื่อเรื่อง
 * เลขเอกสารรูปแบบ FM-XXX-000-nnn-yyyy สาม ส่วนแรกคือ FormCode
 */
export function formCodeOf(req) {
  const clean = (v) => String(
    (v && typeof v === 'object') ? (v.LookupValue ?? v.Value ?? v.Title ?? '') : (v ?? '')
  ).trim();

  let c = clean(req.FormCode);
  if (c) return c;

  const k = Object.keys(req).find((x) => /^FormCode\d+$/i.test(x) || /^Form_x0020_Code/i.test(x));
  if (k) { c = clean(req[k]); if (c) return c; }

  const m = String(req.Title || '').match(/^([A-Za-z]+-[A-Za-z]+-\d+)/);
  return m ? m[1] : '';
}

async function loadSteps(codes) {
  // ทุกฟอร์มพร้อมกัน (ข้อมูลเส้นทางอ่านจากชุดเดียวกันที่โหลดไว้แล้ว)
  const todo = codes.filter((c) => !(c in stepCache));
  const got = await Promise.all(todo.map((c) => stepsOf(c)));
  todo.forEach((c, i) => { stepCache[c] = got[i]; });
}

/** เติมผู้อนุมัติจริงให้คำขอแต่ละใบ ตามผู้ยื่นของใบนั้น (ทำพร้อมกันทีละชุด ไม่รอทีละใบ) */
async function resolveFor(requests) {
  const BATCH = 20;
  for (let i = 0; i < requests.length; i += BATCH) {
    await Promise.all(requests.slice(i, i + BATCH).map(async (r) => {
      const base = stepCache[r.FormCode] || [];
      // clone เพราะผู้ยื่นต่างกัน ผู้อนุมัติตามตำแหน่งก็ต่างกัน
      r._steps = await loadResolved(base.map((x) => ({ ...x })), r);
    }));
  }
}

/**
 * เปลี่ยนแถบ/ตัวกรอง/หน้า: วาดใหม่จากข้อมูลที่โหลดไว้แล้ว ไม่ต้องอ่าน SharePoint และคำนวณผู้อนุมัติใหม่ทุกครั้ง
 * (ข้อมูลเก่าเกิน FRESH_MS จะโหลดใหม่ตามปกติ)
 */
const FRESH_MS = 60000;
let fastNext = false;
let loadedAt = 0;
let loadedAll = null;
function quick(patch) { fastNext = true; setState(patch); }

/* ───── จำนวนคำขอต่อหน้า (รายการของแต่ละแบบฟอร์ม) ───── */
const PER_PAGE_KEY = 'RequestsPerPage';
const PER_PAGE_DEFAULT = 40;
const PER_PAGE_CHOICES = [10, 20, 25, 30, 40, 50, 100];
async function perPage() {
  try {
    const n = Math.round(Number((await settings())[PER_PAGE_KEY]));
    return n >= 5 && n <= 500 ? n : PER_PAGE_DEFAULT;
  } catch (e) { return PER_PAGE_DEFAULT; }
}
/** ผู้ดูแลเปลี่ยนจำนวนต่อหน้า → บันทึกในตั้งค่าระบบ (มีผลกับทุกคน) */
async function savePerPage(n) {
  const rows = await list('settings', { fresh: true });
  const row = rows.find((r) => String(r.Title || '').trim() === PER_PAGE_KEY);
  if (row) await update('settings', row.id, { Value: String(n) });
  else await create('settings', { Title: PER_PAGE_KEY, Value: String(n), Description: 'จำนวนคำขอต่อหน้า ในหน้าติดตามสถานะ (รายการของแต่ละแบบฟอร์ม)' });
  clearSettings();
}
/** กดเปลี่ยนหน้ารายการคำขอ → หลังวาดใหม่ให้เลื่อนไปต้นรายการ */
let scrollToList = false;

function statusPill(s) {
  return `<span class="rq-status st-${STATUS_TONE[s] || 'gray'}">${esc(s || '')}</span>`;
}

/** ช่องที่ระบบเติมให้ภายหลัง (ไม่ได้อยู่ในแบบฟอร์ม) — ชื่อที่แสดงในข้อมูลคำขอ */
const SYSTEM_LABEL = { br_no: 'Delivered No.', om_site: 'โครงการ O&M', ppe_site: 'โครงการ PPE', ppc_site: 'โครงการ PPC', ppc_group: 'ประเภทงาน PPC', om_group: 'กลุ่มโครงการ O&M', pr_no: 'PR No.', pr_date: 'วันที่ออก PR', car_plate: 'ทะเบียนรถที่ใช้', car_returned_at: 'คืนรถเมื่อ',
  inst_ok_from: 'วันเข้าติดตั้งที่กำหนด', inst_ok_to: 'ติดตั้งถึงวันที่ (ที่กำหนด)' };

/** ช่องกรอกของแบบฟอร์ม (เรียงตามลำดับ) */
export async function formFieldsOf(code) {
  if (isInstallCode(code)) {
    // จองคิวงานติดตั้ง PPE: ช่องกำหนดในโค้ด (services/install.js)
    const own = await formFieldsRaw(code);
    return own.length ? own : INSTALL_FIELDS;
  }
  {
    // ขอเบิกสวัสดิการของพนักงาน: ไม่ได้ตั้งช่องใน FormFields → ใช้ช่องที่กำหนดในโค้ด (ดูจากชื่อแบบฟอร์ม)
    const own = await formFieldsRaw(code);
    if (!own.length) {
      const row = (await list('formCatalog').catch(() => [])).find((c) => String(c.FormCode || '').trim() === String(code || '').trim());
      if (isEmpWelfare(row)) return empWelfareFields(code);
      // ใบยืม-คืนอุปกรณ์ / บันทึกโอนย้ายเครื่องมือ: ช่องกำหนดในโค้ด (services/equipment.js)
      const eq = eqFieldsFor(row || { FormCode: code });
      if (eq) return eq;
    }
  }
  if (isSolar(code)) {
    // ใบจองโซลาร์ใช้หน้ากรอกเฉพาะ ช่องข้อมูลกำหนดในโค้ด (ไม่ต้องตั้ง FormFields ใน SharePoint)
    const own = await formFieldsRaw(code);
    return own.length ? own : SOLAR_FIELDS;
  }
  return formFieldsRaw(code);
}
async function formFieldsRaw(code) {
  // เผื่อ FormCode ในฟอร์มฟิลด์เป็น Lookup ที่คืนมาแค่เลข id → แปลงกลับผ่าน formCatalog
  const catalog = await list('formCatalog').catch(() => []);
  const codeById = {};
  catalog.forEach((c) => { codeById[String(c.id)] = String(c.FormCode || '').trim(); });
  const fcodeOf = (f) => {
    if (f.FormCode !== undefined && f.FormCode !== null)
      return String(typeof f.FormCode === 'object' ? (f.FormCode.LookupValue ?? f.FormCode.Title ?? '') : f.FormCode).trim();
    const k = Object.keys(f).find((x) => /^FormCode\d+$/i.test(x));
    if (k) return String(f[k]).trim();
    if (f.FormCodeLookupId != null) return codeById[String(f.FormCodeLookupId)] || '';
    return '';
  };
  return (await list('formFields').catch(() => []))
    .filter((f) => fcodeOf(f) === code)
    .sort((a, b) => (+a.SortOrder || 0) - (+b.SortOrder || 0));
}

/** ฟอร์มที่แสดงวันที่ต้องการใช้เงินบนแถวคำขอ: ใกล้ถึง (≤ NEED_SOON_DAYS วัน) สีเหลือง · ถึงวัน/เลยกำหนด สีแดง */
export const NEED_DATE_FORMS = ['FM-ACC-002', 'FM-ACC-003'];
const NEED_SOON_DAYS = 3;
const needField = {};
async function loadNeedFields() {
  await Promise.all(NEED_DATE_FORMS.filter((c) => !needField[c]).map(async (code) => {
    const fields = (await formFieldsOf(code).catch(() => [])).filter((f) => f.FieldType === 'date');
    const f = fields.find((x) => x.FieldKey === 'use_date')
      || fields.find((x) => /ต้องการใช้|ขอใช้/.test(x.Title || '')) || fields[0];
    needField[code] = f ? { key: f.FieldKey, label: f.Title || 'วันที่ต้องการใช้' } : { key: 'use_date', label: 'วันที่ต้องการใช้' };
  }));
}
/** ช่อง "ชื่อโครงการ (กรณีไม่มีในรายการ)" ของแต่ละฟอร์ม — ใช้แสดงแทนเมื่อไม่ได้เลือกโครงการจากรายการ */
const OTHER_PROJECT_KEYS = ['project_other', 'other_project', 'project_name', 'project_custom'];
const otherProjField = {};
/** ช่องเลข Purchase Order (PO) / เลขที่สัญญา ของแต่ละฟอร์ม (เช่น ค่าแรงผู้รับเหมา) — แสดงมุมขวาบนของรายการ และค้นหาได้ */
const poField = {};
const PO_RE = /purchase\s*order|\bP\.?O\.?\b|เลขที่สัญญา|เลขสัญญา/i;
async function loadOtherProjFields(codes) {
  await Promise.all(codes.filter((c) => c && !(c in otherProjField)).map(async (code) => {
    const fields = await formFieldsOf(code).catch(() => []);
    const f = fields.find((x) => x.FieldKey !== 'project' && /ไม่มีในรายการ|กรอกชื่อโครงการ|ระบุชื่อโครงการ|โครงการอื่น/.test(x.Title || ''));
    otherProjField[code] = f ? f.FieldKey : '';
    const po = fields.find((x) => !['file', 'lineitems'].includes(x.FieldType) && (PO_RE.test(x.Title || '') || /^po(_|no|$)/i.test(x.FieldKey || '')));
    poField[code] = po ? po.FieldKey : '';
  }));
}
const poOf = (req) => String((poField[req.FormCode] && prValues(req)[poField[req.FormCode]]) || '').trim();
function projectOf(req) {
  const v = prValues(req);
  const pj = projectText(v);
  if (pj && pj !== NO_PROJECT) return pj;
  const key = otherProjField[req.FormCode];
  const other = String((key && v[key]) || OTHER_PROJECT_KEYS.map((k) => v[k]).find((x) => String(x || '').trim()) || '').trim();
  return other || pj;
}

/** วันที่ต้องใช้เงินของคำขอ · tone: due = ถึงวัน/เลยกำหนด, soon = อีก 1–3 วัน, later = เกิน 3 วัน, '' = ปิดแล้ว/ไม่มีวันที่ */
function needInfo(req) {
  const nf = needField[req.FormCode];
  if (!nf) return null;
  const day = localDay(prValues(req)[nf.key]);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(y, m - 1, d) - t) / 86400000);
  const open = ['รออนุมัติ', 'ส่งกลับแก้ไข'].includes(String(req.Status || '').trim());
  const tone = !open ? '' : diff <= 0 ? 'due' : diff <= NEED_SOON_DAYS ? 'soon' : 'later';
  return { nf, date: new Date(y, m - 1, d), diff, open, tone };
}
/** ตัวกรองวันที่ต้องใช้เงิน (เฉพาะฟอร์มเบิกเงินสำรอง/ทดรองจ่าย) — ข้อความสั้น ผู้บริหารอ่านแล้วเข้าใจทันที */
const NEED_FILTERS = [
  { key: 'due', label: '🔴 ถึงกำหนดแล้ว', hint: 'ถึงวันที่ต้องใช้เงินแล้ว หรือเลยกำหนด — ควรอนุมัติด่วน' },
  { key: 'soon', label: '🟡 ใกล้ถึง (1–3 วัน)', hint: `อีก 1–${NEED_SOON_DAYS} วันจะถึงวันที่ต้องใช้เงิน` },
  { key: 'later', label: '⚪ ยังมีเวลา', hint: `อีกเกิน ${NEED_SOON_DAYS} วันจึงจะถึงวันที่ต้องใช้เงิน` },
];
function needChip(req) {
  const n = needInfo(req);
  if (!n) return '';
  const tone = n.tone === 'due' || n.tone === 'soon' ? ' ' + n.tone : '';
  const when = !n.open ? '' : n.diff < 0 ? ` · เลยกำหนด ${-n.diff} วัน` : n.diff === 0 ? ' · วันนี้' : ` · อีก ${n.diff} วัน`;
  return `<span class="rq-need${tone}" title="${esc(n.nf.label)}">📅 ${esc(n.nf.label)} ${esc(thaiDateShort(n.date))}${when}</span>`;
}

function summaryLine(req) {
  try {
    const d = JSON.parse(req.FormData || '{}');
    return d.std_subject || d.subject || d.purpose || d.reason || '';
  } catch (e) { return ''; }
}

/** ข้อความที่ใช้ค้นหา: เลขที่ หัวข้อ ชื่อฟอร์ม ผู้ยื่น โครงการ/ไซต์ O&M เลข PR เลข PO/สัญญา ทะเบียนรถ */
function searchText(req) {
  const v = prValues(req);
  return [req.Title, req.FormName, req.FormCode, summaryLine(req), req.RequesterName,
    projectText(v), projectOf(req), v.om_site, v.pr_no, poOf(req), carData(req).car_plate].filter(Boolean).join(' ').toLowerCase();
}
const matchQ = (req, q) => q.split(/\s+/).every((w) => searchText(req).includes(w));

/**
 * คำขอที่ถูกส่งกลับแก้ไข แล้วผู้ยื่นแก้ไขและยื่นกลับมาใหม่ (กำลังรออนุมัติรอบใหม่)
 * คืน { at, by, sentBackBy } หรือ null · sentBackBy = ผู้ที่ส่งกลับแก้ไขรอบก่อน
 */
const RESUB_FILTER = '__resub';
function resubInfo(req) {
  if (String(req.Status || '').trim() !== 'รออนุมัติ') return null;
  const log = parseLog(req.ApprovalLog);
  const i = log.map((l) => l.action).lastIndexOf('ยื่นใหม่');
  if (i < 0) return null;
  const back = [...log.slice(0, i)].reverse().find((l) => l.action === 'ส่งกลับแก้ไข');
  if (!back) return null;   // ผู้ยื่นแก้ไขเองก่อนมีใครอนุมัติ (ไม่ได้ถูกส่งกลับ) ไม่นับ
  return { at: log[i].at, by: log[i].by, sentBackBy: back.by || '' };
}

function requestRow(req, opts = {}) {
  const steps = req._steps || stepCache[req.FormCode] || [];
  const cur = +req.CurrentStep || 1;
  const curName = (steps.find((s) => +s.StepOrder === cur) || {}).StepName || '';
  return `
    <button class="rq-row${opts.unread ? ' unread' : ''}" data-open="${req.id}">
      <div class="rq-main">
        <span class="rq-no">${esc(req.Title)}</span>
        <span class="rq-form">${esc(req.FormName || req.FormCode)}</span>
        ${(() => { const pj = projectOf(req); return pj ? `<span class="rq-proj${pj === NO_PROJECT ? ' none' : ''}" title="โครงการ">🏗 ${esc(pj)}</span>` : ''; })()}
        ${poOf(req) ? `<span class="rq-po" title="เลข Purchase Order (PO) / เลขที่สัญญา">PO ${esc(poOf(req))}</span>` : ''}
      </div>
      <div class="rq-sub">${esc(summaryLine(req)) || '<span class="dim">ไม่มีหัวข้อ</span>'}</div>
      <div class="rq-foot">
        ${statusPill(req.Status)}
        ${req.Status === 'รออนุมัติ' && curName ? `<span class="rq-step">รอ: ${esc(curName)}</span>` : ''}
        ${(() => { const rs = resubInfo(req); return rs ? `<span class="rq-resub" title="ผู้ยื่นแก้ไขและยื่นกลับมาใหม่เมื่อ ${esc(thaiDateTime(rs.at))}${
          rs.sentBackBy ? ` (ส่งกลับแก้ไขโดย ${esc(rs.sentBackBy)})` : ''} · เริ่มอนุมัติใหม่ตั้งแต่ลำดับแรก">🔁 แก้ไขกลับมาแล้ว</span>` : ''; })()}
        ${needChip(req)}
        ${isCarRequest(req) && carData(req).car_plate ? `<span class="rq-pstatus">🚗 ${esc(carData(req).car_plate)}${carData(req).car_returned_at ? ' · คืนแล้ว' : ''}</span>` : ''}
        ${opts.showRequester ? `<span class="rq-by">${esc(req.RequesterName || '')}</span>` : ''}
        ${(() => {   // สถานะจัดซื้อ + เลข PR อยู่ด้วยกันชิดขวา (สถานะอยู่หน้าเลข PR)
    const who = purchaseStatusBy(req);
    const tr = trackFor(req);
    const st = purchaseStatusOf(req);
    const buy = st ? `<span class="rq-pstatus ${tr ? `rq-track ${trackTone(tr, st)}` : 'rq-buy'}">${tr ? tr.icon : '📦'} ${esc(st)}${who ? ` <span class="rq-buy-by">โดย ${esc(who)}</span>` : ''}</span>` : '';
    const prNo = isPR(req.FormCode) && prValues(req).pr_no ? `<span class="rq-pstatus rq-prno-chip">PR ${esc(prValues(req).pr_no)}</span>` : '';
    return buy || prNo ? `<span class="rq-prgrp">${buy}${prNo}</span>` : '';
  })()}
        <time title="ยื่นเมื่อ ${esc(thaiDateTime(req.SubmittedDate))}">${esc(thaiDateTime(req.SubmittedDate))}</time>
        ${opts.canAct ? `<span class="rq-act-flag${resubInfo(req) ? ' again' : ''}">${resubInfo(req) ? 'ถึงคิวคุณอีกครั้ง' : 'ถึงคิวคุณ'}</span>` : ''}
        ${opts.waiting ? '<span class="rq-wait-flag" title="คุณอยู่ลำดับถัดไป ดูได้อย่างเดียวจนกว่าจะถึงคิว">👁 ยังไม่ถึงคิว</span>' : ''}
        ${opts.unread ? '<span class="rq-new-flag">● มีความเคลื่อนไหว</span>' : ''}
      </div>
    </button>`;
}

/**
 * เริ่มโหลดทุกชุดข้อมูลที่หน้านี้ใช้ "พร้อมกัน" ตั้งแต่เปิดหน้า
 * เดิมโหลดต่อกันทีละชุด (ตั้งค่า → บุคลากร → คำขอ → เส้นทางอนุมัติ → แบบฟอร์ม → ช่องกรอก → โครงการ)
 * บน SharePoint แต่ละรอบใช้ราว 1–2 วินาที หน้าจึงรอนาน · ชั้นข้อมูลรวมคำขอซ้ำให้ ที่เหลือใช้ผลชุดเดียวกัน
 */
function prefetchAll() {
  const quiet = (p) => { if (p && p.catch) p.catch(() => {}); };
  ['directory', 'approvalMatrix', 'formCatalog', 'formFields', 'projects', 'departments'].forEach((n) => quiet(list(n)));
  quiet(state.showAllRequests ? list('requests') : listRecent('requests', RECENT_REQUESTS));
  quiet(settings());
}

export async function render(ctx) {
  prefetchAll();
  await ensurePeople();   // ชื่อผู้อนุมัติจากการ์ด Teams (อังกฤษ) → ชื่อไทย
  const prRegisterOk = await import('./pr-register.page.js').then((m) => m.canSeePRRegister()).catch(() => false);
  // ชื่อที่ใช้เทียบ/บันทึก = ชื่อในทะเบียนบุคลากร (หาด้วยอีเมล) ถ้าไม่เจอใช้ชื่อจาก Microsoft 365
  const dirAll = await list('directory').catch(() => []);
  const mePerson = findMe(dirAll);
  me = (mePerson && mePerson.Title) || state.user?.name || '';
  mySig = String((mePerson && mePerson.SignatureUrl) || '').trim();
  meIds = [me, state.user?.name, state.user?.email].filter(Boolean);
  const isAdmin = !!state.isAdmin;
  const seeAll = isAdmin || !!state.isViewer;   // แอดมิน + ผู้บริหาร เห็นคำขอทุกใบ
  // กระดานคิว Messenger + การใช้รถ (บัญชีที่ตั้งไว้ใน DispatchBoardEmails เช่นบัญชีพนักงานส่งเอกสาร/คนขับรถ)
  const { boardEnabled } = await import('../components/dispatch-board.js');
  showBoard = await boardEnabled(state.user?.email);
  // บัญชีแอดมินกลาง (เช่น Intranet Prime) และบัญชีกระดานคิว (คนนอก) ไม่ต้องอยู่ในทะเบียน
  notInDir = !mePerson && !state.isAdmin && !showBoard;
  // ฟอร์มที่ดูได้ทุกใบแบบดูอย่างเดียว: ตามฝ่าย (DEPT_WATCH_FORMS) + รายชื่อที่ตั้งในหน้าแก้ไขแบบฟอร์ม (FormViewers)
  const { viewerFormsFor } = await import('../components/form-viewers-editor.js');
  watchForms = [...(DEPT_WATCH_FORMS[deptName(mePerson && mePerson.Department)] || []),
    ...await viewerFormsFor([...myEmails(), mePerson && mePerson.Email].filter(Boolean))];

  // ปกติดึงเฉพาะช่วงล่าสุด + ใบที่ยังเดินอยู่ (กรองที่ SharePoint) กันหน้าอืดเมื่อคำขอสะสมหลักพันใบ
  // ของเก่ายังดูได้ด้วยปุ่ม "แสดงย้อนหลังทั้งหมด" (ดึงทั้ง List)
  const MONTHS = 6;
  const cutoff = Date.now() - MONTHS * 30 * 86400000;
  const reuse = fastNext && allRequests.length && loadedAll === !!state.showAllRequests && Date.now() - loadedAt < FRESH_MS;
  fastNext = false;
  if (!reuse) {
  // ใช้ข้อมูลในแคชแสดงทันที · ถ้าเก่ากว่า 60 วินาที ระบบดึงใหม่เบื้องหลังแล้ววาดใหม่เอง (กดอนุมัติในอีเมล/Teams ก็เห็น)
  const fetched = await (state.showAllRequests
    ? list('requests')
    : listRecent('requests', RECENT_REQUESTS)).catch(() => []);
  const everything = [...fetched]
    .sort((a, b) => new Date(b.SubmittedDate) - new Date(a.SubmittedDate));

  const isRecent = (r) => {
    const d = new Date(r.SubmittedDate);
    return isNaN(d) ? true : d.getTime() >= cutoff;
  };
  // คำขอที่ยังเดินอยู่ต้องเห็นเสมอ ต่อให้ยื่นนานแล้ว
  const live = (r) => ['รออนุมัติ', 'ส่งกลับแก้ไข'].includes(String(r.Status || '').trim());

  // ได้มาแค่บางส่วนจาก SharePoint → ไม่รู้จำนวนที่ซ่อน (-1 = มีอาจมีของเก่า แสดงปุ่มโดยไม่บอกจำนวน)
  olderCount = fetched.partial ? -1 : everything.filter((r) => !isRecent(r) && !live(r)).length;
  allRequests = state.showAllRequests
    ? everything
    : everything.filter((r) => isRecent(r) || live(r));
  // ทำ FormCode ให้เป็นข้อความก่อนใช้งานทั้งหน้า (แก้ทั้งชื่อช่องและเส้นทางอนุมัติ)
  allRequests.forEach((r) => { r.FormCode = formCodeOf(r); });
  await loadSteps([...new Set(allRequests.map((r) => r.FormCode).filter(Boolean))]);
  await resolveFor(allRequests);
  await Promise.all([loadNeedFields(), loadOtherProjFields([...new Set(allRequests.map((r) => r.FormCode))])]);
  loadedAt = Date.now(); loadedAll = !!state.showAllRequests;
  }

  const mine = allRequests.filter((r) => r.RequesterEmail
    && r.RequesterEmail.toLowerCase() === String(state.user?.email).toLowerCase());
  const unreadCount = mine.filter((r) => isUnread(r)).length;

  // รายการคำขอของแต่ละแบบฟอร์ม (ฝั่งซ้าย) แสดงหน้าละกี่ใบ — ตั้งค่าระบบ RequestsPerPage (ค่าเริ่มต้น 40)
  const REVIEW_PER = await perPage();
  // ค้นหา + แบ่งหน้า กล่อง "คำขอของฉัน" (15 รายการต่อหน้า)
  const MINE_PER = 15;
  const mineQ = (state.mineQuery || '').trim().toLowerCase();
  const mineFiltered = mineQ
    ? mine.filter((r) => matchQ(r, mineQ))
    : mine;
  const minePages = Math.max(1, Math.ceil(mineFiltered.length / MINE_PER));
  const minePage = Math.min(Math.max(1, state.minePage || 1), minePages);
  const mineRows = mineFiltered.slice((minePage - 1) * MINE_PER, minePage * MINE_PER);

  // คำขอที่ผู้ใช้เกี่ยวข้องในฐานะผู้อนุมัติ (แอดมินเห็นทุกใบ)
  const toReview = allRequests.filter((r) => {
    if (seeAll || watchesForm(watchForms, reqCode(r) || r.FormCode)) return true;
    const role = roleOnRequest(r, r._steps || [], meIds);
    return role.isInvolved;
  });
  // ค้นหาชื่อโครงการ / ชื่อพนักงาน / เลขที่ — กรองทุกแบบฟอร์ม ตัวเลขบนแถบเป็นจำนวนที่พบ
  const reviewQ = (state.reviewQuery || '').trim().toLowerCase();
  const reviewHits = reviewQ ? toReview.filter((r) => matchQ(r, reviewQ)) : toReview;

  // จัดกลุ่มฝั่งซ้ายตามชื่อฟอร์ม พร้อมนับใบที่ถึงคิวฉันในแต่ละฟอร์ม (ตัวเลขเตือนบนแถบ)
  const groups = [];
  reviewHits.forEach((r) => {
    let g = groups.find((x) => x.code === r.FormCode);
    if (!g) groups.push((g = { code: r.FormCode, name: r.FormName || r.FormCode, rows: [], act: 0 }));
    g.rows.push(r);
    if (roleOnRequest(r, r._steps || [], meIds).canActNow) g.act += 1;
  });
  // ฟอร์มที่มีงานค้างขึ้นก่อน แล้วเปิดแถบแรกที่มีงานค้างให้เลย
  groups.sort((a, b) => (b.act > 0) - (a.act > 0));
  const activeTab = (groups.some((g) => g.code === state.reviewTab) && state.reviewTab)
    || (groups[0] && groups[0].code) || '';
  const shownGroup = groups.find((g) => g.code === activeTab) || groups[0];
  // แบบฟอร์มที่จองเป็นช่วงเวลา → แสดงปฏิทินด้านขวา (ตัวเดียวกับหน้ากรอกแบบฟอร์ม)
  calFor = null;
  if (shownGroup) {
    const rowsData = shownGroup.rows.map(carData);
    const kind = shownGroup.rows.some(isCarRequest) ? 'car'
      : isInstallCode(shownGroup.code) ? 'install'
      : rowsData.some((d) => d && d[QUEUE_FIELDS.date] && d[QUEUE_FIELDS.from]) ? 'queue' : '';
    if (kind) calFor = { code: shownGroup.code, kind };
  }
  const reviewStatus = state.reviewStatus || '';
  const isPRTab = !!shownGroup && isPR(shownGroup.code);
  // แถบกรองสถานะ: ใบขอสั่งซื้อ = สถานะจัดซื้อ · แบบฟอร์มที่มีสถานะติดตามงาน (เช่น ค่าแรงผู้รับเหมา)
  const shownTrack = shownGroup ? trackOf(shownGroup.code) : null;
  // แบบฟอร์มแจ้งซ่อม: สถานะต่างกันตามประเภทงานซ่อม → แสดงเฉพาะสถานะที่มีใช้อยู่ในใบของแท็บนี้
  const pFilters = isPRTab ? PURCHASE_FILTERS : shownTrack ? (shownTrack.variants
    ? shownTrack.statuses.filter((x) => shownGroup.rows.some((r) => purchaseStatusOf(r) === x)) : shownTrack.statuses) : [];
  const reviewPStatus = pFilters.includes(state.reviewPStatus) ? state.reviewPStatus : '';
  const isNeedTab = !!shownGroup && NEED_DATE_FORMS.includes(shownGroup.code);
  const reviewNeed = isNeedTab ? (state.reviewNeed || '') : '';
  const shownRows = shownGroup ? shownGroup.rows.filter((r) => (!reviewStatus
      || (reviewStatus === RESUB_FILTER ? !!resubInfo(r) : String(r.Status || '').trim() === reviewStatus))
    && (!reviewPStatus || purchaseStatusOf(r) === reviewPStatus)
    && (!reviewNeed || needInfo(r)?.tone === reviewNeed)) : [];
  // แบ่งหน้า: เกิน 40 ใบต่อแบบฟอร์ม → แสดงทีละหน้า ไม่ต้องเลื่อนหายาว
  const reviewPages = Math.max(1, Math.ceil(shownRows.length / REVIEW_PER));
  const reviewPage = Math.min(Math.max(1, state.reviewPage || 1), reviewPages);
  const pageRows = shownRows.slice((reviewPage - 1) * REVIEW_PER, reviewPage * REVIEW_PER);
  const pager = (where) => (reviewPages > 1 ? `<div class="rq-pager rq-rpager${where === 'top' ? ' top' : ''}" role="navigation" aria-label="เลือกหน้า">
      <button class="btn-mini" data-rvpage="1" ${reviewPage <= 1 ? 'disabled' : ''} title="หน้าแรก">«</button>
      <button class="btn-mini" data-rvpage="${reviewPage - 1}" ${reviewPage <= 1 ? 'disabled' : ''}>‹ ก่อนหน้า</button>
      <span class="rq-pager-info">หน้า <b>${reviewPage}</b> / ${reviewPages} · รายการที่ ${(reviewPage - 1) * REVIEW_PER + 1}–${Math.min(reviewPage * REVIEW_PER, shownRows.length)} จาก ${shownRows.length}</span>
      <button class="btn-mini" data-rvpage="${reviewPage + 1}" ${reviewPage >= reviewPages ? 'disabled' : ''}>ถัดไป ›</button>
      <button class="btn-mini" data-rvpage="${reviewPages}" ${reviewPage >= reviewPages ? 'disabled' : ''} title="หน้าสุดท้าย">»</button>
    </div>` : '');

  // ผู้ใช้ที่ไม่มีหน้าที่อนุมัติใบไหนเลย ไม่ต้องเห็นกล่องว่าง "คำขอที่ต้องดำเนินการ" ให้เหลือแค่คำขอของฉัน
  const solo = !seeAll && !toReview.length;

  const actableCount = toReview.filter((r) =>
    roleOnRequest(r, r._steps || [], meIds).canActNow).length;

  const resubCount = toReview.filter((r) => resubInfo(r) && roleOnRequest(r, r._steps || [], meIds).canActNow).length;

  return `
  <section class="page page-requests">
    <div class="wrap">
      <div class="rq-title-row">
        <h1 class="page-title">${esc(meta.title)}</h1>
      </div>

      ${showBoard ? '<div id="dp-board" class="dp-board"><div class="dp-loading">กำลังโหลดคิววันนี้…</div></div>' : ''}
      ${notInDir ? `<div class="rq-dir-warn">⚠ ไม่พบอีเมลที่คุณใช้ล็อกอิน (<b>${esc(myEmails().join(', '))}</b>) ในทะเบียนบุคลากร
        ระบบจึงไม่รู้ว่าคุณเป็นผู้อนุมัติของคำขอใด และคุณจะไม่ได้รับการ์ดอนุมัติ — แจ้งผู้ดูแลให้แก้ช่องอีเมลของคุณในหน้าบุคลากรให้ตรงกับอีเมลนี้</div>` : ''}
      <div class="rq-layout${solo ? ' solo' : ''}">
        ${solo ? '' : `<main class="rq-review">
          <div class="rq-head-row">
            <h2>${seeAll ? 'คำขอทั้งหมด' : watchForms.length ? 'คำขอที่ต้องดำเนินการ / ติดตาม' : 'คำขอที่ต้องดำเนินการ'}</h2>
            ${actableCount ? `<span class="rq-badge">${actableCount} รายการถึงคิวคุณ</span>` : ''}
            ${resubCount ? `<span class="rq-badge resub" title="ถูกส่งกลับแก้ไข แล้วผู้ยื่นแก้ไขกลับมา — ถึงคิวคุณอีกครั้ง">🔁 ${resubCount} ใบแก้ไขกลับมาแล้ว</span>` : ''}
          </div>

          ${toReview.length ? `<div class="rq-search">
            <input id="rq-q" type="search" data-keepfocus value="${esc(state.reviewQuery || '')}"
              placeholder="🔍 ค้นหาชื่อโครงการ ชื่อพนักงาน เลขที่ หัวข้อ เลข PR / PO…" autocomplete="off">
            ${reviewQ ? `<span class="dim">พบ ${reviewHits.length} จาก ${toReview.length} รายการ</span>` : ''}
          </div>` : ''}
          ${groups.length ? `
            <div class="rq-tabs">
              ${groups.map((g) => `<button data-tab="${esc(g.code)}"
                aria-current="${g.code === activeTab ? 'page' : 'false'}">
                ${esc(g.name)} <b>${g.rows.length}</b>${g.act
                  ? `<span class="tab-badge" title="ถึงคิวคุณ ${g.act} ใบ">${g.act}</span>` : ''}</button>`).join('')}
            </div>
            ${(() => {
              // ตัวกรองสถานะของฟอร์มที่เลือก · รออนุมัติมีตัวเลขเตือน
              const cnt = (st) => shownGroup.rows.filter((r) => String(r.Status || '').trim() === st).length;
              const chips = STATUS_FILTERS.filter((st) => cnt(st) || st === reviewStatus);
              return `<div class="rq-stfilter" role="group" aria-label="กรองตามสถานะ">
                <button data-rqst="" aria-pressed="${!reviewStatus}">ทั้งหมด <b>${shownGroup.rows.length}</b></button>
                ${chips.map((st) => `<button data-rqst="${esc(st)}" class="st-${STATUS_TONE[st] || 'gray'}" aria-pressed="${st === reviewStatus}">${esc(st)}${
                  st === 'รออนุมัติ' && cnt(st) ? ` <span class="tab-badge" title="รออนุมัติ ${cnt(st)} ใบ">${cnt(st)}</span>` : ` <b>${cnt(st)}</b>`}</button>`).join('')}
                ${(() => {   // คำขอที่แก้ไขแล้วยื่นกลับมา (รออนุมัติรอบใหม่) · ตัวเลขแดง = ใบที่ถึงคิวคุณ
                  const rs = shownGroup.rows.filter((r) => resubInfo(r));
                  if (!rs.length && reviewStatus !== RESUB_FILTER) return '';
                  const mineNow = rs.filter((r) => roleOnRequest(r, r._steps || [], meIds).canActNow).length;
                  return `<button data-rqst="${RESUB_FILTER}" class="st-amber rq-resub-chip" aria-pressed="${reviewStatus === RESUB_FILTER}"
                    title="ถูกส่งกลับแก้ไข แล้วผู้ยื่นแก้ไขและยื่นกลับมาใหม่${mineNow ? ` · ถึงคิวคุณ ${mineNow} ใบ` : ''}">🔁 แก้ไขกลับมา${
                    mineNow ? ` <span class="tab-badge">${mineNow}</span>` : ''} <b>${rs.length}</b></button>`;
                })()}
              </div>${pFilters.length ? `<div class="rq-stfilter rq-pfilter" role="group" aria-label="กรองตาม${shownTrack ? shownTrack.label : 'สถานะจัดซื้อ'}">
                <span class="rq-pf-label">${shownTrack ? `${shownTrack.icon} ${shownTrack.label}` : '📦 สถานะจัดซื้อ'}</span>
                <button data-rqpst="" aria-pressed="${!reviewPStatus}">ทั้งหมด</button>
                ${pFilters.map((x, i) => {
                  const n = shownGroup.rows.filter((r) => purchaseStatusOf(r) === x).length;
                  return `<button data-rqpst="${esc(x)}" class="${shownTrack ? (shownTrack.tones ? trackTone(shownTrack, x) : `tk-${i}`) : x === PURCHASE_CANCEL ? 'st-red' : ''}" aria-pressed="${x === reviewPStatus}">${esc(x)} <b>${n}</b></button>`;
                }).join('')}
              </div>` : ''}${isNeedTab ? `<div class="rq-stfilter rq-nfilter" role="group" aria-label="กรองตามวันที่ต้องใช้เงิน">
                <span class="rq-pf-label" title="นับเฉพาะคำขอที่ยังไม่อนุมัติ (รออนุมัติ / ส่งกลับแก้ไข)">📅 วันที่ต้องใช้เงิน</span>
                <button data-rqneed="" aria-pressed="${!reviewNeed}">ทั้งหมด</button>
                ${NEED_FILTERS.map((x) => {
                  const n = shownGroup.rows.filter((r) => needInfo(r)?.tone === x.key).length;
                  return `<button data-rqneed="${x.key}" class="nf-${x.key}" title="${esc(x.hint)}" aria-pressed="${x.key === reviewNeed}">${x.label} <b>${n}</b></button>`;
                }).join('')}
              </div>` : ''}
              <div class="rq-tools">
                <span class="dim">แสดง ${shownRows.length} จาก ${shownGroup.rows.length} รายการ${reviewPages > 1 ? ` · ${reviewPages} หน้า` : ''}</span>
                ${state.isAdmin ? `<label class="rq-perpage" title="ผู้ดูแลตั้งได้ · ใช้กับทุกคน (ตั้งค่าระบบ ${PER_PAGE_KEY})">หน้าละ
                  <select id="rq-perpage">${[...new Set([...PER_PAGE_CHOICES, REVIEW_PER])].sort((a, b) => a - b)
                    .map((n) => `<option value="${n}" ${n === REVIEW_PER ? 'selected' : ''}>${n}</option>`).join('')}</select> รายการ</label>`
    : reviewPages > 1 ? `<span class="dim">หน้าละ ${REVIEW_PER} รายการ</span>` : ''}
                ${calFor ? `<button class="btn-mini rq-cal-btn" id="rq-cal-open" title="เปิดปฏิทินด้านขวา">📅 ${esc(calTitle(calFor.kind))}</button>` : ''}
                ${isPRTab && prRegisterOk ? '<a class="btn-mini" href="#/pr-register" title="ค้นหา กรองรายวัน/เดือน/ปี และส่งออก Excel">📋 ทะเบียนใบขอสั่งซื้อ (PR)</a>' : ''}
                ${isPRTab ? '' : `<a class="btn-mini" href="#/register/${esc(shownGroup.code)}" title="สรุปรวมคำขอของแบบฟอร์มนี้ กรองรายวัน/เดือน/ปี และส่งออก Excel">📋 ทะเบียนคำขอ · ส่งออก Excel</a>`}
              </div>`;
            })()}
            ${pager('top')}
            <div class="rq-list" id="rq-list">
              ${shownRows.length ? '' : '<div class="panel"><div class="empty">ไม่มีคำขอสถานะนี้ในแบบฟอร์มนี้</div></div>'}
              ${pageRows.map((r) => requestRow(r, {
                showRequester: true,
                canAct: roleOnRequest(r, r._steps || [], meIds).canActNow,
                waiting: roleOnRequest(r, r._steps || [], meIds).waiting,
              })).join('')}
            </div>
            ${pager('bottom')}`
          : `<div class="panel"><div class="empty">
              ${reviewQ ? `ไม่พบคำขอที่ตรงกับ “${esc(state.reviewQuery.trim())}”` : seeAll ? 'ยังไม่มีคำขอในระบบ' : 'ยังไม่มีคำขอที่คุณต้องดำเนินการ'}
            </div></div>`}
        </main>`}

        <aside class="rq-mine">
          <div class="panel">
            <div class="panel-head">📄 คำขอของฉัน
              <span class="panel-meta">${unreadCount ? `<span class="tab-badge">${unreadCount} ใหม่</span> ` : ''}${mineFiltered.length} รายการ</span></div>
            ${mine.length ? `<div class="rq-mine-tools">
              <input id="mine-q" type="search" data-keepfocus value="${esc(state.mineQuery || '')}"
                placeholder="ค้นหาเลขที่ / ฟอร์ม / โครงการ / PO…" autocomplete="off">
            </div>` : ''}
            ${mineFiltered.length ? `<div class="rq-list rq-mine-list">
              ${mineRows.map((r) => requestRow(r, { unread: isUnread(r) })).join('')}</div>
              ${minePages > 1 ? `<div class="rq-pager">
                <button class="btn-mini" data-minepage="${minePage - 1}" ${minePage <= 1 ? 'disabled' : ''}>‹ ก่อนหน้า</button>
                <span class="rq-pager-info">หน้า ${minePage} / ${minePages}</span>
                <button class="btn-mini" data-minepage="${minePage + 1}" ${minePage >= minePages ? 'disabled' : ''}>ถัดไป ›</button>
              </div>` : ''}`
            : (mine.length
              ? '<div class="side-empty">ไม่พบคำขอที่ค้นหา</div>'
              : '<div class="side-empty">คุณยังไม่ได้ยื่นคำขอ<br><a href="#/forms">ไปหน้าแบบฟอร์ม</a></div>')}
            ${olderCount && !state.showAllRequests ? `<div class="rq-older">
              ซ่อนคำขอเก่ากว่า 6 เดือนไว้${olderCount > 0 ? ` ${olderCount} ใบ` : ''}
              <button class="btn-mini" id="rq-showall">แสดงย้อนหลังทั้งหมด</button>
            </div>` : ''}
            ${state.showAllRequests ? `<div class="rq-older">
              กำลังแสดงย้อนหลังทั้งหมด
              <button class="btn-mini" id="rq-showrecent">แสดงเฉพาะ 6 เดือนล่าสุด</button>
            </div>` : ''}
          </div>
        </aside>
      </div>
    </div>
  </section>
  ${calFor ? `<div class="rq-drawer${calOpen ? ' open' : ''}" id="rq-drawer" aria-hidden="${!calOpen}">
    <div class="rq-drawer-back" id="rq-cal-back"></div>
    <div class="rq-drawer-panel" role="dialog" aria-label="${esc(calTitle(calFor.kind))}">
      <button class="rq-drawer-tab" id="rq-cal-tab" title="${esc(calTitle(calFor.kind))}"><span>📅</span><span class="rq-tab-txt">ปฏิทิน${
        calFor.kind === 'car' ? 'การใช้รถ' : calFor.kind === 'install' ? 'งานติดตั้ง' : 'คิว Messenger'}</span></button>
      <div class="rq-drawer-head"><b>📅 ${esc(calTitle(calFor.kind))}</b>
        <button class="rq-drawer-x" id="rq-cal-close" title="ปิด (Esc)">✕</button></div>
      <div class="rq-drawer-body"><div id="queue-cal"></div></div>
    </div>
  </div>` : ''}`;
}

/** ปฏิทินแบบแผงเลื่อนจากด้านขวา — โหลดปฏิทินเมื่อเปิดครั้งแรก · Esc / คลิกพื้นหลัง = ปิด */
function bindCalDrawer() {
  const dr = document.getElementById('rq-drawer');
  if (!dr || !calFor) { calOpen = false; return; }
  let loaded = false;
  const load = () => {
    if (loaded) return;
    loaded = true;
    import('../components/queue-calendar.js').then(({ mountQueueCalendar }) =>
      mountQueueCalendar(calFor.code, { kind: calFor.kind, fresh: false })).catch(() => {});
  };
  const set = (on) => {
    calOpen = on;
    dr.classList.toggle('open', on);
    dr.setAttribute('aria-hidden', String(!on));
    if (on) load();
  };
  if (calOpen) load();
  $('#rq-cal-open').onclick = () => set(!calOpen);
  $('#rq-cal-tab').onclick = () => set(!calOpen);   // แถบที่ขอบขวาของจอ: กดดึงปฏิทินออก/เก็บ
  $('#rq-cal-close').onclick = () => set(false);
  $('#rq-cal-back').onclick = () => set(false);
  if (!bindCalDrawer.esc) {
    bindCalDrawer.esc = true;
    document.addEventListener('keydown', (e) => {
      const d = document.getElementById('rq-drawer');
      if (e.key === 'Escape' && d && d.classList.contains('open') && !document.getElementById('qc-full')?.querySelector('*')) {
        d.classList.remove('open'); d.setAttribute('aria-hidden', 'true'); calOpen = false;
      }
    });
  }
}

/** ชื่อปฏิทินตามชนิดแบบฟอร์ม */
const calTitle = (kind) => (kind === 'car' ? 'ปฏิทินการใช้รถยนต์บริษัทฯ' : kind === 'install' ? 'ปฏิทินคิวงานติดตั้ง PPE' : 'ปฏิทินคิว Messenger');
let calOpen = false;   // ค้างเปิดไว้ตอนหน้ารีเฟรชเอง/เปลี่ยนตัวกรอง

/**
 * ปุ่มแก้ไข/ยกเลิกของผู้ยื่น
 * ทำได้เฉพาะเมื่อยังไม่มีใครอนุมัติเลย (ApprovalLog ว่าง และสถานะรออนุมัติ)
 * ถ้ามีการอนุมัติแล้ว ต้องให้ผู้อนุมัติลำดับถัดไปยกเลิกให้แทน
 */
function requesterActions(req, log) {
  const isMine = req.RequesterEmail
    && req.RequesterEmail.toLowerCase() === String(state.user?.email).toLowerCase();
  if (!isMine) return '';

  // ส่งกลับแก้ไข: ผู้ยื่นแก้แล้วยื่นใหม่ได้ แม้จะมีลำดับก่อนหน้าอนุมัติมาแล้ว
  if (req.Status === 'ส่งกลับแก้ไข') {
    const back = [...log].reverse().find((l) => l.action === 'ส่งกลับแก้ไข');
    return `<div class="rq-owner-act rq-sentback">
      <span>📝 ผู้อนุมัติส่งกลับให้แก้ไข${back && back.by ? ` โดย ${esc(back.by)}` : ''}
        ${back && back.note ? `<br><b>เหตุผล:</b> ${esc(back.note)}` : ''}
        <br>แก้ไขแล้วยื่นใหม่ได้เลย (จะเริ่มอนุมัติใหม่ตั้งแต่ลำดับแรก)</span>
      <span class="rq-owner-btns">
        <button class="btn-mini" data-reqedit="${req.id}">✎ แก้ไขและยื่นใหม่</button>
        <button class="btn-mini danger" data-reqcancel="${req.id}">ยกเลิกคำขอ</button>
      </span>
    </div>`;
  }

  if (['อนุมัติแล้ว', 'ไม่อนุมัติ', 'เสร็จสิ้น', 'ยกเลิก'].includes(req.Status)) return '';

  const approved = log.some((l) => l.action === 'อนุมัติ');
  if (approved) {
    return `<div class="rq-locked">
      คำขอนี้มีการอนุมัติบางลำดับแล้ว จึงแก้ไขหรือยกเลิกเองไม่ได้<br>
      หากต้องการยกเลิก กรุณาแจ้งผู้อนุมัติลำดับถัดไปให้กดไม่อนุมัติ
    </div>`;
  }

  return `<div class="rq-owner-act">
    <span>ยังไม่มีการอนุมัติ คุณแก้ไขหรือยกเลิกคำขอได้</span>
    <span class="rq-owner-btns">
      <button class="btn-mini" data-reqedit="${req.id}">✎ แก้ไขคำขอ</button>
      <button class="btn-mini danger" data-reqcancel="${req.id}">ยกเลิกคำขอ</button>
    </span>
  </div>`;
}

/** ข้อความเมื่อไม่พบเส้นทาง พร้อมสาเหตุที่ตรวจได้ (แสดงรายละเอียดให้แอดมิน) */
function noRouteBox(code) {
  const d = stepDiag[String(code ?? '').trim()];
  let why = '';
  if (d) {
    if (d.error) why = `อ่าน ApprovalMatrix ไม่สำเร็จ: ${d.error}`;
    else if (!d.total) why = 'อ่าน ApprovalMatrix ได้ 0 แถว — ตรวจ GUID หรือสิทธิ์ของ List';
    else if (d.inactive) why = `พบ ${d.inactive} แถวแต่ IsActive ถูกตั้งเป็น "ไม่"`;
    else if (!d.keys.some((k) => /^FormCode/i.test(k)))
      why = `ไม่พบคอลัมน์ FormCode ในข้อมูลที่ได้ — คอลัมน์ที่มี: ${d.keys.join(', ')}`;
    else why = `ไม่มีแถวที่ FormCode ตรงกับ "${d.target}" — ค่าที่พบ: ${d.codes.map((c) => `"${c}"`).join(', ')}`;
  }
  return `<div class="dim">ฟอร์มนี้ยังไม่ได้ตั้งเส้นทางอนุมัติ</div>
    ${why && state.isAdmin ? `<div class="dim" style="font-size:.85em;margin-top:.5em;word-break:break-all">🔎 ${esc(why)}</div>` : ''}`;
}

/** หน้าต่างรายละเอียดคำขอ พร้อมปุ่มอนุมัติถ้าถึงคิว */
/**
 * หมายเหตุ "เคยอยู่โครงการนี้ · ปัจจุบันย้ายไป …" สำหรับผู้ยื่น/ผู้อนุมัติที่ย้ายออกจากโครงการของคำขอแล้ว
 * ดูจากประวัติ PastProjects ในข้อมูลบุคลากร · ยังอยู่ในทีม หรือไม่เคยอยู่ → ไม่แสดง
 * แสดงเฉพาะรายการที่ทำตั้งแต่วันที่ย้ายออก (ยื่น/อนุมัติก่อนย้าย = รายการเดิม ไม่มีหมายเหตุ · ประวัติที่ไม่มีวันที่ = ไม่แสดง)
 * คืนฟังก์ชัน (ชื่อ, เวลาที่ทำรายการ) → HTML หมายเหตุ
 */
async function movedNoteFor(data) {
  const k = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const title = k(data && data.project);
  if (!title) return () => '';
  const [projects, dir] = await Promise.all([list('projects').catch(() => []), list('directory').catch(() => [])]);
  const pj = projects.find((x) => k(x.Title) === title);
  if (!pj) return () => '';
  const team = new Set([k(nameOfVal(pj.Owner)), ...toArrVal(pj.Team).map(k)].filter(Boolean));
  return (raw, when) => k(raw).split(/\s*,\s*/).filter(Boolean).map((name) => {
    const person = dir.find((x) => k(x.Title) === name);
    if (!person || team.has(name) || toArrVal(person.Project).map(k).includes(title)) return '';
    const past = pastEntries(person).find((e) => e.title === title);
    const at = when ? new Date(when) : null;
    if (!past || !past.date || !at || isNaN(at) || at < new Date(`${past.date}T00:00:00`)) return '';
    const now = toArrVal(person.Project).map(k).filter(Boolean);
    return `<div class="tl-moved" title="ข้อมูลจากประวัติโครงการในทะเบียนบุคลากร">↪ ${esc(name)} เคยอยู่โครงการนี้ · ปัจจุบันย้าย${now.length ? `ไป ${esc(now.join(', '))}` : 'โครงการแล้ว'}</div>`;
  }).join('');
}
const nameOfVal = (v) => (v && typeof v === 'object' ? (v.LookupValue ?? v.Title ?? '') : (v ?? ''));
const toArrVal = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : String(v).split(/;#|\r?\n/)).map(nameOfVal).filter(Boolean);

async function openRequest(req) {
  // อ่านคำขอใบนี้สดอีกครั้ง ถ้ามีคนกดอนุมัติจากอีเมล/Teams ไปแล้ว จะไม่ขึ้นปุ่มให้กดซ้ำ
  try {
    const fresh = await get('requests', req.id);
    if (fresh) req = { ...req, ...fresh, FormCode: formCodeOf({ ...req, ...fresh }) };
  } catch (e) { /* อ่านไม่ได้ ใช้ข้อมูลเดิม */ }
  // เปิดคำขอของตัวเองแล้ว ถือว่าอ่านความเคลื่อนไหวล่าสุดแล้ว ตัวเลขเตือนลดลงทันที
  if (String(req.RequesterEmail || '').toLowerCase() === String(state.user?.email || '').toLowerCase()) {
    markSeen(req);
    document.querySelectorAll(`.rq-row[data-open="${req.id}"]`).forEach((row) => {
      row.classList.remove('unread');
      row.querySelector('.rq-new-flag')?.remove();
    });
  }
  // ผู้อนุมัติจริงของคำขอนี้ (ตามผู้ยื่น/โครงการ/เงื่อนไข) — เปิดจากลิงก์ตรงอาจยังไม่ได้คำนวณไว้
  const steps = req._steps || await loadResolved((stepCache[req.FormCode] || await stepsOf(req.FormCode).catch(() => [])).map((x) => ({ ...x })), req);
  // ลำดับปัจจุบันอนุมัติผ่านแล้วแต่คำขอไม่เลื่อน (เช่น บันทึกสะดุดกลางทาง) → เลื่อนไปลำดับถัดไปให้เลยตอนเปิด
  // ไม่ต้องรอแอดมินกด ↻ · ผู้อนุมัติลำดับถัดไปจะได้ปุ่มอนุมัติทันที
  if (String(req.Status || '').trim() === 'รออนุมัติ') {
    const { stalledAdvance } = await import('../services/requests.js');
    const adv = await stalledAdvance(req, steps).catch(() => null);
    if (adv) {
      try {
        const { update } = await import('../services/data.js');
        await update('requests', req.id, adv.fields);
        req = { ...req, ...adv.fields };
        const { toast } = await import('../components/toast.js');
        toast(adv.step ? `ลำดับก่อนหน้าอนุมัติแล้ว — ระบบเลื่อนไปลำดับ ${adv.step} ให้แล้ว` : 'ทุกลำดับอนุมัติครบแล้ว — ปิดคำขอเป็น "อนุมัติแล้ว"');
      } catch (e) { /* บันทึกไม่ได้ ยังแสดงป้ายเตือนให้แอดมินกด ↻ ได้เหมือนเดิม */ }
    }
  }
  const role = roleOnRequest(req, steps, meIds);
  const log = parseLog(req.ApprovalLog);
  const cur = +req.CurrentStep || 1;

  let data = {};
  try { data = JSON.parse(req.FormData || '{}'); } catch (e) { /* ข้อมูลเสีย */ }
  const code = formCodeOf(req);
  const fields = await formFieldsOf(code);
  const catalog = await list('formCatalog').catch(() => []);
  const movedNote = await movedNoteFor(data);   // ผู้ยื่น/ผู้อนุมัติที่ย้ายออกจากโครงการนี้แล้ว

  const answerRows = (isSolar(code) ? solarEntries(data, fields) : Object.entries(data))
    .filter(([k]) => !k.startsWith('_'))      // ค่าภายใน เช่นลายเซ็นผู้ยื่น
    .filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => {
      if (v && v.__html) return v.__html;     // ตารางที่จัดรูปไว้แล้ว (ราคา/งวดชำระของใบจองโซลาร์)
      const f = fields.find((x) => x.FieldKey === k);
      const label = (f ? f.Title : null) || standardLabel(k) || SYSTEM_LABEL[k] || k;
      // เวลาคืนรถ: แสดงทั้งวันและเวลา
      if (k === 'car_returned_at') return `<div class="rq-ans"><span>${esc(label)}</span><b>${esc(thaiDateTime(v))}</b></div>`;
      if (f && f.FieldType === 'lineitems' && Array.isArray(v)) {
        const cols = String(f.Options || '').split('\n').filter((x) => x.trim()).map((x) => x.split('|'));
        // ตัวเลข/เงิน ชิดขวาไม่ตัดบรรทัด · วันที่ไม่ตัดบรรทัด · ข้อความ (คำอธิบาย/สถานที่) ได้พื้นที่กว้างสุด
        const cls = (c) => {
          const t = String(c[2] || 'text').trim();
          if (/^(number|money)$/.test(t)) return 'r';
          if (/date/.test(t) || /วันที่/.test(c[1] || '')) return 'nw';
          return /^(text|textarea)$/.test(t) ? 'li-txt' : '';
        };
        return `<div class="rq-ans rq-ans-table"><span>${esc(label)}</span>
          <div class="li-view-wrap"><table class="li-view"><tr>${cols.map((c) => `<th class="${cls(c)}">${esc(c[1] || c[0])}</th>`).join('')}</tr>
          ${v.map((row) => `<tr>${cols.map((c) => `<td class="${cls(c)}">${esc(row[c[0].trim()] ?? '')}</td>`).join('')}</tr>`).join('')}
          </table></div></div>`;
      }
      const isDate = (f && f.FieldType === 'date') || k === 'std_date' || k === 'pr_date' || k === IF.okFrom || k === IF.okTo
        || /Date$/.test(k) || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v));
      // ไฟล์แนบ: กดเปิดได้ (รูปภาพโชว์ตัวอย่างด้วย)
      if (Array.isArray(v) && v.some((x) => x && typeof x === 'object' && x.url)) {
        return `<div class="rq-ans rq-ans-files"><span>${esc(label)}</span><div class="rq-files">${v.map((x) => {
          const name = (x && (x.name || x.Title)) || 'ไฟล์แนบ';
          if (!x || !x.url || x.url === '#') return `<b>${esc(name)}</b>`;
          const img = /^(JPG|JPEG|PNG|GIF|WEBP)$/i.test(x.kind || '') || /\.(jpe?g|png|gif|webp)$/i.test(name);
          return `<a class="rq-file" href="${esc(x.url)}" target="_blank" rel="noopener" title="เปิดไฟล์">
            ${img ? `<img data-photo="${esc(x.url)}" alt="${esc(name)}" loading="lazy">` : '<span>📄</span>'}
            <b>${esc(name)}</b></a>`;
        }).join('')}</div></div>`;
      }
      const val = Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? (x.name || x.Title || '') : x)).join(', ')
        : isDate ? thaiDateShort(v) : v;
      // ชื่อบุคลากร (ผู้ยื่น / ช่องเลือกบุคลากร) → ชี้หรือคลิกแล้วเห็นการ์ดบุคลากร
      if (k === 'std_emp_name' || (f && f.FieldType === 'person')) return `<div class="rq-ans"><span>${esc(label)}</span><b>${personRefs(val)}</b></div>`;
      return `<div class="rq-ans"><span>${esc(label)}</span><b>${esc(val)}</b></div>`;
    }).join('');

  // เวลาที่ใช้ในแต่ละครั้งที่อนุมัติ นับจากเวลายื่นหรือจากการดำเนินการครั้งก่อน
  const sortedActs = [...log].filter((l) => l.at).sort((a, b) => new Date(a.at) - new Date(b.at));
  const tookMap = new Map();
  let prevAt = new Date(req.SubmittedDate);
  sortedActs.forEach((l) => {
    const at = new Date(l.at);
    if (!isNaN(at) && !isNaN(prevAt)) {
      const h = (at - prevAt) / 3600000;
      if (h >= 0) tookMap.set(l.at + '|' + l.by, h);
    }
    prevAt = at;
  });
  const took = (h) => (h == null ? ''
    : h < 1 ? `ใช้เวลา ${Math.max(1, Math.round(h * 60))} นาที`
      : h < 24 ? `ใช้เวลา ${h.toFixed(1)} ชม.`
        : `ใช้เวลา ${(h / 24).toFixed(1)} วัน`);

  // สถานะของแต่ละลำดับนับเฉพาะรอบล่าสุด (หลังการยื่นใหม่ครั้งล่าสุด) ส่วนประวัติยังแสดงครบ
  const lastRound = log.map((l) => l.action).lastIndexOf('ยื่นใหม่');
  // ค้างที่ลำดับที่ไม่มีในเส้นทางของคำขอนี้ (ไม่มีใครต้องอนุมัติ แต่สถานะยังรออนุมัติ)
  const orphan = req.Status === 'รออนุมัติ' && steps.length && !steps.some((s) => +s.StepOrder === cur)
    ? `<div class="tl-people tl-stuck">⚠ คำขอค้างอยู่ที่ลำดับ ${cur} ซึ่งไม่อยู่ในเส้นทางอนุมัติของคำขอนี้แล้ว (อาจแก้เส้นทางหลังยื่น หรือไม่เข้าเงื่อนไข) จึงไม่มีผู้อนุมัติ — แจ้งแอดมินกด ↻ ส่งแจ้งอนุมัติใหม่ ระบบจะเลื่อนไปลำดับถัดไป หรือปิดเป็น "อนุมัติแล้ว" ถ้าครบทุกลำดับแล้ว</div>` : '';
  const timeline = steps.map((s) => {
    const n = +s.StepOrder;
    const acts = log.filter((l) => l.step === n);
    const now = log.slice(lastRound + 1).filter((l) => l.step === n);
    const rejected = now.find((l) => l.action === 'ไม่อนุมัติ');
    const sentBack = now.find((l) => l.action === 'ส่งกลับแก้ไข');
    const approved = now.filter((l) => l.action === 'อนุมัติ' || l.action === 'ข้าม'
      || (l.action === PURCHASE_ACTION && String(l.note || '').startsWith(PURCHASE_DONE)));
    const cancelled = now.find((l) => l.action === PURCHASE_ACTION && String(l.note || '').startsWith(PURCHASE_CANCEL));
    // ลำดับปัจจุบันที่ต้องอนุมัติครบทุกคน: มีคนอนุมัติบางส่วนแล้วยังไม่ถือว่าผ่าน
    const prog = stepProgress(s, log);
    const partial = n === cur && req.Status === 'รออนุมัติ' && prog.all && !prog.done && prog.approvedBy.length;
    const st = rejected || cancelled ? 'bad' : sentBack ? 'back' : partial ? 'now' : approved.length ? 'ok' : n === cur ? 'now' : 'wait';
    return `<div class="tl-step tl-${st}">
      <div class="tl-dot"></div>
      <div class="tl-body">
        <div class="tl-name">${esc(s.StepName || 'ลำดับ ' + n)}</div>
        ${(() => {
          const who = (Array.isArray(s._resolved) ? s._resolved
            : (Array.isArray(s.Approvers) ? s.Approvers : [s.Approvers])).filter(Boolean).map((x) => String(x).trim());
          if (!who.length) {
            return `<div class="tl-people"><span class="dim">${s.Optional === true || s.Optional === 'Yes' || s.Optional === 'ใช่'
              ? '— ไม่มีผู้อนุมัติ · ข้ามขั้นนี้อัตโนมัติ —' : '— หาผู้อนุมัติไม่พบ —'}</span></div>`;
          }
          // แสดงรายชื่อผู้มีสิทธิ์อนุมัติของขั้นที่ยังไม่มีคนกด · ยกเว้นขั้นผู้ทบทวน (รายชื่อยาวทั้งฝ่าย)
          const names = !acts.length && !HIDE_NAMES_STEP.test(String(s.StepName || ''))
            ? `<div class="tl-people">${personRefs(who.join(', '))}</div>` : '';
          if (!who.some((x) => meIds.includes(x)) || now.some((a) => (a.byList || [String(a.by).trim()]).some((x) => meIds.includes(x)))
            || req.Status !== 'รออนุมัติ') return names;
          return names + (n === cur ? '<div class="tl-people tl-me">ถึงคิวคุณแล้ว</div>'
            : n > cur ? '<div class="tl-people tl-me tl-later">คุณเป็นผู้อนุมัติขั้นนี้ · รอลำดับก่อนหน้าอนุมัติก่อน</div>' : '');
        })()}
        ${partial ? `<div class="tl-people tl-partial">ต้องอนุมัติครบทุกคน · อนุมัติแล้ว ${prog.approvedBy.length}/${prog.need.length} คน · รออีก ${prog.left.length} คน</div>` : ''}
        ${n === cur && req.Status === 'รออนุมัติ' && prog.done ? '<div class="tl-people tl-stuck">⚠ ลำดับนี้อนุมัติแล้ว แต่ระบบยังไม่เลื่อนไปลำดับถัดไป — แจ้งแอดมินกด ↻ ส่งแจ้งอนุมัติใหม่</div>' : ''}
        ${st === 'now' && req.Status === 'รออนุมัติ' ? (() => {
          const base = sortedActs.length ? new Date(sortedActs[sortedActs.length - 1].at) : new Date(req.SubmittedDate);
          const h = (Date.now() - base) / 3600000;
          return isNaN(h) ? '' : `<div class="tl-waiting">⏳ รออยู่ ${
            h < 24 ? `${h.toFixed(1)} ชม.` : `${(h / 24).toFixed(1)} วัน`}</div>`;
        })() : ''}
        ${acts.map((a) => `<div class="tl-act ${a.action === 'ไม่อนุมัติ' ? 'bad' : a.action === 'ส่งกลับแก้ไข' ? 'back' : a.action === 'ข้าม' ? 'skip' : a.action === PURCHASE_ACTION ? 'buy' : 'ok'}">
          <b>${esc(a.action)}</b> · ${personRefs(a.by)}${isPR(req.FormCode) && a.action === 'อนุมัติ' && !a.sig
            ? ' <span class="tl-nosig" title="อนุมัติจากการ์ด Teams/อีเมล จึงไม่มีลายเซ็นในขั้นนี้">⚠ ไม่มีลายเซ็น</span>' : ''}<br><span class="tl-when">${esc(thaiDateTime(a.at))}${
            tookMap.has(a.at + '|' + a.by) ? ` · ${esc(took(tookMap.get(a.at + '|' + a.by)))}` : ''}</span>
          ${a.note ? (a.action === PURCHASE_ACTION || (a.action === 'ข้าม' && /จัดซื้อ/.test(a.note))
            ? `<div class="tl-note tl-note-buy"><span class="tl-note-h">${trackFor(req) ? `${trackFor(req).icon} ${trackFor(req).label}` : '📦 สถานะจัดซื้อ'}</span>${esc(a.note)}</div>`
            : `<div class="tl-note"><span class="tl-note-h">💬 ความเห็นผู้อนุมัติ</span>${esc(a.note)}</div>`) : ''}${movedNote(a.by, a.at)}</div>`).join('')}
      </div></div>`;
  }).join('') + carTimeline(log);

  role.carPlates = isCarRequest(req) ? await carPlates() : [];
  openModal({
    title: `${req.Title} · ${req.FormName || ''}`,   // openModal escape ให้เองแล้ว
    wide: 'xl',      // กว้างพิเศษ: ตารางรายการ (เช่น รายการเดินทาง) ไม่ถูกบีบ
    body: `
      <div class="rq-detail">
        <div class="rq-detail-head">
          ${statusPill(req.Status)}
          <span class="dim">ยื่นโดย ${personRef(req.RequesterName)} · ยื่นเมื่อ ${esc(thaiDateTime(req.SubmittedDate))}</span>
          ${movedNote(req.RequesterName, req.SubmittedDate)}
          ${isPR(req.FormCode) && prValues(req).pr_no ? `<span class="rq-prline">PR No. <b>${esc(prValues(req).pr_no)}</b>${
            prValues(req).pr_date ? ` · ออก ${esc(thaiNumDate(prValues(req).pr_date))}` : ''}</span>` : ''}
          ${isCarRequest(req) ? carLine(req) : ''}
        </div>

        <div class="rq-cols">
          <div class="rq-answers">
            <h4>ข้อมูลคำขอ</h4>
            ${answerRows || '<div class="dim">ไม่มีข้อมูล</div>'}
          </div>
          <div class="rq-timeline">
            <h4>เส้นทางอนุมัติ</h4>
            ${timeline || noRouteBox(req.FormCode)}${orphan}
          </div>
        </div>

        ${renderSlip(slipOf(req), canReslip(req, steps), log)}

        ${role.canActNow ? actionBox(req, role) : role.waiting
          ? '<div class="rq-wait">👁 ดูได้อย่างเดียว · ยังไม่ถึงคิวของคุณ — ระบบจะแจ้งเตือนอีกครั้งเมื่อถึงคิว</div>'
          : (state.isViewer && !state.isAdmin && !role.isInvolved && req.Status === 'รออนุมัติ'
            ? '<div class="rq-wait">👁 ดูได้อย่างเดียว (ผู้บริหาร) · คุณไม่ได้อยู่ในเส้นทางอนุมัติของคำขอนี้</div>'
            : (!state.isAdmin && !role.isInvolved && watchesForm(watchForms, req.FormCode)
              ? '<div class="rq-wait">👁 ดูได้อย่างเดียว · คุณมีสิทธิ์ติดตามคำขอของแบบฟอร์มนี้ แต่ไม่ได้อยู่ในเส้นทางอนุมัติ — อนุมัติ/แก้ไขไม่ได้</div>' : ''))}

        ${trackBox(req, role)}
        ${requesterActions(req, log)}
        ${isCarRequest(req) ? carManageBox(req, role) : ''}
        ${state.isAdmin && req.Status === 'รออนุมัติ' ? `<div class="rq-owner-act">
          <span>แอดมิน: สถานะแจ้งอนุมัติอัตโนมัติ = <b>${esc(req.PAState || 'ยังไม่ตั้ง')}</b>
          · กดเพื่อคำนวณผู้อนุมัติใหม่และส่งการ์ดลำดับปัจจุบันอีกครั้ง</span>
          <span class="rq-owner-btns"><button class="btn-mini" data-reqresend="${req.id}">↻ ส่งแจ้งอนุมัติใหม่</button></span>
        </div>` : ''}

        <div class="rq-export-row">
          ${isSolar(code) ? `<button class="btn-mini sb-exp sales" data-solardoc="sales">⬇ ส่งออก (Sales)</button>
          <button class="btn-mini sb-exp cust" data-solardoc="customer">⬇ ส่งออก (ลูกค้า)</button>`
          : `<button class="btn-mini" data-exportreq="${req.id}">⬇ ส่งออกเป็นเอกสาร (PDF)</button>`}
          ${slipOf(req) ? '<button class="btn-mini rq-slip-btn" data-viewslip="1">🧾 ดูหลักฐานการโอนเงิน</button>' : ''}
        </div>
      </div>`,
  });
  // รูปใน SharePoint (ไฟล์แนบ / สลิป) ต้องแนบ token จึงโหลดได้
  import('../services/photos.js').then((m) => m.hydratePhotos(document.getElementById('overlay-root')));
  const formRow = catalog.find((c) => String(c.FormCode || '').trim() === code) || { FormCode: code, Title: req.FormName };
  // ใบยืม-คืน / ใบโอนย้าย: ส่งออกเป็นแบบฟอร์มต้นฉบับ ISO (PDF + Excel) · ฟอร์มอื่นใช้เอกสารของระบบ
  onClick('exportreq', () => (hasEqXlsx(req)
    ? openEqDoc(req, { steps, log: parseLog(req.ApprovalLog), title: `ส่งออกเอกสาร — ${req.Title}` }).catch((e) => alert('เตรียมเอกสารไม่สำเร็จ — ' + e.message))
    : exportRequest(req, steps, answerRows, { fields: withStandard(fields, formRow), data, formRow })));
  onClick('viewslip', () => viewSlip(slipOf(req), req, canReslip(req, steps) ? () => replaceSlip(req, formRow) : null));
  onClick('reslip', () => { if (canReslip(req, steps)) replaceSlip(req, formRow); });
  // ใบจองโซลาร์: เอกสารฉบับฝ่ายขาย / ฉบับลูกค้า (A4 หน้าเดียว)
  onClick('solardoc', async (kind) => {
    const [{ openSolarDoc }, { loadSolarPrices }] = await Promise.all([import('../templates/solar-doc.js'), import('../services/solar.js')]);
    openSolarDoc(kind, data, { prices: await loadSolarPrices() });
  });

  if (role.canActNow) { bindActions(req, steps, role, formRow); watchOthers(req); }
  bindTrack(req, steps, role);

  onClick('reqcancel', async () => {
    if (!confirm('ยกเลิกคำขอนี้ใช่หรือไม่ · การยกเลิกถาวร')) return;
    try {
      const { update } = await import('../services/data.js');
      await update('requests', req.id, { Status: 'ยกเลิก', PAState: 'DONE' });
      closeModal();
      const { render: rr } = await import('../core/render.js'); rr();
    } catch (e) { alert('ยกเลิกไม่สำเร็จ — ' + e.message); }
  });

  // จองรถ: คืนรถ / เปลี่ยนรถ / ยกเลิกการจอง
  if (isCarRequest(req)) {
    bindPlatePicker('car-plate');
    const meName = () => state.user?.name || '';
    const after = async () => { closeModal(); const { render: rr } = await import('../core/render.js'); rr(); };
    const carErr = (m) => { const e = $('#car-err'); if (e) { e.textContent = m; e.hidden = !m; } else if (m) alert(m); };
    onClick('carreturn', async (_, btn) => {
      if (!confirm('ยืนยันคืนรถ? ระบบจะบันทึกเวลาคืนเป็นตอนนี้ และปิดคำขอ')) return;
      btn.disabled = true;
      try { await returnCar(req, meName(), ($('#car-ret-note') || {}).value || ''); await after(); }
      catch (e) { btn.disabled = false; alert('คืนรถไม่สำเร็จ — ' + e.message); }
    });
    onClick('carplate', async (_, btn) => {
      const plate = pickedPlate('car-plate');
      if (!plate) { carErr('กรุณาเลือกทะเบียนรถ'); return; }
      if (plate === carData(req).car_plate) { carErr(`ใช้รถ ${plate} อยู่แล้ว`); return; }
      const clash = await plateClash(req, plate);
      if (clash.length && !confirm(`รถ ${plate} ถูกจองช่วงเวลาทับกันอยู่แล้ว\n\n${clash.map((b) => `• ${spanText(b)} ${b.by} (${b.req.Title})`).join('\n')}\n\nยืนยันเปลี่ยนเป็นรถคันนี้หรือไม่`)) return;
      btn.disabled = true;
      try { await changePlate(req, meName(), plate, ($('#car-mg-note') || {}).value || ''); await after(); }
      catch (e) { btn.disabled = false; carErr('บันทึกไม่สำเร็จ — ' + e.message); }
    });
    onClick('carcancel', async (_, btn) => {
      const why = (($('#car-mg-note') || {}).value || '').trim();
      if (!why) { carErr('กรุณาพิมพ์เหตุผลก่อนยกเลิกการจอง'); $('#car-mg-note').focus(); return; }
      if (!confirm(`ยืนยันยกเลิกการจองรถ ${req.Title}?\n\nเหตุผล: ${why}`)) return;
      btn.disabled = true;
      try { await cancelCar(req, meName(), why); await after(); }
      catch (e) { btn.disabled = false; carErr('ยกเลิกไม่สำเร็จ — ' + e.message); }
    });
  }

  onClick('reqresend', async () => {
    try {
      const { update } = await import('../services/data.js');
      // ลำดับปัจจุบันผ่านครบแล้วแต่ไม่ได้เลื่อน → เลื่อนไปลำดับถัดไปก่อน
      const { stalledAdvance } = await import('../services/requests.js');
      const adv = await stalledAdvance(req, steps).catch(() => null);
      if (adv) {
        await update('requests', req.id, adv.fields);
        alert(adv.step ? `เลื่อนไปลำดับ ${adv.step} แล้ว · ส่งแจ้งผู้อนุมัติ: ${adv.fields.CurrentApprovers || '(ไม่พบอีเมล)'}`
          : 'ลำดับสุดท้ายอนุมัติครบแล้ว → ปิดคำขอเป็น "อนุมัติแล้ว"');
        setState({});
        return;
      }
      const { route, missing } = await buildRoute(req);
      let f = flowFieldsFor(route, +req.CurrentStep || (route[0] && route[0].step) || 1);
      // ลำดับปัจจุบันไม่อยู่ในเส้นทางแล้ว (ไม่บังคับ/ไม่เข้าเงื่อนไข) → เลื่อนไปลำดับถัดไปที่มีผู้อนุมัติ
      let why = '';
      if (f.PAState === 'NOAPPROVER') {
        const { diagnoseRoute } = await import('../services/requests.js');
        const d = await diagnoseRoute(req).catch(() => null);
        if (d && d.ok) f = d.fields;
        else if (d) why = d.reason;
      }
      await update('requests', req.id, f);
      alert(String(f.PAState).startsWith('PENDING')
        ? 'ส่งแจ้งแล้ว ผู้อนุมัติ: ' + f.CurrentApprovers
        : 'ยังส่งไม่ได้ — ไม่พบอีเมลผู้อนุมัติของลำดับนี้'
          + (why ? '\nสาเหตุ: ' + why : '')
          + (missing.length ? '\nชื่อที่ไม่มีอีเมล/ไม่พบ: ' + missing.join(', ') : '')
          + '\nตรวจช่อง Manager และ Email ในทะเบียนบุคลากร หรือช่อง Approvers ใน ApprovalMatrix');
      setState({});
    } catch (e) { alert('ส่งไม่สำเร็จ: ' + e.message); }
  });

  onClick('reqedit', async () => {
    // เปิดฟอร์มกรอกใหม่พร้อมข้อมูลเดิม แล้วให้แก้แล้วส่งใหม่
    closeModal();
    location.hash = `#/form/${req.FormCode}?edit=${req.id}`;
  });
}

/**
 * ใบจองโซลาร์: เรียงตามลำดับช่องในฟอร์ม · ขนาดระบบแสดงค่าจริงช่องเดียว · ยอดเงินมีจุลภาค
 * รายการราคา (q_lines) และงวดชำระ (q_schedule) แสดงเป็นตาราง ไม่ใช่ข้อความดิบ
 */
function solarEntries(data, fields) {
  const d = { ...data };
  const money = (n) => (Number(n) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const kwp = d.size_kwp || (d.size === 'other' ? d.size_other : d.size);
  if (kwp) d.size = kwp;
  delete d.size_kwp; delete d.size_other;
  delete d.pct_2; delete d.pct_3; delete d.pct_4;   // % อยู่ในตารางงวดชำระแล้ว
  if (d.q_date && d.std_date) delete d.std_date;   // วันที่ระบบซ้ำกับวันที่ใบจอง
  const lines = Array.isArray(d.q_lines) ? d.q_lines : [];
  const sched = Array.isArray(d.q_schedule) ? d.q_schedule : [];
  delete d.q_lines; delete d.q_schedule;
  fields.filter((f) => f.FieldType === 'currency' && d[f.FieldKey] !== '' && d[f.FieldKey] != null && !isNaN(+d[f.FieldKey]))
    .forEach((f) => { d[f.FieldKey] = money(d[f.FieldKey]); });
  const order = new Map(fields.map((f, i) => [f.FieldKey, i]));
  const entries = Object.entries(d).sort(([a], [b]) => (order.has(a) ? order.get(a) : 999) - (order.has(b) ? order.get(b) : 999));
  const table = (label, head, rows) => ({ __html: `<div class="rq-ans rq-ans-table"><span>${esc(label)}</span>
    <table class="li-view"><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.join('')}</table></div>` });
  const extra = [];
  if (lines.length) {
    extra.push(['q_lines', table('รายการราคา', ['รายการ', 'จำนวนเงิน (บาท)'],
      lines.map((l) => `<tr><td>${esc(l.label || '')}</td><td class="r">${money(l.amount)}</td></tr>`))]);
  }
  if (sched.length) {
    extra.push(['q_schedule', table('งวดการชำระเงิน', ['งวด', 'รายละเอียด', '%', 'จำนวนเงิน (บาท)'],
      sched.map((x) => `<tr><td>${esc(x.no)}</td><td>${esc((SCHEDULE.find((y) => +y.no === +x.no) || {}).text || '')}</td>
        <td>${x.pct == null ? '-' : esc(x.pct) + '%'}</td><td class="r">${money(x.amount)}</td></tr>`))]);
  }
  // ตารางวางต่อจากยอดรวมทั้งสิ้น
  const at = entries.findIndex(([k]) => k === 'q_total');
  entries.splice(at < 0 ? entries.length : at + 1, 0, ...extra);
  return entries;
}

/** บันทึกการแก้ไขหลักฐานการโอนเงิน (แทนสลิปเดิม) */
const RESLIP_ACTION = 'แก้ไขหลักฐานการโอนเงิน';

/**
 * ใครแก้ไข/อัปโหลดสลิปใหม่ได้ (กรณีแนบสลิปผิด):
 *   ผู้อนุมัติในลำดับฝ่ายการเงินของคำขอนี้ (ชื่อลำดับมีคำว่า "การเงิน" เช่น เจ้าหน้าที่การเงิน รับทราบ/จัดเตรียมเอกสาร ·
 *   ผู้จัดการแผนกการเงิน รับทราบ/โอนเงิน) และผู้ดูแลระบบ
 */
function canReslip(req, steps) {
  if (!slipOf(req)) return false;
  if (state.isAdmin) return true;
  const ids = meIds.map((x) => String(x).trim().toLowerCase());
  return steps.filter((s) => /การเงิน/.test(String(s.StepName || ''))).some((s) =>
    (s._resolved || String(s.Approvers || '').split(/[,;\n]/)).some((a) => ids.includes(String(a).trim().toLowerCase())));
}

function renderSlip(s, canEdit = false, log = []) {
  if (!s || !s.url) return '';
  const img = /^(JPG|JPEG|PNG|GIF|WEBP)$/.test(s.kind);
  const last = log.filter((l) => l.action === RESLIP_ACTION).slice(-1)[0];
  return `<div class="rq-slip"><h4>หลักฐานการโอนเงิน</h4>
    ${img ? `<button type="button" class="rq-slip-thumb" data-viewslip="1" title="กดเพื่อดูรูปขนาดใหญ่"><img data-photo="${esc(s.url)}" alt="สลิป"><span>🔍 กดเพื่อขยาย</span></button>`
      : `<a class="doc-file" href="${esc(s.url)}" target="_blank" rel="noopener">📄 ${esc(s.name)}</a>`}
    ${last ? `<div class="dim rq-slip-edited">แก้ไขล่าสุดโดย ${esc(last.by || '-')} · ${esc(thaiDateShort(last.at))}</div>` : ''}
    ${canEdit ? '<button type="button" class="btn-mini rq-reslip" data-reslip="1" title="กรณีแนบสลิปผิด · สลิปเดิมยังอยู่ในประวัติ">✏️ แก้ไข / อัปโหลดสลิปใหม่</button>' : ''}</div>`;
}

/** อัปโหลดสลิปใหม่แทนสลิปเดิม · ไม่เปลี่ยนสถานะคำขอ · บันทึกในประวัติ (สลิปเดิมยังดูได้จากประวัติ) */
async function replaceSlip(req, formRow) {
  const old = slipOf(req);
  const { pickSlip } = await import('../components/slip-dialog.js');
  const slip = await pickSlip({ folder: formFolder(formRow, 'สลิปโอนเงิน'), title: 'แก้ไข / อัปโหลดสลิปใหม่ (แทนสลิปเดิม)',
    intro: 'กรณีแนบสลิปผิด — แนบหลักฐานการโอนเงินที่ถูกต้อง · สถานะคำขอไม่เปลี่ยน · สลิปเดิมยังดูได้ในประวัติการอนุมัติ',
    okText: '✓ บันทึกสลิปใหม่', cancelAsk: 'ยกเลิกการแก้ไขสลิป? (สลิปเดิมยังอยู่)' });
  if (!slip) return;
  const { toast } = await import('../components/toast.js');
  try {
    const fresh = (await list('requests', { fresh: true }).catch(() => [])).find((r) => String(r.id) === String(req.id)) || req;
    const lg = parseLog(fresh.ApprovalLog);
    const at = lg.filter((l) => l.slip && l.slip.url).slice(-1)[0];
    const meta = { name: slip.name, url: slip.url, kind: slip.kind, sizeText: slip.sizeText };
    lg.push({ step: at ? at.step : (+fresh.CurrentStep || 1), action: RESLIP_ACTION, by: me,
      note: `อัปโหลดสลิปใหม่แทนฉบับเดิม${old && old.name ? ` (${old.name})` : ''}`, at: new Date().toISOString(), slip: meta });
    const { update } = await import('../services/data.js');
    await update('requests', req.id, { PaymentSlip: JSON.stringify(slip), ApprovalLog: JSON.stringify(lg) });
    toast('✓ บันทึกสลิปใหม่แล้ว');
    // แจ้งผู้ยื่นทาง Teams อีกครั้งพร้อมสลิปใหม่ (ถ้าต้องการ)
    if (confirm(`แจ้ง ${req.RequesterName || 'ผู้ยื่น'} ทาง Teams พร้อมสลิปใหม่ด้วยหรือไม่?`)) {
      try {
        const teams = await import('../services/teams-notify.js');
        const r = await teams.notifySlipPaid({ req: fresh, slip, by: me, note: 'แก้ไขหลักฐานการโอนเงิน (แทนฉบับก่อนหน้า)', token: await teams.teamsToken() });
        if (r && r.sent) toast(`✓ แจ้ง ${req.RequesterName || 'ผู้ยื่น'} ทาง Teams แล้ว`);
      } catch (e) { toast(`บันทึกสลิปแล้ว แต่แจ้งทาง Teams ไม่สำเร็จ — ${e.message}`, 'bad'); }
    }
    const now = (await list('requests', { fresh: true }).catch(() => [])).find((r) => String(r.id) === String(req.id));
    if (now) openRequest({ ...req, ...now, FormCode: formCodeOf({ ...req, ...now }) });
  } catch (e) {
    alert('บันทึกสลิปใหม่ไม่สำเร็จ — ' + e.message);
  }
}

/**
 * หน้าต่างดูสลิปโอนเงิน (รูปเดียวกับที่ส่งแจ้งผู้ยื่นทาง Teams) · PDF เปิดในแท็บใหม่
 * รูปเต็มความกว้างหน้าต่าง · ชี้เมาส์ = แว่นขยาย · กดที่รูป / ปุ่ม 🔍 = สลับขนาดจริง (เลื่อนดูได้)
 */
async function viewSlip(s, req, onReslip = null) {
  if (!s || !s.url) return;
  const img = /^(JPG|JPEG|PNG|GIF|WEBP|HEIC)$/i.test(s.kind || '');
  if (!img) { window.open(s.url, '_blank', 'noopener'); return; }
  const layer = document.createElement('div');
  layer.className = 'eta-mask slip-view';
  layer.innerHTML = `<div class="eta-box slip-view-box" role="dialog" aria-modal="true" aria-label="หลักฐานการโอนเงิน">
      <div class="eta-head">🧾 หลักฐานการโอนเงิน · ${esc(req.Title || '')}</div>
      <div class="eta-body slip-stage" id="slip-stage">
        <img data-photo="${esc(s.url)}" data-fail="msg" alt="สลิปโอนเงิน" id="slip-img">
        <div class="slip-lens" id="slip-lens" hidden></div>
      </div>
      <div class="eta-foot">
        <span class="dim slip-tip">ชี้เมาส์ที่รูปเพื่อขยาย · กดที่รูปเพื่อดูขนาดจริง</span>
        <button type="button" class="btn-mini" data-zoom>🔍 ขนาดจริง</button>
        <a class="btn-mini" href="${esc(s.url)}" target="_blank" rel="noopener">เปิดไฟล์ต้นฉบับ ↗</a>
        ${onReslip ? '<button type="button" class="btn-mini" data-reslip-view title="กรณีแนบสลิปผิด">✏️ แก้ไข / อัปโหลดสลิปใหม่</button>' : ''}
        <button type="button" class="btn btn-primary" data-x>ปิด</button>
      </div></div>`;
  const stage = layer.querySelector('#slip-stage');
  const pic = layer.querySelector('#slip-img');
  const lens = layer.querySelector('#slip-lens');
  const zoomBtn = layer.querySelector('[data-zoom]');
  const ZOOM = 2.5;
  const toggleZoom = () => {
    const on = stage.classList.toggle('full');
    lens.hidden = true;
    zoomBtn.textContent = on ? '↙ พอดีหน้าต่าง' : '🔍 ขนาดจริง';
  };
  // แว่นขยาย: เฉพาะตอนรูปย่อพอดีหน้าต่าง และอุปกรณ์ที่มีเมาส์
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  pic.addEventListener('mousemove', (e) => {
    if (!fine || stage.classList.contains('full') || !pic.src) return;
    const r = pic.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const x = e.clientX - r.left; const y = e.clientY - r.top;
    const size = lens.offsetWidth || 220;
    lens.hidden = false;
    lens.style.left = `${e.clientX - sr.left + stage.scrollLeft - size / 2}px`;
    lens.style.top = `${e.clientY - sr.top + stage.scrollTop - size / 2}px`;
    lens.style.backgroundImage = `url("${pic.src}")`;
    lens.style.backgroundSize = `${r.width * ZOOM}px ${r.height * ZOOM}px`;
    lens.style.backgroundPosition = `${-(x * ZOOM - size / 2)}px ${-(y * ZOOM - size / 2)}px`;
  });
  pic.addEventListener('mouseleave', () => { lens.hidden = true; });
  pic.addEventListener('click', toggleZoom);
  zoomBtn.addEventListener('click', toggleZoom);
  const close = () => { layer.remove(); removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  layer.addEventListener('click', (e) => { if (e.target === layer || e.target.closest('[data-x]')) close(); });
  const rb = layer.querySelector('[data-reslip-view]');
  if (rb) rb.onclick = () => { close(); onReslip(); };
  addEventListener('keydown', onKey, true);
  document.body.appendChild(layer);
  const { hydratePhotos } = await import('../services/photos.js');
  hydratePhotos(layer);
}

/* ───── สถานะติดตามงาน (เช่น ค่าแรงผู้รับเหมา: Approved / Hold / Re-Check / Send for Approve / Payment) ───── */
/** ใครอัปเดตได้: แอดมิน · คนในเส้นทางอนุมัติของคำขอนี้ (ฝ่ายที่ติดตามฟอร์ม = ดูอย่างเดียว) */
const canTrack = (req, role) => !!trackFor(req)
  && (state.isAdmin || role.isInvolved)
  && !['ยกเลิก', 'ไม่อนุมัติ'].includes(String(req.Status || '').trim());

function trackBox(req, role) {
  if (!canTrack(req, role)) return '';
  const tr = trackFor(req);
  const nowSt = purchaseStatusOf(req);
  return `
    <div class="rq-action rq-purchase rq-trackbox">
      <h4>${tr.icon} อัปเดต${esc(tr.label)}${tr.typeLabel ? ` <span class="dim">(${esc(tr.typeLabel)})</span>` : ''}${nowSt ? ` <span class="rq-pstatus rq-track ${trackTone(tr, nowSt)}">ปัจจุบัน: ${esc(nowSt)}</span>` : ''}</h4>
      <div class="tk-pick" role="radiogroup" aria-label="${esc(tr.label)}">
        ${tr.statuses.map((x) => `<label class="tk-opt ${trackTone(tr, x)}"><input type="radio" name="tk-st" value="${esc(x)}" ${x === nowSt ? 'checked' : ''}> ${esc(x)}</label>`).join('')}
      </div>
      ${tr.dated ? installDates(req, tr) : ''}
      ${tr.eq ? repairEqPicker(req) : ''}
      ${tr.when ? `<label class="rq-note-label" for="tk-when">วันนัด / วันที่ดำเนินการ <span class="dim">(ไม่บังคับ)</span></label>
      <input type="date" id="tk-when" class="tk-when">` : ''}
      <label class="rq-note-label" for="tk-note">${tr.needNote ? 'หมายเหตุ' : 'Note'} <span class="dim">(${tr.needNote
        ? `จำเป็นเมื่อเลือก ${esc(tr.needNote.join(' / '))}` : 'ไม่บังคับ · ใส่ได้ทุกสถานะ'})</span></label>
      <textarea id="tk-note" rows="2" maxlength="500" placeholder="${tr.dated ? 'รายละเอียดเพิ่มเติม เช่น ทีมที่เข้าติดตั้ง · เหตุผลที่เลื่อนวัน · เหตุผลที่ยกเลิก'
        : tr.kind ? 'รายละเอียด เช่น สาเหตุที่พบ · สิ่งที่ซ่อม/เปลี่ยน · ชื่อร้าน/ศูนย์ซ่อม · เหตุผลที่พักงาน'
          : 'รายละเอียดเพิ่มเติม เช่น เหตุผลที่ Hold · สิ่งที่ต้อง Re-Check · วันที่จ่าย'}"></textarea>
      <div class="field-error" id="tk-err" hidden></div>
      <div class="rq-buttons tk-buttons">
        <span class="dim">บันทึกในประวัติของคำขอ${tr.done ? ` · เลือก "${esc(tr.done)}" = ปิดคำขอ (เสร็จสิ้น)` : ''}${tr.cancel ? ` · "${esc(tr.cancel)}" = ปิดคำขอ (ยกเลิก)` : ''}${
          tr.notify ? ` · "${esc(tr.notify)}" = แจ้งผู้แจ้งทาง Teams` : ''}</span>
        <button class="btn btn-primary" id="tk-save">💾 บันทึกสถานะ</button>
      </div>
    </div>`;
}

/** แบบฟอร์มแจ้งซ่อม (เครื่องมือวัด/เครื่องมือช่าง): เลือกรหัสเครื่องมือจากทะเบียน → ปรับสถานะในทะเบียนให้อัตโนมัติ */
function repairEqPicker(req) {
  const cur = String(prValues(req).repair_eq || '').trim();
  return `<label class="rq-note-label" for="tk-eq">เครื่องมือที่ซ่อม (รหัสในทะเบียน) <span class="dim">— สถานะในทะเบียนเครื่องมือเปลี่ยนเป็น ส่งซ่อม / ส่ง Calibration ให้อัตโนมัติ และกลับเป็นพร้อมใช้เมื่อปิดงาน</span></label>
      <input id="tk-eq" list="tk-eq-dl" autocomplete="off" value="${esc(cur)}" placeholder="พิมพ์รหัสหรือชื่อเครื่องมือ เช่น MT-CDMM-019">
      <datalist id="tk-eq-dl"></datalist>`;
}

/** คิวงานติดตั้ง PPE: กำหนดวันติดตั้ง (แสดงเมื่อเลือก อนุมัติ / แก้ไขวันติดตั้ง) */
function installDates(req, tr) {
  const v = prValues(req);
  const ask = { from: localDay(v[IF.dateFrom]), to: localDay(v[IF.dateTo]) || localDay(v[IF.dateFrom]) };
  const ok = { from: localDay(v[IF.okFrom]), to: localDay(v[IF.okTo]) };
  return `<div class="tk-dates" id="tk-dates" hidden data-from="${esc(ask.from)}" data-to="${esc(ask.to)}">
      <div class="dim">ช่วงที่ผู้ยื่นขอ: <b>${esc(ask.from ? thRange(ask.from, ask.to) : '-')}</b>${v[IF.time] ? ` · เวลา ${esc(v[IF.time])} น.` : ''}${
  ok.from ? ` · กำหนดไว้ล่าสุด: <b>${esc(thRange(ok.from, ok.to || ok.from))}</b>` : ''}</div>
      <div class="tk-date-row">
        <label><span>วันเข้าติดตั้ง <b class="req">*</b></span><input type="date" id="tk-from" value="${esc(ok.from || ask.from)}"></label>
        <label><span>ถึงวันที่ <b class="req">*</b></span><input type="date" id="tk-to" value="${esc(ok.to || ask.to)}"></label>
      </div>
      <div class="dim" id="tk-date-hint"></div>
    </div>`;
}

function bindTrack(req, steps, role) {
  const btn = $('#tk-save');
  if (!btn) return;
  const err = $('#tk-err');
  const fail = (m) => { err.textContent = m; err.hidden = false; };
  // คิวงานติดตั้ง: เลือกสถานะที่ต้องกำหนดวัน → แสดงช่องวันที่ · อนุมัติ = ภายในช่วงที่ขอ · แก้ไข = วันใหม่ที่เข้าติดตั้งได้
  const trk = trackFor(req);
  // แจ้งซ่อม (เครื่องมือ): โหลดรายการเครื่องมือจากทะเบียนให้เลือก
  const eqIn = $('#tk-eq');
  if (eqIn) {
    import('../services/equipment.js').then(async ({ equipment, eqCode, eqLabel }) => {
      const rows = await equipment().catch(() => []);
      const dl = $('#tk-eq-dl');
      if (dl) dl.innerHTML = rows.map((e) => `<option value="${esc(eqCode(e))}">${esc(eqLabel(e))}</option>`).join('');
    });
  }
  const dates = $('#tk-dates');
  if (dates && trk && trk.dated) {
    const sync = () => {
      const st = ($('input[name="tk-st"]:checked') || {}).value || '';
      dates.hidden = !trk.dated.includes(st);
      $('#tk-date-hint').textContent = st === INSTALL_STATUS.approve ? 'อนุมัติ: เลือกวันที่อยู่ในช่วงที่ผู้ยื่นขอ'
        : st === INSTALL_STATUS.change ? 'แก้ไขวันติดตั้ง: กำหนดวันที่สามารถเข้าติดตั้งได้ (นอกช่วงที่ขอ)' : '';
    };
    $$('input[name="tk-st"]').forEach((r) => r.addEventListener('change', sync));
    sync();
  }
  btn.onclick = async () => {
    err.hidden = true;
    const st = ($('input[name="tk-st"]:checked') || {}).value || '';
    const text = $('#tk-note').value.trim();
    const cur = purchaseStatusOf(req);
    if (!st) { fail('กรุณาเลือกสถานะ'); return; }
    const tr = trackFor(req);
    // แบบฟอร์มแจ้งซ่อม: สถานะที่ต้องมีเหตุผล · วันนัด · รหัสเครื่องมือ
    if (tr.needNote && tr.needNote.includes(st) && !text) { fail(`กรุณาพิมพ์เหตุผลในช่องหมายเหตุก่อนเลือก "${st}"`); $('#tk-note').focus(); return; }
    const whenIn = $('#tk-when');
    const whenTxt = whenIn && whenIn.value ? `นัด/ดำเนินการ ${thaiDateShort(whenIn.value)}` : '';
    const eqCodeIn = eqIn ? eqIn.value.trim().split(/\s+[·:]\s+/)[0] : '';
    // คิวงานติดตั้ง: ตรวจวันที่ที่กำหนด + คิวชนกับงานอื่น
    let formPatch = null; let when = '';
    if (tr.dated && tr.dated.includes(st)) {
      const a = $('#tk-from').value; const b = $('#tk-to').value || a;
      const ask = { from: dates.dataset.from, to: dates.dataset.to || dates.dataset.from };
      if (!a) { fail('กรุณากำหนดวันเข้าติดตั้ง'); return; }
      if (b < a) { fail('"ถึงวันที่" ต้องไม่ก่อนวันเข้าติดตั้ง'); return; }
      const inside = ask.from && a >= ask.from && b <= ask.to;
      if (st === INSTALL_STATUS.approve && ask.from && !inside) {
        fail(`อนุมัติได้เฉพาะวันที่อยู่ในช่วงที่ขอ (${thRange(ask.from, ask.to)}) — ถ้าต้องเลื่อนไปวันอื่น เลือก "${INSTALL_STATUS.change}"`); return;
      }
      if (st === INSTALL_STATUS.change && inside) {
        fail(`วันที่อยู่ในช่วงที่ขออยู่แล้ว — เลือก "${INSTALL_STATUS.approve}" แทน`); return;
      }
      const hit = await installClashes(req.FormCode, a, b, req.id);
      if (hit.length) { fail(clashText(hit)); return; }
      formPatch = { [IF.okFrom]: a, [IF.okTo]: b };
      when = `วันติดตั้ง ${thRange(a, b)}`;
      const prev = prValues(req);
      if (st === cur && !text && localDay(prev[IF.okFrom]) === a && localDay(prev[IF.okTo]) === b) {
        fail(`สถานะเป็น "${cur}" และวันที่นี้อยู่แล้ว — เลือกสถานะ/วันอื่น หรือพิมพ์ Note`); return;
      }
    } else if (st === cur && !text && !whenTxt && (!eqIn || eqCodeIn === String(prValues(req).repair_eq || '').trim())) {
      fail(`สถานะเป็น "${cur}" อยู่แล้ว — เลือกสถานะอื่น หรือพิมพ์ Note`); return;
    }
    if (tr.eq && eqCodeIn !== String(prValues(req).repair_eq || '').trim()) formPatch = { ...(formPatch || {}), repair_eq: eqCodeIn };
    if (whenTxt) when = [when, whenTxt].filter(Boolean).join(' · ');
    if (tr.cancel && st === tr.cancel && !confirm(`ยืนยัน "${st}"?\n\nคำขอ ${req.Title} จะถูกปิดเป็น "ยกเลิก" และคืนคิวให้คนอื่นจองได้`)) return;
    if (tr.done && st === tr.done && String(req.Status || '').trim() !== 'เสร็จสิ้น' && !confirm(
      `ยืนยัน "${st}"?\n\nคำขอ ${req.Title} จะถูกปิดเป็น "เสร็จสิ้น"${String(req.Status || '').trim() === 'รออนุมัติ' ? '\n⚠ คำขอนี้ยังอนุมัติไม่ครบทุกลำดับ' : ''}`)) return;
    if (tr.kind && tr.cancel && st === tr.cancel && !confirm(`ยืนยัน "${st}"?\n\nคำขอ ${req.Title} จะถูกปิดเป็น "ยกเลิก"`)) return;
    btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
    // แจ้งผู้แจ้งทาง Teams: ขอสิทธิ์ทันทีหลังกด (เผื่อเด้งหน้าต่างขอสิทธิ์ เบราว์เซอร์บล็อกถ้าช้า)
    const teamsP = tr.notify && st === tr.notify
      ? import('../services/teams-notify.js').then((m) => m.teamsToken().then((token) => ({ m, token }))).catch((e) => e) : null;
    try {
      const by = me || state.user?.name || '';
      const saved = await decide(req, steps, { action: PURCHASE_ACTION, by, note: [st, when, text].filter(Boolean).join(' — '), formPatch });
      // แจ้งซ่อม (เครื่องมือวัด/เครื่องมือช่าง): ปรับสถานะเครื่องมือในทะเบียน
      if (tr.eq) {
        const code = eqCodeIn || String(prValues(req).repair_eq || '').trim();
        if (code) {
          const { applyRepairEq } = await import('../services/equipment.js');
          const r = await applyRepairEq(code, st, tr).catch((e2) => ({ error: e2.message }));
          const { toast } = await import('../components/toast.js');
          if (r.missing) toast(`ไม่พบรหัส ${r.missing} ในทะเบียนเครื่องมือ — สถานะงานซ่อมบันทึกแล้ว`, 'bad');
          else if (r.error) toast(`อัปเดตทะเบียนเครื่องมือไม่สำเร็จ — ${r.error}`, 'bad');
          else toast(`ทะเบียนเครื่องมือ ${r.code}: ${r.status}`);
        }
      }
      if (teamsP) {
        const { toast } = await import('../components/toast.js');
        try {
          const t = await teamsP;
          if (t instanceof Error) throw t;
          const html = `<p><b>🔧 ${esc(st)}</b> — คำขอ <b>${esc(req.Title || '')}</b></p>
            <p>${esc(req.SummaryText || req.FormName || '')}<br>อัปเดตโดย: ${esc(by)}${text ? `<br>รายละเอียด: ${esc(text)}` : ''}${whenTxt ? `<br>${esc(whenTxt)}` : ''}</p>
            <p>กรุณาตรวจสอบ/ตรวจรับงาน หากเรียบร้อยแจ้งผู้ซ่อมให้ปิดงานได้</p>`;
          const r = await t.m.notifyRequester({ req, html, token: t.token });
          if (r.sent) toast(`✓ แจ้ง ${req.RequesterName || 'ผู้แจ้ง'} ทาง Teams แล้ว`);
        } catch (e3) { toast(`บันทึกสถานะแล้ว แต่แจ้งทาง Teams ไม่สำเร็จ — ${e3.message}`, 'bad'); }
      }
      // ใบยืม-คืน / ใบโอนย้าย: ปรับผู้ใช้งาน โครงการ และสถานะในทะเบียนเครื่องมือ
      if (eqFormKind(reqCode(req) || req.FormCode)) {
        const eq = await applyEqStatus(saved, st).catch((e2) => ({ error: e2.message, updated: [], missing: [] }));
        const msg = [eq.updated.length ? `อัปเดตทะเบียนเครื่องมือ ${eq.updated.length} รายการ` : '',
          eq.missing.length ? `ไม่พบในทะเบียน: ${eq.missing.join(', ')}` : '', eq.error ? `อัปเดตทะเบียนไม่สำเร็จ: ${eq.error}` : ''].filter(Boolean);
        if (msg.length) alert(msg.join('\n'));
      }
      closeModal();
      const { render: rerender } = await import('../core/render.js');
      rerender();
    } catch (e) {
      btn.disabled = false; btn.textContent = '💾 บันทึกสถานะ';
      fail((e.name === 'AlreadyActedError' ? '⚠ ' : 'บันทึกไม่สำเร็จ — ') + e.message);
    }
  };
}

/** ขั้นฝ่ายจัดซื้อของใบขอสั่งซื้อ: เลือกสถานะงานจัดซื้อแทนปุ่มอนุมัติ · "ส่งของแล้ว" = ปิดคำขอ */
function purchaseBox(req, role) {
  const nowSt = purchaseStatusOf(req);
  const cur = role.actStep || +req.CurrentStep || 1;
  const early = cur !== (+req.CurrentStep || 1);
  const signed = parseLog(req.ApprovalLog).some((l) => l.step === cur && l.action === PURCHASE_ACTION && l.sig);
  const pv = prValues(req);
  return `
    <div class="rq-action rq-purchase">
      <h4>📦 อัปเดตสถานะงานจัดซื้อ${nowSt ? ` <span class="rq-pstatus rq-buy">ปัจจุบัน: ${esc(nowSt)}</span>` : ''}</h4>
      ${early ? '<div class="rq-wait">ตอนนี้รอขั้นที่ไม่บังคับ (เช่น ผู้อำนวยการโครงการ) — ฝ่ายจัดซื้อเริ่มอัปเดตสถานะได้เลย เมื่อบันทึก ระบบจะข้ามขั้นนั้นให้</div>' : ''}
      <div class="rq-prno">
        <div><label class="rq-note-label" for="rq-prno">PR No. <span class="dim">(ระบบออกให้อัตโนมัติตอนยื่น · แก้ได้ · ห้ามซ้ำ)</span></label>
          <input id="rq-prno" type="text" maxlength="40" autocomplete="off" value="${esc(pv.pr_no || '')}" placeholder="เช่น PR2610175"></div>
        <div><label class="rq-note-label" for="rq-prdate">วันที่ออก PR</label>
          <input id="rq-prdate" type="date" value="${esc(String(pv.pr_date || '').slice(0, 10) || todayISO())}"></div>
      </div>
      <label class="rq-note-label" for="rq-pstat">สถานะ</label>
      <select id="rq-pstat" class="rq-pselect">
        ${PURCHASE_STATUSES.map((x) => `<option ${x === (nowSt || '-') ? 'selected' : ''}>${esc(x)}</option>`).join('')}
      </select>
      <label class="rq-note-label" for="rq-note">หมายเหตุ <span class="dim">(ไม่บังคับ เช่น เลขที่ PO / ผู้ขาย)</span></label>
      <textarea id="rq-note" rows="2" placeholder="รายละเอียดเพิ่มเติม"></textarea>
      ${signed ? '' : `<details class="rq-sign" open>
        <summary><b>✍ ลายเซ็นฝ่ายจัดซื้อ</b> <b class="req">*</b>
          <span class="dim">— เซ็นครั้งแรกครั้งเดียว ลงช่องฝ่ายจัดซื้อในใบขอสั่งซื้อ${mySig ? ' · ใช้ลายเซ็นในทะเบียนบุคลากรให้อัตโนมัติ (เซ็นใหม่เพื่อเปลี่ยน)' : ''}</span></summary>
        ${signaturePad('approver', mySig, true)}
      </details>`}
      <div class="field-error" id="rq-err" hidden></div>
      <div class="rq-buttons">
        <span class="dim">เลือก "${PURCHASE_DONE}" = ปิดคำขอ (เสร็จสิ้น) · "${PURCHASE_CANCEL}" = ปิดคำขอ (ยกเลิก)</span>
        <button class="btn btn-primary" id="rq-psave">💾 บันทึกสถานะ</button>
      </div>
    </div>`;
}

/* ───── จองรถยนต์บริษัทฯ ───── */
/** เลือกทะเบียนรถ (รายการจากตั้งค่าระบบ CarPlates) + กรอกเองได้ เผื่อยืมรถฝ่ายอื่น */
function platePicker(plates, cur = '', id = 'rq-plate') {
  const known = plates.includes(cur);
  return `<div class="rq-car-pick">
    <label class="rq-note-label" for="${id}">🚗 ทะเบียนรถที่ให้ใช้ <b class="req">*</b> <span class="dim">— ต้องเลือกก่อนกดอนุมัติ</span></label>
    <div class="rq-car-row">
      <select id="${id}" class="rq-pselect">
        <option value="">— เลือกรถ —</option>
        ${plates.map((p) => `<option ${p === cur ? 'selected' : ''}>${esc(p)}</option>`).join('')}
        <option value="__other" ${cur && !known ? 'selected' : ''}>อื่น ๆ (กรอกทะเบียนเอง เช่น ยืมรถฝ่ายอื่น)</option>
      </select>
      <input id="${id}-other" type="text" placeholder="พิมพ์ทะเบียนรถ เช่น 7 กข 1234 (ฝ่ายขาย)" value="${cur && !known ? esc(cur) : ''}"
        ${cur && !known ? '' : 'hidden'} autocomplete="off">
    </div>
  </div>`;
}
const pickedPlate = (id = 'rq-plate') => {
  const sel = $('#' + id);
  if (!sel) return null;
  return sel.value === '__other' ? ($('#' + id + '-other').value || '').trim() : sel.value.trim();
};
const bindPlatePicker = (id = 'rq-plate') => {
  const sel = $('#' + id); const other = $('#' + id + '-other');
  if (sel && other) sel.onchange = () => { other.hidden = sel.value !== '__other'; if (!other.hidden) other.focus(); };
};

/** หลังอนุมัติ: เปลี่ยนรถ / ยกเลิกการจอง / คืนรถ ต่อท้ายเส้นทางอนุมัติ */
function carTimeline(log) {
  const acts = log.filter((l) => l.step === 999 && ['คืนรถ', 'เปลี่ยนรถ', 'ยกเลิก'].includes(l.action));
  if (!acts.length) return '';
  return `<div class="tl-step tl-ok"><div class="tl-dot"></div><div class="tl-body">
    <div class="tl-name">🚗 การใช้รถ</div>
    ${acts.map((a) => `<div class="tl-act ${a.action === 'ยกเลิก' ? 'bad' : 'buy'}">
      <b>${esc(a.action)}</b> · ${personRefs(a.by)}<br><span class="tl-when">${esc(thaiDateTime(a.at))}</span>
      ${a.note ? `<div class="tl-note tl-note-buy">${esc(a.note)}</div>` : ''}</div>`).join('')}
  </div></div>`;
}

/** บรรทัดสรุปบนหัวรายละเอียดคำขอ: ช่วงเวลา · ทะเบียนรถ · คืนรถ */
function carLine(req) {
  const d = carData(req);
  const sp = spanOf(d);
  const link = mapLink(d[CAR_PLACE]);
  return `<span class="rq-prline rq-carline">🚗 ${sp ? esc(spanText(sp)) : ''}${
    d.car_plate ? ` · ทะเบียน <b>${esc(d.car_plate)}</b>` : ' · <span class="dim">ยังไม่ได้กำหนดรถ</span>'}${
    d.car_returned_at ? ` · <b class="rq-returned">คืนรถแล้ว ${esc(thaiDateTime(d.car_returned_at))}</b>` : ''}${
    link ? ` · <a href="${esc(link)}" target="_blank" rel="noopener">🗺 แผนที่</a>` : ''}</span>`;
}

/**
 * หลังอนุมัติ (ยังไม่คืนรถ):
 *   ผู้ยื่น และผู้อนุมัติในเส้นทาง/แอดมิน → ปุ่มคืนรถ (ผู้ดูแลกดแทนได้เมื่อรถกลับมาแล้ว)
 *   ผู้อนุมัติในเส้นทาง/แอดมิน → เปลี่ยนรถ หรือยกเลิกการจอง ได้ทุกเมื่อ
 */
function carManageBox(req, role) {
  const d = carData(req);
  if (req.Status !== 'อนุมัติแล้ว' || d.car_returned_at) return '';
  const mine = req.RequesterEmail && req.RequesterEmail.toLowerCase() === String(state.user?.email).toLowerCase();
  const manager = role.isInvolved || state.isAdmin;
  if (!mine && !manager) return '';
  return `<div class="rq-action rq-car-box">
    ${mine || manager ? `<div class="rq-car-return">
      <h4>🔑 คืนรถ${mine ? '' : ' <span class="dim">(ผู้ดูแลกดแทนผู้ยื่น)</span>'}</h4>
      <p class="dim">${mine ? 'ใช้งานเสร็จแล้ว กดคืนรถ' : `เมื่อ ${esc(carData(req).car_user || req.RequesterName || 'ผู้ยื่น')} นำรถมาคืนแล้ว กดคืนรถแทนได้`} ระบบบันทึกวันเวลาที่คืนและปิดคำขอ · รถจะว่างให้คนอื่นจองทันที</p>
      <input id="car-ret-note" type="text" placeholder="หมายเหตุ (ไม่บังคับ) เช่น เลขไมล์ / น้ำมันคงเหลือ / จุดจอด" autocomplete="off">
      <div class="rq-buttons"><button class="btn btn-primary" data-carreturn="1">🔑 คืนรถ</button></div>
    </div>` : ''}
    ${manager ? `<div class="rq-car-manage">
      <h4>🚗 จัดการการจองรถ <span class="dim">(ผู้อนุมัติ)</span></h4>
      ${platePicker(role.carPlates || [], d.car_plate, 'car-plate')}
      <input id="car-mg-note" type="text" placeholder="หมายเหตุ / เหตุผล (จำเป็นเมื่อยกเลิก)" autocomplete="off">
      <div class="field-error" id="car-err" hidden></div>
      <div class="rq-buttons">
        <button class="btn-mini danger" data-carcancel="1">✗ ยกเลิกการจอง</button>
        <button class="btn btn-primary" data-carplate="1">💾 บันทึกการเปลี่ยนรถ</button>
      </div>
    </div>` : ''}
  </div>`;
}

function actionBox(req, role) {
  if (role.isPurchasing) return purchaseBox(req, role);
  return `
    <div class="rq-action">
      <h4>${role.isFinalStep ? 'ขั้นสุดท้าย — กดอนุมัติแล้วแนบสลิปการโอนเงิน' : 'ดำเนินการ'}</h4>
      <label class="rq-note-label" for="rq-note">เหตุผล / ความเห็น
        <span class="dim">(จำเป็นเมื่อกด ส่งกลับแก้ไข หรือ ไม่อนุมัติ)</span></label>
      <textarea id="rq-note" rows="3" placeholder="พิมพ์เหตุผลหรือความเห็นประกอบการพิจารณา"></textarea>
      ${isCarRequest(req) && role.isLastStep ? platePicker(role.carPlates, carData(req).car_plate, 'rq-plate') : ''}
      ${role.wantsSign ? `<details class="rq-sign"${isWelfareRoom({ Title: req.FormName }) || isPR(req.FormCode) ? ' open' : ''}>
        <summary><b>✍ ลายเซ็นผู้อนุมัติ</b>${mySig
          ? `${isPR(req.FormCode) ? ' <b class="req">*</b>' : ''} <span class="dim">— ใช้ลายเซ็นในทะเบียนบุคลากรให้อัตโนมัติ ไม่ต้องอัปโหลดซ้ำ (เซ็นใหม่เฉพาะเมื่อต้องการเปลี่ยน)</span>`
          : isPR(req.FormCode)
            ? ' <b class="req">*</b> <span class="dim">— จำเป็น: วาดหรืออัปโหลดลายเซ็นก่อนกดอนุมัติ ลงช่องของขั้นนี้ในใบขอสั่งซื้อ · เพิ่มลายเซ็นในทะเบียนบุคลากรไว้ ครั้งหน้าจะใช้ให้อัตโนมัติ</span>'
            : ' <span class="dim">— ใส่ในเอกสารที่ส่งออก (ไม่เซ็นใหม่ใช้ลายเซ็นในทะเบียน)</span>'}</summary>
        ${signaturePad('approver', mySig, true)}
      </details>` : ''}
      <div class="field-error" id="rq-err" hidden></div>
      <div class="rq-buttons">
        <button class="btn-mini danger" id="rq-reject">✗ ไม่อนุมัติ</button>
        <button class="btn-mini warn" id="rq-sendback">↩ ส่งกลับแก้ไข</button>
        ${role.canSkip ? '<button class="btn-mini" id="rq-skip" title="ลำดับนี้ไม่บังคับ — ข้ามไปลำดับถัดไปโดยไม่ลงนาม">⏭ ข้ามขั้นนี้</button>' : ''}
        ${role.isFinalStep
          ? '<button class="btn btn-primary" id="rq-finish">✓ อนุมัติ (แนบสลิปโอนเงิน)</button>'
          : '<button class="btn btn-primary" id="rq-approve">✓ อนุมัติ</button>'}
      </div>
    </div>`;
}

/**
 * ระหว่างเปิดหน้าต่างค้างไว้ ตรวจทุก 15 วินาทีว่ามีคนอื่นดำเนินการไปก่อนไหม
 * (เช่นผู้อนุมัติอีกคนในลำดับเดียวกันกดในเว็บ/Teams/อีเมล) ถ้ามี เอาปุ่มออกแล้วแจ้งว่าใครทำไปแล้ว
 */
function watchOthers(req) {
  const sig = (r) => `${r.Status}|${+r.CurrentStep || 1}|${parseLog(r.ApprovalLog).length}`;
  const before = sig(req);
  const mine = document.querySelector('.rq-action');            // กล่องของหน้าต่างนี้เท่านั้น
  const timer = setInterval(async () => {
    const box = mine && mine.isConnected ? mine : null;
    if (!box) { clearInterval(timer); return; }                 // ปิดหน้าต่างนี้แล้ว (หรือเปิดใบใหม่แทน)
    if (box.querySelector('button:disabled')) return;           // ผู้ใช้กำลังบันทึกเอง
    let now;
    try { now = await get('requests', req.id); } catch (e) { return; }
    if (!now || sig(now) === before) return;
    clearInterval(timer);
    clearDataCache('requests');
    refreshBadges({ force: true });
    const last = parseLog(now.ApprovalLog).slice(-1)[0];
    box.outerHTML = `<div class="rq-wait rq-acted">
      ⚠ <b>${esc(last ? last.by || 'มีผู้ใช้' : 'มีผู้ใช้')}</b> ${esc(last ? last.action : 'ดำเนินการ')}ไปแล้ว${
        last && last.at ? ` เมื่อ ${esc(thaiDateTime(last.at))}` : ''}
      · สถานะล่าสุด: <b>${esc(now.Status || '-')}</b><br>
      คุณไม่ต้องดำเนินการในลำดับนี้ <button class="btn-mini" id="rq-reload">↻ เปิดดูสถานะล่าสุด</button></div>`;
    const btn = document.getElementById('rq-reload');
    if (btn) btn.onclick = async () => {
      closeModal();
      const { render: rerender } = await import('../core/render.js');
      await rerender();
      openRequest({ ...req, ...now, FormCode: formCodeOf({ ...req, ...now }) });
    };
  }, 15000);
}

let pendingSlip = null;

function bindActions(req, steps, role, formRow = { FormCode: req.FormCode, Title: req.FormName }) {
  pendingSlip = null;
  const signFolder = formFolder(formRow, 'ลายเซ็น');
  if (role.wantsSign || role.isPurchasing) bindSignaturePads(signFolder);
  const err = $('#rq-err');
  const fail = (m) => { err.textContent = m; err.hidden = false; };

  const note = () => $('#rq-note').value.trim();
  // ใบขอสั่งซื้อ: ทุกขั้นต้องวาด/อัปโหลดลายเซ็นก่อนอนุมัติ (ข้ามขั้น/ส่งกลับ/ไม่อนุมัติ ไม่ต้องเซ็น)
  const signedNow = () => {
    if (!isPR(req.FormCode) || !role.wantsSign || previewSignature('approver') || mySig) return true;
    fail('กรุณาลงลายเซ็นก่อนกดอนุมัติ — ลากเมาส์/นิ้วเซ็นในกรอบ "ลายเซ็นผู้อนุมัติ" หรือกด "อัปโหลดรูป"');
    const pad = $('.sig-pad[data-sig="approver"]');
    if (pad) pad.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return false;
  };
  const busy = (on) => $$('.rq-buttons button').forEach((b) => { b.disabled = on; });
  // มีคนดำเนินการไปแล้ว: รีเฟรชหน้าให้เห็นสถานะล่าสุดหลังผู้ใช้อ่านข้อความ
  const refreshLater = () => setTimeout(async () => {
    closeModal();
    const { render: rerender } = await import('../core/render.js');
    rerender();
  }, 4000);

  const done = async () => {
    closeModal();
    const { render: rerender } = await import('../core/render.js');
    rerender();
  };

  const run = async (action) => {
    err.hidden = true;
    if ((action === 'ไม่อนุมัติ' || action === 'ส่งกลับแก้ไข') && !note()) {
      fail(`กรุณาพิมพ์เหตุผลก่อนกด "${action}"`);
      $('#rq-note').focus();
      return;
    }
    if (action === 'อนุมัติ' && !signedNow()) return;
    // จองรถ: ผู้อนุมัติขั้นสุดท้ายต้องเลือกทะเบียนรถก่อน · รถคันเดียวกันถูกจองช่วงเวลาทับกัน → ถามยืนยัน
    const plate = action === 'อนุมัติ' ? pickedPlate() : null;
    if (plate === '') { fail('กรุณาเลือกทะเบียนรถก่อนกดอนุมัติ (หรือเลือก "อื่น ๆ" แล้วพิมพ์ทะเบียน)'); $('#rq-plate').focus(); return; }
    if (plate) {
      const clash = await plateClash(req, plate);
      if (clash.length && !confirm(`รถ ${plate} ถูกจองช่วงเวลาทับกันอยู่แล้ว\n\n${clash.map((b) => `• ${spanText(b)} ${b.by} (${b.req.Title})`).join('\n')}\n\nยืนยันใช้รถคันนี้หรือไม่`)) return;
    }
    if (action === 'ไม่อนุมัติ' && !confirm('ยืนยันไม่อนุมัติคำขอนี้? คำขอจะสิ้นสุดทันที')) return;
    if (action === 'ส่งกลับแก้ไข' && !confirm('ส่งกลับให้ผู้ยื่นแก้ไข? เมื่อยื่นใหม่จะเริ่มอนุมัติตั้งแต่ลำดับแรก')) return;
    busy(true);
    try {
      const sig = action === 'อนุมัติ' && role.wantsSign ? (await readSignature('approver', signFolder) || mySig) : '';
      // ใบขอสั่งซื้อ: อัปโหลดลายเซ็นไม่สำเร็จ = ห้ามอนุมัติ
      if (action === 'อนุมัติ' && isPR(req.FormCode) && role.wantsSign && !sig) {
        busy(false); fail('บันทึกลายเซ็นไม่สำเร็จ กรุณาเซ็นหรืออัปโหลดลายเซ็นใหม่ แล้วกดอนุมัติอีกครั้ง'); return;
      }
      await decide(req, steps, { action, by: me, note: plate ? [note(), `🚗 ${plate}`].filter(Boolean).join(' — ') : note(),
        slip: pendingSlip, sig, formPatch: plate ? { car_plate: plate } : null });
      await done();
    } catch (e) {
      busy(false);
      if (e.name === 'AlreadyActedError') { fail('⚠ ' + e.message); refreshLater(); }
      else fail('บันทึกไม่สำเร็จ — ' + e.message);
    }
  };

  bindPlatePicker('rq-plate');
  const ap = $('#rq-approve'); if (ap) ap.onclick = () => run('อนุมัติ');
  const rj = $('#rq-reject'); if (rj) rj.onclick = () => run('ไม่อนุมัติ');
  const sb = $('#rq-sendback'); if (sb) sb.onclick = () => run('ส่งกลับแก้ไข');
  // ฝ่ายจัดซื้อ: บันทึกสถานะ (ครั้งแรกต้องเซ็น) · "ส่งของแล้ว" ต้องยืนยันก่อนปิดคำขอ
  const ps = $('#rq-psave'); if (ps) ps.onclick = async () => {
    err.hidden = true;
    const st = $('#rq-pstat').value;
    const pv = prValues(req);
    const prNo = $('#rq-prno').value.trim();
    const prDate = prNo ? ($('#rq-prdate').value || todayISO()) : '';
    const prChanged = normPR(prNo) !== normPR(pv.pr_no) || (prNo && prDate !== String(pv.pr_date || '').slice(0, 10));
    const curSt = purchaseStatusOf(req);
    const stChanged = !!st && st !== '-' && st !== curSt;
    if (!stChanged && !prChanged && !note()) {
      fail(curSt ? `สถานะเป็น "${curSt}" อยู่แล้ว — เปลี่ยนสถานะ เลข PR หรือพิมพ์หมายเหตุ` : 'กรุณาเลือกสถานะ หรือกรอกเลข PR');
      return;
    }
    if (pv.pr_no && !prNo && !confirm(`ลบเลข PR "${pv.pr_no}" ออกจากใบขอสั่งซื้อนี้?`)) return;
    const needSign = !!document.querySelector('.sig-pad[data-sig="approver"]');
    if (needSign && !previewSignature('approver') && !mySig) {
      fail('กรุณาลงลายเซ็นฝ่ายจัดซื้อก่อนบันทึกครั้งแรก — ลากเมาส์/นิ้วเซ็นในกรอบ หรือกด "อัปโหลดรูป"');
      return;
    }
    if (st === PURCHASE_CANCEL && !note()) {
      fail('กรุณาพิมพ์เหตุผลในช่องหมายเหตุก่อนเลือก "Cancel"');
      $('#rq-note').focus();
      return;
    }
    if (st === PURCHASE_CANCEL && !confirm(
      `ยืนยันยกเลิกใบขอสั่งซื้อ ${req.Title}?\n\nเหตุผล: ${note()}\nเมื่อยืนยัน คำขอนี้จะถูกปิด (ยกเลิก) และแก้สถานะไม่ได้อีก`)) return;
    if (st === PURCHASE_DONE && !confirm(
      `ยืนยัน "${PURCHASE_DONE}"?\n\nตรวจสอบแล้วว่าส่งของครบถ้วนตามใบขอสั่งซื้อ ${req.Title}\nเมื่อยืนยัน คำขอนี้จะถูกปิด (เสร็จสิ้น) และแก้สถานะไม่ได้อีก`)) return;
    busy(true); ps.disabled = true;
    try {
      // กันเลข PR ซ้ำ: อ่านทะเบียนสดก่อนบันทึก ซ้ำแล้วไม่บันทึก พร้อมบอกว่าซ้ำกับใบไหน
      if (prNo && normPR(prNo) !== normPR(pv.pr_no)) {
        const dup = await findDuplicatePR(prNo, req.id);
        if (dup) {
          busy(false); ps.disabled = false;
          fail(duplicateMessage(prNo, dup));
          alert(duplicateMessage(prNo, dup) + '\n\nกรุณาตรวจสอบและใช้เลข PR อื่น');
          $('#rq-prno').focus();
          return;
        }
      }
      const sig = needSign ? (await readSignature('approver', signFolder) || mySig) : '';
      if (needSign && !sig) { busy(false); ps.disabled = false; fail('บันทึกลายเซ็นไม่สำเร็จ กรุณาเซ็นหรืออัปโหลดลายเซ็นใหม่'); return; }
      const extra = note();
      const parts = [stChanged || (!prChanged && st && st !== '-') ? st : '',
        prChanged ? (prNo ? `PR No. ${prNo} (ออก ${thaiNumDate(prDate)})` : 'ลบเลข PR') : '', extra].filter(Boolean);
      await decide(req, steps, { action: PURCHASE_ACTION, by: me, note: parts.join(' — '), sig, actStep: role.actStep,
        formPatch: prChanged ? { pr_no: prNo, pr_date: prDate } : null });
      await done();
    } catch (e) {
      busy(false); ps.disabled = false;
      if (e.name === 'AlreadyActedError') { fail('⚠ ' + e.message); refreshLater(); }
      else fail('บันทึกไม่สำเร็จ — ' + e.message);
    }
  };
  const sk = $('#rq-skip'); if (sk) sk.onclick = () => {
    if (confirm('ข้ามลำดับนี้ไปลำดับถัดไป โดยไม่ลงนามในช่องนี้?')) run('ข้าม');
  };
  // ขั้นสุดท้าย (บัญชีการเงิน): กดอนุมัติ → หน้าต่างแนบสลิปเด้งขึ้น (เลือกไฟล์ / ลากวาง / Ctrl+V)
  const fn = $('#rq-finish'); if (fn) fn.onclick = async () => {
    err.hidden = true;
    if (!signedNow()) return;
    const { pickSlip } = await import('../components/slip-dialog.js');
    pendingSlip = await pickSlip({ folder: formFolder(formRow, 'สลิปโอนเงิน') });
    if (!pendingSlip) return;               // ยกเลิก = ยังไม่อนุมัติ
    busy(true);
    // ขอสิทธิ์ Teams ทันทีหลังกดยืนยัน (ครั้งแรกอาจเด้งหน้าต่างขอสิทธิ์ ต้องอยู่ใกล้การกดปุ่ม ไม่งั้นเบราว์เซอร์บล็อก)
    const teams = await import('../services/teams-notify.js');
    const tokenP = teams.teamsToken().catch((e) => e);
    try {
      const sig = role.wantsSign ? (await readSignature('approver', signFolder) || mySig) : '';
      const msg = note();
      await decide(req, steps, { action: 'อนุมัติ', by: me, note: msg, sig, slip: pendingSlip, closeAfter: true });
      // แจ้งผู้ยื่นทาง Teams พร้อมรูปสลิป — ไม่สำเร็จก็ไม่กระทบการอนุมัติที่บันทึกแล้ว
      const { toast } = await import('../components/toast.js');
      try {
        const token = await tokenP;
        if (token instanceof Error) throw token;
        const r = await teams.notifySlipPaid({ req, slip: pendingSlip, by: me, note: msg, token });
        if (r.sent) toast(`✓ แจ้ง ${req.RequesterName || 'ผู้ยื่น'} ทาง Teams พร้อมสลิปแล้ว`);
      } catch (e) {
        toast(`อนุมัติและปิดงานแล้ว แต่แจ้งทาง Teams ไม่สำเร็จ — ${e.message}`, 'bad');
      }
      await done();
    } catch (e) {
      busy(false);
      if (e.name === 'AlreadyActedError') { fail('⚠ ' + e.message); refreshLater(); }
      else fail('บันทึกไม่สำเร็จ — ' + e.message);
    }
  };
}

/** ส่งออกคำขอเป็นเอกสาร A4 พร้อมหัวกระดาษ ข้อมูล และบล็อกอนุมัติจากระบบ */
async function exportRequest(req, steps, answerRows, doc = {}) {
  const log = parseLog(req.ApprovalLog);
  const dir = await list('directory').catch(() => []);
  // ลายเซ็นจากทะเบียนบุคลากร: ชื่อตรงตัว → ไม่สนคำนำหน้า/ช่องว่าง → อีเมล → ชื่ออังกฤษจาก Teams (แปลงเป็นชื่อไทย)
  const sigOf = (name) => {
    const raw = String(name || '').trim();
    if (!raw) return '';
    const nm = (x) => String(x || '').replace(/^(นางสาว|นาง|นาย|น\.ส\.|ดร\.|mrs?\.?|ms\.?|miss)\s*/i, '').replace(/\s+/g, '').toLowerCase();
    const withSig = dir.filter((p) => p.SignatureUrl);
    const hit = withSig.find((p) => String(p.Title || '').trim() === raw)
      || withSig.find((p) => nm(p.Title) === nm(raw))
      || withSig.find((p) => String(p.Email || '').trim().toLowerCase() === raw.toLowerCase())
      || withSig.find((p) => nm(p.Title) === nm(thaiName(raw)));
    return (hit || {}).SignatureUrl || '';
  };

  // ฟอร์มที่มีแม่แบบเอกสารเฉพาะ ใช้หน้าตาตามต้นฉบับ ISO แทนเอกสารทั่วไป
  if (isPR(req.FormCode)) {
    let values = {};
    try { values = JSON.parse(req.FormData || '{}'); } catch (e) { values = {}; }
    const em = String(req.RequesterEmail || '').toLowerCase();
    const who = dir.find((p) => String(p.Email || '').toLowerCase() === em)
      || dir.find((p) => p.Title === req.RequesterName) || {};
    const reqName = who.Title || req.RequesterName || '';
    await prFontsReady();   // วัดความกว้างข้อความด้วยฟอนต์จริง (ตัดบรรทัดรายละเอียดยาว)
    const html = renderPR({
      values,
      requester: { name: reqName, dept: req.RequesterDept || who.Department || '', position: who.Position || '' },
      submitted: req.SubmittedDate,
      prNo: req.PRNo || '',
      sign: { requester: { name: reqName, sig: (values._requesterSign && values._requesterSign.url) || who.SignatureUrl || '' },
        ...mapSignatures(steps, log, sigOf) },
    });
    return openPRWindow(html, `ใบขอสั่งซื้อ — ${req.Title}`);
  }

  // เอกสารทั่วไป: หน้าตาเหมือนหน้ากรอกฟอร์ม · ผู้อนุมัติมาจากบันทึกจริง
  const { fields = [], data = {}, formRow = {} } = doc;
  const em = String(req.RequesterEmail || '').toLowerCase();
  const who = dir.find((p) => String(p.Email || '').toLowerCase() === em)
    || dir.find((p) => p.Title === req.RequesterName) || {};
  const isRequester = !!em && em === String(state.user?.email || '').toLowerCase();
  const requester = () => {
    const saved = data._requesterSign || null;   // อ่านใหม่ทุกครั้ง เผื่อเพิ่งเซ็นในหน้านี้
    return {
      name: (saved && saved.name) || who.Title || req.RequesterName || '',
      sig: (saved && saved.url) || who.SignatureUrl || '',
      at: (saved && saved.at) || req.SubmittedDate,
    };
  };
  const last = steps.length ? Math.max(...steps.map((st) => +st.StepOrder)) : 0;
  // คำนวณใหม่ทุกครั้งที่วาดเอกสาร — หลังกด "ใส่ลายเซ็นนี้ในเอกสาร" ลายเซ็นใหม่จึงขึ้นทันที
  const approvals = () => steps.map((st) => {
    const n = +st.StepOrder;
    const act = log.filter((l) => l.step === n).slice(-1)[0];
    const role = st.StepName || 'ลำดับ ' + n;
    if (!act) return { role, name: '', wait: 'รออนุมัติ' };   // ชื่อขึ้นเมื่อมีคนกดอนุมัติแล้วเท่านั้น
    const own = n === last && act.action === 'อนุมัติ' && data._approverSign && data._approverSign.url;
    return {
      role, name: act.by, note: act.note, at: act.at,
      // ลำดับที่อนุมัติครบทุกคนผ่านการ์ด Teams: ใช้ลายเซ็นของคนแรกในรายชื่อ
      sig: act.action === 'อนุมัติ' ? (own ? data._approverSign.url : (act.sig || sigOf((act.byList || [act.by])[0]))) : '',
      result: act.action === 'อนุมัติ' ? '✓ อนุมัติ' : act.action === 'ส่งกลับแก้ไข' ? '↩ ส่งกลับแก้ไข' : '✗ ไม่อนุมัติ',
    };
  });
  // ผู้อนุมัติขั้นสุดท้าย: ลายเซ็นขึ้นเมื่อขั้นนั้นอนุมัติแล้วเท่านั้น
  // หลังเสร็จสิ้น ผู้อนุมัติคนนั้นเซ็นเพิ่ม/เปลี่ยนได้จากหน้านี้ (เก็บใน _approverSign)
  const lastAct = log.filter((l) => l.step === last && l.action === 'อนุมัติ').slice(-1)[0];
  const lastStep = steps.find((st) => +st.StepOrder === last) || {};
  const finalSign = () => (data._approverSign && data._approverSign.url ? data._approverSign
    : lastAct ? { name: lastAct.by, sig: lastAct.sig || sigOf((lastAct.byList || [lastAct.by])[0]) } : null);
  const finished = !!lastAct || ['อนุมัติแล้ว', 'เสร็จสิ้น'].includes(String(req.Status || '').trim());
  const myName = (findMe(dir) || {}).Title
    || state.user?.name || '';
  const isFinalApprover = finished && !!myName
    && ((lastAct && (lastAct.byList || [lastAct.by]).includes(myName)) || (lastStep._resolved || []).includes(myName));
  const docHtml = () => renderFormDoc({
    form: { ...formRow, Title: formRow.Title || req.FormName }, fields, values: data,
    docNo: req.Title, submitted: req.SubmittedDate, requester: requester(), approvals: approvals(),
    empCode: who.EmployeeCode || data.std_emp_code || '', position: who.Position || '', dept: who.Department || req.RequesterDept || '',
    finalSign: finalSign(),
  });

  // ไฟล์แนบของคำขอ → ต่อท้ายเอกสารตั้งแต่หน้า 2 (หน้า A4 ละไฟล์ · PDF ทุกหน้า)
  const { attachmentsOf, renderAttachPages } = await import('../components/attach-pages.js');
  const attFiles = attachmentsOf(fields, data);

  const win = document.getElementById('overlay-root');
  win.innerHTML = `
    <div class="mask" id="ex-mask">
      <div class="modal modal-wide">
        <div class="modal-head">ส่งออกเอกสาร — ${esc(req.Title)}
          <button id="ex-close">✕</button></div>
        <div class="modal-body">
          ${isRequester ? `<details class="panel fd-sign-panel"${requester().sig ? '' : ' open'}>
            <summary><b>✍ ลายเซ็นผู้ยื่น</b> <span class="dim">— ${requester().sig ? 'เปลี่ยนลายเซ็นในเอกสาร' : 'ยังไม่มีลายเซ็น ลากเมาส์เซ็นหรืออัปโหลดรูป'}</span></summary>
            ${signaturePad('requester', '', true)}
            <button class="btn-mini" id="ex-sign-save">ใส่ลายเซ็นนี้ในเอกสาร</button>
            <span class="dim" id="ex-sign-msg"></span>
          </details>` : ''}
          ${isFinalApprover ? `<details class="panel fd-sign-panel"${finalSign() && finalSign().sig ? '' : ' open'}>
            <summary><b>✍ ลายเซ็นผู้อนุมัติ</b> <span class="dim">— ${finalSign() && finalSign().sig ? 'เปลี่ยนลายเซ็นในเอกสาร' : 'ลากเมาส์เซ็นหรืออัปโหลดรูป'}</span></summary>
            ${signaturePad('approver', '', true)}
            <button class="btn-mini" id="ex-asign-save">ใส่ลายเซ็นนี้ในเอกสาร</button>
            <span class="dim" id="ex-asign-msg"></span>
          </details>` : ''}
          <div id="ex-doc">${docHtml()}</div>
          ${attFiles.length ? '<div class="ex-att" id="ex-att"></div>' : ''}
        </div>
        <div class="modal-foot">
          ${attFiles.length ? `<label class="ex-att-toggle"><input type="checkbox" id="ex-att-on" checked>
            แนบเอกสารประกอบต่อจากหน้าแรก (${attFiles.length} ไฟล์)</label><span class="dim ex-att-msg" id="ex-att-msg"></span>` : ''}
          <button class="btn-mini" id="ex-cancel">ปิด</button>
          <button class="btn btn-primary" id="ex-print">พิมพ์ / บันทึกเป็น PDF</button>
        </div>
      </div>
    </div>`;
  const { hydratePhotos } = await import('../services/photos.js');
  hydratePhotos(win);

  const close = () => { win.innerHTML = ''; };
  document.getElementById('ex-close').onclick = close;
  document.getElementById('ex-cancel').onclick = close;
  document.getElementById('ex-mask').onclick = (e) => { if (e.target.id === 'ex-mask') close(); };
  // เอกสารแนบ: เตรียมหน้าไว้ตั้งแต่เปิด · ติ๊กออกได้ถ้าไม่ต้องการพิมพ์แนบ
  const attBox = document.getElementById('ex-att');
  const attMsg = document.getElementById('ex-att-msg');
  const attReady = attBox ? renderAttachPages(attBox, attFiles, { onProgress: (t) => { if (attMsg) attMsg.textContent = t; } }) : Promise.resolve();
  const attOn = document.getElementById('ex-att-on');
  if (attOn) attOn.onchange = () => { attBox.hidden = !attOn.checked; };
  // แจ้งผลทางกฎหมายของเอกสารอิเล็กทรอนิกส์ก่อนพิมพ์ทุกครั้ง · รอเอกสารแนบพร้อมก่อน
  document.getElementById('ex-print').onclick = async () => {
    const btn = document.getElementById('ex-print');
    if (attBox && !attBox.hidden) {
      btn.disabled = true; btn.textContent = 'กำลังเตรียมเอกสารแนบ…';
      await attReady.catch(() => {});
      btn.disabled = false; btn.textContent = 'พิมพ์ / บันทึกเป็น PDF';
    }
    printWithNotice('printing-doc');
  };

  // ผู้ยื่น / ผู้อนุมัติขั้นสุดท้าย เซ็นเพิ่มหรือเปลี่ยนลายเซ็นตอนส่งออก → บันทึกลงคำขอ แล้ววาดเอกสารใหม่
  const folder = formFolder({ FormCode: req.FormCode, Title: req.FormName, ...formRow }, 'ลายเซ็น');
  if (document.querySelector('.fd-sign-panel')) bindSignaturePads(folder);
  const bindSave = (btnId, msgId, role, key, name) => {
    const signBtn = document.getElementById(btnId);
    if (!signBtn) return;
    signBtn.onclick = async () => {
      const msg = document.getElementById(msgId);
      signBtn.disabled = true;
      try {
        const url = await readSignature(role, folder);
        if (!url) { msg.textContent = 'ยังไม่ได้เซ็นหรืออัปโหลดรูป'; return; }
        const next = { ...data, [key]: { name, url, sig: url, at: new Date().toISOString() } };
        const { update } = await import('../services/data.js');
        await update('requests', req.id, { FormData: JSON.stringify(next) });
        Object.assign(data, next);
        req.FormData = JSON.stringify(next);
        document.getElementById('ex-doc').innerHTML = docHtml();
        hydratePhotos(document.getElementById('ex-doc'));
        msg.textContent = '✓ บันทึกลายเซ็นแล้ว';
      } catch (e) { msg.textContent = 'บันทึกไม่สำเร็จ — ' + e.message; }
      finally { signBtn.disabled = false; }
    };
  };
  bindSave('ex-sign-save', 'ex-sign-msg', 'requester', '_requesterSign', requester().name);
  bindSave('ex-asign-save', 'ex-asign-msg', 'approver', '_approverSign', myName);
}

export function mount(ctx) {
  bindPersonCards();
  if (showBoard) {
    import('../components/dispatch-board.js').then((m) => m.mountBoard({ onOpen: (id) => {
      const r = allRequests.find((x) => String(x.id) === String(id));
      if (r) openRequest(r);
    } })).catch(() => {});
  }
  bindCalDrawer();   // ชื่อบุคลากรในรายละเอียดคำขอ: ชี้/คลิกแล้วเห็นการ์ด
  // เปลี่ยนแบบฟอร์ม/ตัวกรอง/คำค้น → กลับไปหน้า 1
  onClick('tab', (code) => quick({ reviewTab: code, reviewPage: 1 }));
  onClick('rqst', (st) => quick({ reviewStatus: st || '', reviewPage: 1 }));
  onClick('rqpst', (st) => quick({ reviewPStatus: st || '', reviewPage: 1 }));
  onClick('rqneed', (k) => quick({ reviewNeed: k || '', reviewPage: 1 }));
  onClick('rvpage', (pg) => { scrollToList = true; quick({ reviewPage: +pg }); });
  const pp = $('#rq-perpage');
  if (pp) {
    pp.onchange = async () => {
      pp.disabled = true;
      try { await savePerPage(+pp.value); toast(`✓ ตั้งค่าแสดงหน้าละ ${pp.value} รายการแล้ว (ใช้กับทุกคน)`); quick({ reviewPage: 1 }); }
      catch (e) { pp.disabled = false; toast('บันทึกไม่สำเร็จ: ' + e.message, 'bad'); }
    };
  }
  // เปลี่ยนหน้าแล้วเลื่อนกลับไปต้นรายการ (กดจากปุ่มด้านล่างจะได้ไม่ค้างอยู่ท้ายหน้า)
  if (scrollToList) {
    scrollToList = false;
    const top = document.querySelector('.rq-rpager.top') || document.getElementById('rq-list');
    if (top) top.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // กล่อง "คำขอของฉัน": ค้นหา (หน่วง 250ms) + เลือกหน้า
  const mq = $('#mine-q');
  if (mq) {
    let t;
    mq.oninput = (e) => {
      const v = e.target.value;
      clearTimeout(t);
      t = setTimeout(() => quick({ mineQuery: v, minePage: 1 }), 250);
    };
  }
  onClick('minepage', (p) => quick({ minePage: +p }));
  const rq = $('#rq-q');
  if (rq) {
    let t;
    rq.oninput = (e) => {
      const v = e.target.value;
      clearTimeout(t);
      t = setTimeout(() => quick({ reviewQuery: v, reviewPage: 1 }), 250);
    };
  }

  const showAll = $('#rq-showall');
  if (showAll) showAll.onclick = () => setState({ showAllRequests: true, minePage: 1 });
  const showRecent = $('#rq-showrecent');
  if (showRecent) showRecent.onclick = () => setState({ showAllRequests: false, minePage: 1 });
  onClick('open', (id) => {
    const r = allRequests.find((x) => String(x.id) === String(id));
    if (r) openRequest(r);
  });

  // ลิงก์ตรง #/requests/<id> (จากหน้าค้นหา) — เปิดหน้าต่างคำขอใบนั้นทันที เปิดครั้งเดียวต่อการเข้าลิงก์
  const deep = ctx && ctx.state && ctx.state.params && ctx.state.params.id;
  if (deep && deepOpened !== location.hash) {
    deepOpened = location.hash;
    const r = allRequests.find((x) => String(x.id) === String(deep));
    if (r) openRequest(r);
    else get('requests', deep).then((x) => {
      if (!x) return;
      const mineOk = state.isAdmin || state.isViewer || String(x.RequesterEmail || '').toLowerCase() === String(state.user?.email || '').toLowerCase();
      if (mineOk) openRequest({ ...x, FormCode: formCodeOf(x) });
    }).catch(() => {});
  } else if (!deep) deepOpened = '';
}
let deepOpened = '';
// เปลี่ยนหน้าไปแล้วกลับมาที่ลิงก์เดิม → เปิดคำขอให้อีกครั้ง (กันเปิดซ้ำเฉพาะตอนหน้าเดิมวาดใหม่)
addEventListener('hashchange', () => { if (location.hash !== deepOpened) deepOpened = ''; });
