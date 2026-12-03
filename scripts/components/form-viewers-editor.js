/**
 * ผู้มีสิทธิ์ดูคำขอของแบบฟอร์ม (ดูอย่างเดียว) — ตั้งในหน้าต่างแก้ไขแบบฟอร์ม (จัดการข้อมูล → แบบฟอร์ม)
 *
 * คนในรายการเห็นคำขอ "ทุกใบ" ของแบบฟอร์มนี้ในหน้าติดตามสถานะและทะเบียนแบบฟอร์ม
 * แต่อนุมัติ / อัปเดตสถานะงาน / แก้ไขไม่ได้ (ทำได้เฉพาะคนที่อยู่ในเส้นทางอนุมัติของใบนั้น)
 * เก็บในตั้งค่าระบบ FormViewers เป็น JSON { "รหัสฟอร์ม": ["อีเมล", ...] } — ไม่ต้องเพิ่มคอลัมน์ใน SharePoint
 */
import { esc, $ } from '../core/dom.js';
import { list, create, update } from '../services/data.js';

export const FORM_VIEWERS_SETTING = 'FormViewers';

const low = (v) => String(v ?? '').trim().toLowerCase();
const up = (v) => String(v ?? '').trim().toUpperCase();

/** อ่านค่าตั้ง FormViewers → { รหัสฟอร์ม: [อีเมล] } */
export function parseFormViewers(raw) {
  try {
    const o = JSON.parse(String(raw || '').trim() || '{}');
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [up(k), (Array.isArray(v) ? v : String(v || '').split(/[\s,;]+/))
      .map((x) => String(x).trim()).filter(Boolean)]));
  } catch (e) { return {}; }
}

/** รหัสฟอร์มที่อีเมลเหล่านี้มีสิทธิ์ดู (ดูอย่างเดียว) */
export async function viewerFormsFor(emails = []) {
  const mine = emails.map(low).filter(Boolean);
  if (!mine.length) return [];
  try {
    const { settings } = await import('../utils/settings.js');
    const map = parseFormViewers((await settings())[FORM_VIEWERS_SETTING]);
    return Object.entries(map).filter(([, ems]) => ems.some((e) => mine.includes(low(e)))).map(([code]) => code);
  } catch (e) { return []; }
}

let people = [];
let picked = [];          // อีเมล
let saved = '';
let origCode = '';

export const formViewersHost = () => '<div class="ar-box eqm-box" id="fv-box"></div>';

const nameOf = (em) => (people.find((p) => low(p.Email) === low(em)) || {}).Title || em;
const value = () => picked.join(', ');

function paint() {
  const box = $('#fv-box');
  if (!box) return;
  box.innerHTML = `
    <div class="ar-head">👁 ผู้มีสิทธิ์ดูคำขอของแบบฟอร์มนี้ <span class="eqm-sub">ดูได้อย่างเดียว · แก้ไข/อนุมัติไม่ได้</span></div>
    <div class="eqm-body">
      <div class="ppe-pick">
        ${picked.map((em, i) => `<span class="ppe-chip" title="${esc(em)}">${esc(nameOf(em))}<button type="button" data-fv-del="${i}" title="เอาออก">✕</button></span>`).join('')}
        <input class="ppe-add" id="fv-add" list="fv-people" placeholder="พิมพ์ชื่อบุคลากร แล้วเลือก" autocomplete="off">
      </div>
      <datalist id="fv-people">${people.filter((p) => p.Email && !picked.some((x) => low(x) === low(p.Email)))
        .map((p) => `<option value="${esc(p.Title)}">${esc([p.Nickname, p.Department].filter(Boolean).join(' · '))}</option>`).join('')}</datalist>
      <div class="dim eqm-note">คนในรายการเห็นคำขอ <b>ทุกใบ</b> ของแบบฟอร์มนี้ในหน้าติดตามสถานะ (ดูรายละเอียด ไฟล์แนบ ส่งออก PDF ได้)
        แต่อนุมัติ / อัปเดตสถานะ / แก้ไขไม่ได้ · ผู้ยื่นและผู้อนุมัติในเส้นทางเห็นอยู่แล้ว ไม่ต้องใส่ · มีผลเมื่อกดบันทึก</div>
    </div>`;
  box.querySelectorAll('[data-fv-del]').forEach((b) => { b.onclick = () => { picked.splice(+b.dataset.fvDel, 1); paint(); }; });
  const inp = $('#fv-add');
  const add = () => {
    const t = inp.value.trim();
    const p = people.find((x) => low(x.Title) === low(t) || low(x.Email) === low(t));
    if (!p || !p.Email) return false;
    if (!picked.some((x) => low(x) === low(p.Email))) picked.push(String(p.Email).trim());
    paint(); $('#fv-add')?.focus();
    return true;
  };
  inp.oninput = () => { if (people.some((x) => low(x.Title) === low(inp.value))) add(); };
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!add() && inp.value.trim()) inp.setCustomValidity('ไม่พบในทะเบียนบุคลากร'); } };
}

/** โหลดรายชื่อของแบบฟอร์มนี้ (formCode ว่าง = ฟอร์มใหม่) */
export async function bindFormViewers(formCode = '') {
  if (!$('#fv-box')) return;
  origCode = up(formCode);
  const { settings } = await import('../utils/settings.js');
  const [dir, cfg] = await Promise.all([list('directory').catch(() => []), settings()]);
  people = dir.filter((p) => p.IsActive !== false && p.Title)
    .sort((a, b) => String(a.Title).localeCompare(String(b.Title), 'th'));
  picked = [...(parseFormViewers(cfg[FORM_VIEWERS_SETTING])[origCode] || [])];
  saved = value();
  paint();
}

/** บันทึกเมื่อแก้ (เรียกหลังบันทึกแบบฟอร์ม) · เปลี่ยนรหัสฟอร์ม → ย้ายรายชื่อไปรหัสใหม่ · คืนข้อความแจ้งผล */
export async function saveFormViewers(formCode = '') {
  if (!$('#fv-box')) return [];
  const code = up(formCode);
  if (!code || (value() === saved && code === origCode)) return [];
  try {
    const rows = await list('settings', { fresh: true });
    const row = rows.find((r) => String(r.Title || '').trim() === FORM_VIEWERS_SETTING);
    const map = parseFormViewers(row && row.Value);
    if (origCode && origCode !== code) delete map[origCode];
    if (picked.length) map[code] = [...picked]; else delete map[code];
    const json = JSON.stringify(map);
    if (row) await update('settings', row.id, { Value: json });
    else {
      await create('settings', { Title: FORM_VIEWERS_SETTING, Value: json,
        Description: 'ผู้มีสิทธิ์ดูคำขอของแต่ละแบบฟอร์ม (ดูอย่างเดียว) — ตั้งที่หน้าต่างแก้ไขแบบฟอร์ม' });
    }
    const { clearSettings } = await import('../utils/settings.js'); clearSettings();
    saved = value(); origCode = code;
    return [];
  } catch (e) {
    return [`บันทึกผู้มีสิทธิ์ดูคำขอไม่สำเร็จ — ${e.message}`];
  }
}
