import { esc, $, $$, onClick } from '../core/dom.js';
import { list, create, update, remove } from '../services/data.js';
import { SCHEMA } from '../admin/schema.js';
import { formBody, collect, bindDependents, bindShowFor, bindPhoto, bindFiles, bindFilters, bindPeoplePickers, bindCustomChoices, bindChipPickers, toFiles } from '../admin/entity-form.js';
import { openModal, closeModal } from '../components/modal.js';
import { state, setState } from '../core/state.js';
import { CONFIG } from '../core/config.js';
import { thaiDateShort, thaiDateTime } from '../utils/format.js';
import { parseCsv, toCsv, downloadText, castValue } from '../utils/csv.js';
import { previewAnnouncement } from '../components/announcement-popup.js';
import { hydratePhotos } from '../services/photos.js';
import { clearCaches } from '../utils/dept.js';
import { findDuplicates, confirmDuplicates } from '../admin/duplicates.js';
import { syncFromProject, syncFromPerson, syncSummary } from '../services/project-sync.js';
import { render as rerender } from '../core/render.js';
import { sheets, clean, generateSheets, waitingSelf, skipSelf, S_MGR } from '../services/appraisal.js';
import { routeHost, bindRouteEditor, routeProblems, saveRoute } from '../components/approval-route-editor.js';
import { eqManagersHost, bindEqManagers, saveEqManagers } from '../components/eq-managers-editor.js';
import { formViewersHost, bindFormViewers, saveFormViewers } from '../components/form-viewers-editor.js';
import { cycleGridHost, bindCycleGrid, readCycleGrid, saveCycleGrid, gridProblems } from '../components/attendance-grid.js';
import { omEditorHtml, bindOmEditor, omHasUnsaved } from '../admin/om-editor.js';
import { solarPriceHtml, bindSolarPriceEditor, solarPriceUnsaved } from '../admin/solar-price-editor.js';
import { ppeEditorHtml, bindPpeEditor, ppeHasUnsaved, ppcEditorHtml, bindPpcEditor, ppcHasUnsaved } from '../admin/ppe-editor.js';
import { mileageEditorHtml, bindMileageEditor, mileageHasUnsaved } from '../admin/mileage-editor.js';
import { holidayEditorHtml, bindHolidayEditor, holidayHasUnsaved } from '../admin/holiday-editor.js';
import { kpiCriteriaHtml, bindKpiCriteriaEditor, kpiCriteriaUnsaved } from '../admin/kpi-criteria-editor.js';
import { pbCriteriaHtml, bindPbCriteriaEditor, pbCriteriaUnsaved } from '../admin/probation-criteria-editor.js';
import { addonsEditorHtml, bindAddonsEditor, addonsHasUnsaved } from '../admin/addons-editor.js';

/** เมนูพิเศษที่ไม่ใช่ตาราง List ตรง ๆ — มีหน้าแก้ไขของตัวเอง (เก็บในตั้งค่าระบบ) */
const VIRTUAL = {
  omProjects: { icon: '🔧', title: 'โครงการ O&M', html: omEditorHtml, bind: bindOmEditor, unsaved: omHasUnsaved, label: 'โครงการ O&M' },
  ppeProjects: { icon: '🏠', title: 'โครงการ PPE', html: ppeEditorHtml, bind: bindPpeEditor, unsaved: ppeHasUnsaved, label: 'โครงการ PPE' },
  ppcJobs: { icon: '🏗️', title: 'งาน PPC', html: ppcEditorHtml, bind: bindPpcEditor, unsaved: ppcHasUnsaved, label: 'งาน PPC' },
  mileage: { icon: '🚗', title: 'ค่าพาหนะ', html: mileageEditorHtml, bind: bindMileageEditor, unsaved: mileageHasUnsaved, label: 'ค่าพาหนะ' },
  holidays: { icon: '📅', title: 'วันหยุดบริษัทฯ', html: holidayEditorHtml, bind: bindHolidayEditor, unsaved: holidayHasUnsaved, label: 'วันหยุดบริษัทฯ' },
  pbCriteria: { icon: '📋', title: 'เกณฑ์ประเมินผ่านงาน', html: pbCriteriaHtml, bind: bindPbCriteriaEditor, unsaved: pbCriteriaUnsaved, label: 'เกณฑ์ประเมินผ่านงาน' },
  kpiCriteria: { icon: '🎯', title: 'เกณฑ์ประเมิน KPI', html: kpiCriteriaHtml, bind: bindKpiCriteriaEditor, unsaved: kpiCriteriaUnsaved, label: 'เกณฑ์ประเมิน KPI' },
  solarPrices: { icon: '💲', title: 'ราคาโซลาร์เซลล์', html: solarPriceHtml, bind: bindSolarPriceEditor, unsaved: solarPriceUnsaved, label: 'ราคาโซลาร์เซลล์' },
  addons: { icon: '🧩', title: 'ฟังก์ชันเสริม', html: addonsEditorHtml, bind: bindAddonsEditor, unsaved: addonsHasUnsaved, label: 'ฟังก์ชันเสริม' },
};
/** แถวในตั้งค่าระบบที่แก้ผ่านเมนูพิเศษ ไม่แสดงปนในตารางตั้งค่าระบบ */
/** ตั้งค่าระบบที่เป็นรายชื่ออีเมล — บันทึกเป็นบรรทัดเดียว คั่นด้วย ", " เสมอ */
const EMAIL_LIST_SETTINGS = ['Admins', 'FeedbackRecipients', 'RequestViewers', 'EquipmentManagers'];
const VIRTUAL_SETTINGS = ['OMSites', 'SolarPriceList', 'SolarCalcAssumptions', 'PPEProjects', 'PPCJobs', 'MileageRates', 'CompanyHolidays', 'KpiCriteria', 'ProbationCriteria', 'Addons'];

export const meta = { route: 'admin', title: 'จัดการข้อมูล', nav: true, order: 11, adminOnly: true, hrAllowed: true };

let rows = [];
let key = '';
let s = null;
let allRows = [];
let activeGroup = '';
let formNames = {};

/** ชุดข้อมูลที่ผู้ใช้นี้แก้ได้ — ผู้ดูแลได้ทุกชุด ฝ่ายบุคคลได้เฉพาะชุดที่ตั้ง hr: true */
function allowedSets() {
  const all = Object.keys(SCHEMA);
  // เกณฑ์ประเมินผ่านงาน + เกณฑ์ KPI แทนที่เมนูหัวข้อประเมินแบบตาราง (ข้อมูลเดิมใน List AppraisalCriteria ยังใช้กับใบเก่าได้)
  const withKpi = (arr) => { const j = arr.indexOf('appraisalCriteria'); arr.splice(j < 0 ? arr.length : j, j < 0 ? 0 : 1, 'pbCriteria', 'kpiCriteria'); return arr; };
  if (!state.isAdmin) return [...withKpi(all.filter((k) => SCHEMA[k].hr)), 'mileage', 'holidays', 'addons'];   // ฝ่ายบุคคลจัดกิจกรรม → เปิด/ปิดฟังก์ชันเสริมได้   // ฝ่ายบุคคลตั้งค่าพาหนะ/วันหยุด/เกณฑ์ KPI ได้
  withKpi(all);
  const i = all.indexOf('projects');
  all.splice(i < 0 ? all.length : i + 1, 0, 'omProjects', 'ppeProjects', 'ppcJobs', 'solarPrices', 'mileage', 'holidays');   // ต่อจากทะเบียนโครงการ
  all.push('addons');   // ท้ายสุด: ฟังก์ชันเสริม
  return all;
}

/** ค่ากลุ่มอาจมาเป็นออบเจ็กต์ (ถ้าคอลัมน์เป็น Choice/Lookup) แปลงเป็นข้อความเสมอ */
function groupVal(r, kBy) {
  const v = r[kBy];
  if (v && typeof v === 'object') return v.LookupValue ?? v.Label ?? v.Value ?? v.Title ?? '';
  return v || '';
}

export async function render(ctx) {
  if (!state.isAdmin && !state.isHR) return `<section class="page"><div class="wrap">
    <h1 class="page-title">${esc(meta.title)}</h1>
    <div class="panel"><div class="empty">
      หน้านี้เปิดให้เฉพาะผู้ดูแลระบบ<br>
      บัญชี <b>${esc(state.user?.email || '')}</b> ไม่อยู่ในรายชื่อผู้ดูแล<br>
      <span class="dim">เพิ่มอีเมลได้ที่ SharePoint List ชื่อ Settings รายการ Admins</span>
    </div></div></div></section>`;

  // ฝ่ายบุคคลที่ไม่ใช่ผู้ดูแล เห็นเฉพาะชุดข้อมูลระบบประเมิน
  const sets = allowedSets();
  key = sets.includes(state.adminSet) ? state.adminSet : sets[0];
  if (VIRTUAL[key]) return shell(sets, await VIRTUAL[key].html());
  s = SCHEMA[key];

  // โหลดชื่อฟอร์มไว้แสดงในตัวเลือกกลุ่ม (เฉพาะชุดที่จัดกลุ่มตาม FormCode)
  if (s.groupBy === 'FormCode' && !Object.keys(formNames).length) {
    try {
      (await list('formCatalog')).forEach((f) => { formNames[f.FormCode] = f.Title; });
    } catch (e) { /* ไม่มีชื่อก็แสดงแค่รหัส */ }
  }

  let loadError = null;
  try {
    rows = await list(s.list);
    // โครงการ O&M แยกไปแก้ที่เมนู 🔧 โครงการ O&M ไม่โชว์ปนในตั้งค่าระบบ
    if (key === 'settings') rows = rows.filter((r) => !VIRTUAL_SETTINGS.includes(String(r.Title || '').trim()));
    if (s.dateDesc) {
      // ประกาศ/ข่าว เรียงจากใหม่ไปเก่า ให้รายการล่าสุดอยู่บนสุด
      const t = (x) => { const d = new Date(x[s.dateDesc]); return isNaN(d) ? null : d.getTime(); };
      rows.sort((a, b) => ((t(b) ?? 0) - (t(a) ?? 0))
        || ((+a[s.sortField] || 0) - (+b[s.sortField] || 0))
        || ((+b.id || 0) - (+a.id || 0)));   // วันที่อ่านไม่ได้ ใช้รายการที่เพิ่มทีหลังขึ้นก่อน
    } else if (s.sortField) {
      // tieDesc: ลำดับเท่ากัน (เช่นยังไม่ได้จัดลำดับ = 0) → วันที่ล่าสุดขึ้นก่อน
      const t = (x) => { const d = new Date(x[s.tieDesc]); return isNaN(d) ? 0 : d.getTime(); };
      rows.sort((a, b) => ((+a[s.sortField] || 0) - (+b[s.sortField] || 0))
        || (s.tieDesc ? (t(b) - t(a)) || ((+b.id || 0) - (+a.id || 0)) : 0));
    }
  } catch (err) {
    console.error(err);
    rows = [];
    loadError = err.message;
  }

  // แบบฟอร์ม: สรุปเส้นทางอนุมัติจาก ApprovalMatrix มาแสดงเป็นคอลัมน์ "ผู้อนุมัติ" (ดูอย่างเดียว)
  if (key === 'formCatalog' && !loadError) await attachRoutes(rows);

  // ชุดที่จัดกลุ่ม เก็บทุกแถวไว้ทำรายการกลุ่ม แล้วแสดงเฉพาะกลุ่มที่เลือก
  allRows = rows;
  let groupList = [];
  if (s.groupBy && !loadError) {
    const seen = [];
    rows.forEach((r) => { const g = groupVal(r, s.groupBy) || '(ไม่ระบุ)'; if (!seen.includes(g)) seen.push(g); });
    groupList = seen.sort();
    activeGroup = groupList.includes(state.adminGroup) ? state.adminGroup : (groupList[0] || '');
    rows = rows.filter((r) => (groupVal(r, s.groupBy) || '(ไม่ระบุ)') === activeGroup);
  }

  return `
  <section class="page page-admin">
    <div class="wrap">
      <h1 class="page-title">${esc(meta.title)}</h1>
      <p class="page-lead">เพิ่ม แก้ไข หรือลบข้อมูลทุกชุดที่แสดงบนเว็บ โดยไม่ต้องแก้ไขโค้ด</p>

      ${state.isAdmin ? `<div class="admin-quick">
        <a class="btn-mini" href="#/health">🩺 ตรวจสุขภาพระบบ</a>
        <span class="dim">ตรวจว่าข้อมูลตั้งต้นครบไหม เช่น อีเมล ผู้บังคับบัญชา เส้นทางอนุมัติ คอลัมน์ใน SharePoint</span>
        <a class="btn-mini" href="#/access">🔐 ตรวจสิทธิ์เข้าถึงเว็บ</a>
        <span class="dim">ใครมีสิทธิ์ใน SharePoint บ้าง · หาคนลาออก คนนอก หรือคนที่ไม่อยู่ในทะเบียน</span>
      </div>` : ''}
      ${state.adminUnconfigured ? `<div class="mock-warning">
        <b>⚠ ยังไม่ได้กำหนดว่าใครเป็นผู้ดูแลระบบ</b>
        ตอนนี้ทุกคนที่ล็อกอินเข้ามาแก้ข้อมูลได้ทั้งหมด
        ไปที่ 🛟 ตั้งค่าระบบ แล้วเพิ่มรายการชื่อ <b>Admins</b>
        ใส่อีเมลผู้ดูแลคั่นด้วยจุลภาค เช่น a@primepower.co.th, b@primepower.co.th
      </div>` : ''}
      ${CONFIG.dataSource !== 'sharepoint' ? `<div class="mock-warning">
        <b>⚠ กำลังใช้ข้อมูลตัวอย่าง ไม่ใช่ข้อมูลจริงจาก SharePoint</b>
        สิ่งที่แก้ในหน้านี้จะหายเมื่อรีเฟรช และไม่ถูกบันทึกลง SharePoint
        แก้ได้ที่ไฟล์ scripts/core/config.js บรรทัด dataSource ให้เป็น 'sharepoint'
      </div>` : ''}

      <div class="admin-layout${state.adminNavHidden ? ' nav-hidden' : ''}">
        <nav class="set-nav">
          ${sets.map((k) => [k, SCHEMA[k] || VIRTUAL[k]]).map(([k, v]) => `
            <button data-set="${k}" aria-current="${key === k ? 'page' : 'false'}">
              <span>${v.icon}</span> ${esc(v.title)}</button>`).join('')}
        </nav>

        <div class="panel">
          <div class="panel-head">
            <button class="nav-toggle" data-navtoggle="1"
              title="${state.adminNavHidden ? 'แสดงเมนูชุดข้อมูล' : 'ซ่อนเมนูเพื่อให้ตารางกว้างขึ้น'}"
              >${state.adminNavHidden ? '☰' : '⟨'}</button>
            ${s.icon} ${esc(s.title)}${s.groupBy && activeGroup
              ? ' · ' + esc(formLabel(activeGroup)) : ''} — ${rows.length} รายการ

            ${key === 'projects' || key === 'directory' ? '<button class="head-btn" data-psync="1" title="เติมชื่อที่ขาดให้โครงการกับบุคลากรตรงกัน (ไม่ลบข้อมูล)">↻ ซิงก์โครงการ ↔ บุคลากร</button>' : ''}
            ${key === 'directory' ? '<button class="head-btn" data-autosort="1" title="เรียงตามฝ่าย → ระดับในผัง → แผนก">⚡ เรียงตามระดับอัตโนมัติ</button>' : ''}
            ${s.readOnly ? '' : '<button class="head-btn" data-new="1">+ เพิ่มรายการ</button>'}</div>
          ${(() => {
            const off = rows.filter((r) => r.IsActive === false).length;
            return off
              ? `<div class="off-note">${off} รายการปิดใช้งานอยู่ จึงไม่แสดงบนหน้าเว็บ
                   แต่ยังนับรวมในตารางนี้</div>` : '';
          })()}
          ${(() => {
            if (!s.groupBy || loadError) return '';
            const orphans = allRows.filter((r) => !groupVal(r, s.groupBy));
            if (!orphans.length) return '';
            return `<div class="mock-warning">
              <b>พบ ${orphans.length} รายการที่ไม่มีค่า ${s.groupBy}</b>
              รายการเหล่านี้จะไม่ผูกกับฟอร์มใด มักเกิดจากตอนวาง CSV คอลัมน์ไม่ตรงกัน<br>
              เลือกฟอร์มที่ถูกต้องด้านล่างแล้วกด "ผูกรายการที่ค้าง" เพื่อเติมให้
              <button class="btn-mini" data-fixgroup="1" style="margin-left:8px">ผูกรายการที่ค้าง (${orphans.length})</button>
            </div>`;
          })()}
          ${s.groupBy && !loadError ? `<div class="group-bar">
            <span class="group-label">เลือก${
              s.groupBy === 'FormCode' ? 'แบบฟอร์ม' : s.labels[s.groupBy] || s.groupBy}:</span>
            <select class="group-select" data-group="1">
              ${[...new Set(allRows.map((r) => groupVal(r, s.groupBy) || '(ไม่ระบุ)'))].sort().map((g) => {
                const label = formLabel(g);
                const n = allRows.filter((r) => (groupVal(r, s.groupBy) || '(ไม่ระบุ)') === g).length;
                return `<option value="${esc(g)}" ${g === activeGroup ? 'selected' : ''}
                  >${esc(label)} (${n})</option>`;
              }).join('')}
            </select>
          </div>` : ''}
          ${loadError ? `<div class="mock-warning">
            <b>โหลดข้อมูลจาก SharePoint ไม่สำเร็จ</b>
            ${esc(loadError)}<br>
            ลองรีเฟรชหน้า หรือออกจากระบบแล้วเข้าใหม่ · เมนูอื่นยังใช้ได้ตามปกติ
          </div>` : ''}
          ${(s.search || (s.facets && s.facets.length)) && !loadError ? `<div class="admin-toolbar">
            ${s.search ? `<input class="admin-q" id="admin-q" type="search" data-keepfocus
              placeholder="ค้นหาในตาราง…" autocomplete="off">` : ''}
            ${(s.facets || []).map((f) => `<select class="facet-select" data-facet="${f}">
              <option value="">${esc(s.labels[f] || f)}: ทั้งหมด</option>
              ${[...new Set(rows.map((r) => String(r[f] ?? '').trim()).filter(Boolean))].sort()
                .map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}
            </select>`).join('')}
            <span class="admin-count-wrap">แสดง <span id="admin-count">${rows.length}</span> / ${rows.length}</span>
          </div>` : ''}
          <div class="table-scroll"><table>
            <thead><tr>${s.sortField ? '<th class="col-no">ลำดับ</th>' : ''}
              ${s.columns.map((c) => `<th data-col="${c}">${esc(s.labels[c] || c)}</th>`).join('')}
              <th class="col-actions"></th></tr></thead>
            <tbody id="admin-tbody">${rows.length ? rows.map((r, i) => `<tr data-id="${r.id}"${r.IsActive === false ? ' class="row-off"' : ''} data-search="${esc(
              s.columns.concat(s.facets || []).map((c) => (r[c] == null ? '' : (typeof r[c] === 'object' ? '' : r[c]))).join(' ').toLowerCase())
            }"${(s.facets || []).map((f) => ` data-f-${f}="${esc(String(r[f] ?? '').trim())}"`).join('')}>
              ${s.sortField ? `<td class="col-no"><span class="drag-handle" draggable="true" data-drag="${r.id}"
                title="กดค้างแล้วลากขึ้น-ลงเพื่อย้ายลำดับ" aria-label="ลากเพื่อย้าย">⠿</span><button class="no-edit" data-pos="${r.id}"
                title="คลิกแล้วพิมพ์ลำดับใหม่ กด Enter">${i + 1}</button>${r.IsActive === false
                  ? '<div class="off-tag" title="ปิดใช้งานอยู่ ไม่แสดงบนหน้าเว็บ">ซ่อนอยู่</div>' : ''}</td>` : ''}
              ${s.columns.map((c) => c === 'PhotoUrl'
                ? `<td class="col-thumb">${r[c] ? `<img data-photo="${esc(r[c])}" alt="">` : '—'}</td>`
                : c === '_route'
                ? `<td data-col="${c}" class="col-route">${(r._steps || []).length
                    ? `<ol class="route-mini">${r._steps.map((x) => `<li><b>${esc(x.name)}</b>${
                        x.who && x.who !== x.name ? ` <span>${esc(x.who)}</span>` : ''}${x.opt ? ' <em>(ไม่บังคับ)</em>' : ''}</li>`).join('')}</ol>`
                    : '<span class="dim">ไม่ต้องอนุมัติ</span>'}</td>`
                : `<td data-col="${c}">${esc(
                typeof r[c] === 'boolean' ? (r[c] ? 'ใช่' : 'ไม่')
                : Array.isArray(r[c]) ? (r[c].length ? r[c].length + ' รายการ' : '—')
                : c === 'Files' ? (toFiles(r[c]).length ? '📎 ' + toFiles(r[c]).length : '—')
                : c === 'At' || c === 'Created' ? (thaiDateTime(r[c]) || '—')   // บันทึกการใช้งาน / วันที่สร้าง ต้องเห็นเวลาด้วย
                : /Date|Updated/.test(c) ? (thaiDateShort(r[c]) || '—')
                : (r[c] ?? '—'))}</td>`).join('')}
              <td class="col-actions">
                ${s.readOnly && !s.deletable ? '<span class="dim">อ่านอย่างเดียว</span>' : ''}
                ${s.sortField ? `<span class="move-group">
                  <button class="btn-move" data-up="${r.id}" title="เลื่อนขึ้น"
                    ${i === 0 ? 'disabled' : ''}>↑</button>
                  <button class="btn-move" data-down="${r.id}" title="เลื่อนลง"
                    ${i === rows.length - 1 ? 'disabled' : ''}>↓</button>
                </span>` : ''}
                ${key === 'announcements' ? `<button class="btn-mini" data-prev="${r.id}" title="ดูว่า Popup ประกาศนี้หน้าตาแบบไหน">👁 ดูตัวอย่าง</button>` : ''}
                ${s.readOnly ? '' : `<button class="btn-mini" data-edit="${r.id}">✎ แก้ไข</button>`}
                ${s.readOnly && !s.deletable ? '' : `<button class="btn-mini danger" data-del="${r.id}">🗑 ลบ</button>`}
              </td></tr>`).join('')
              : `<tr><td colspan="${s.columns.length + (s.sortField ? 2 : 1)}"><div class="empty">ยังไม่มีข้อมูล กด “เพิ่มรายการ” เพื่อเริ่มต้น</div></td></tr>`}
              <tr id="admin-nomatch" style="display:none"><td colspan="${s.columns.length + (s.sortField ? 2 : 1)}"><div class="empty">ไม่พบรายการที่ตรงกับการค้นหา</div></td></tr>
            </tbody>
          </table></div>
          <div class="panel-note">
            ${s.hint ? esc(s.hint) + '<br>' : ''}
            ${s.sortField ? 'จัดลำดับ: <b>ลาก ⠿</b> ขึ้น-ลง · กด ↑ ↓ · หรือคลิกเลขลำดับแล้วพิมพ์ — ผลเปลี่ยนทันทีทุกหน้าที่แสดงข้อมูลชุดนี้ (รายการที่ "ซ่อนอยู่" จะไม่แสดงบนหน้าเว็บ)<br>' : ''}
            ข้อมูลชุดนี้เก็บใน SharePoint List <b>${esc(s.spName || s.list)}</b> ·
            แก้ที่นี่หรือแก้ใน SharePoint โดยตรงก็ได้ ผลลัพธ์เหมือนกัน
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

/**
 * เติมสรุปเส้นทางอนุมัติให้แถวแบบฟอร์ม: r._steps = [{ name, who, opt }] · r._route = ข้อความไว้ค้นหา
 * who = รายชื่อ (ระบุชื่อเจาะจง) หรือประเภทผู้อนุมัติ (+ ประเภทเพิ่มเติม / ฝ่ายที่ระบุ)
 */
async function attachRoutes(forms) {
  const mx = await list('approvalMatrix').catch(() => []);
  const plain = (v) => String((v && typeof v === 'object') ? (v.LookupValue ?? v.Value ?? v.Title ?? '') : (v ?? '')).trim();
  const codeOf = (x) => plain(x.FormCode !== undefined ? x.FormCode
    : x[Object.keys(x).find((k) => /^FormCode\d*$/i.test(k))]);
  const off = (v) => v === false || /^(no|false|0|ไม่)$/i.test(String(v ?? '').trim());
  const yes = (v) => v === true || /^(yes|true|1|ใช่)$/i.test(String(v ?? '').trim());
  const names = (v) => (Array.isArray(v) ? v.map(plain) : String(v || '').split(',').map((x) => x.trim())).filter(Boolean);
  forms.forEach((f) => {
    const code = plain(f.FormCode);
    const steps = mx.filter((x) => codeOf(x) === code && !off(x.IsActive))
      .sort((a, b) => (+a.StepOrder || 0) - (+b.StepOrder || 0));
    f._steps = steps.map((x) => {
      const type = plain(x.ApproverType) || 'ระบุชื่อเจาะจง';
      const dept = plain(x.ApproverDept);
      const also = String(x.AlsoTypes || '').split(',').map((t) => t.trim()).filter(Boolean);
      const who = type === 'ระบุชื่อเจาะจง'
        ? names(x.Approvers).join(', ')
        : [type + (dept && /ฝ่ายที่ระบุ/.test(type) ? ` (${dept})` : ''), ...also].join(' / ');
      return { name: plain(x.StepName) || type, who, opt: yes(x.Optional) };
    });
    f._route = f._steps.map((x) => `${x.name} ${x.who}`).join(' · ');
  });
}

/** ผูกปุ่มนำเข้า CSV และปุ่มดาวน์โหลดไฟล์ตัวอย่าง ในหน้าต่างเพิ่มรายการ */
function bindImport(s) {
  const tpl = $('#csv-template');
  if (tpl) tpl.onclick = () => {
    const keys = [...s.fields.map((f) => f.key), ...(s.sortField ? [s.sortField] : [])];
    downloadText(`${s.spName || s.list}-template.csv`, toCsv(keys, []));
  };

  const picker = $('#csv-in');
  if (!picker) return;
  picker.onchange = async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;

    const table = parseCsv(await file.text());
    if (table.length < 2) { alert('ไฟล์ว่างหรืออ่านไม่ได้'); return; }

    const header = table[0].map((h) => h.trim());
    const known = [...s.fields.map((f) => f.key), ...(s.sortField ? [s.sortField] : [])];
    const matched = header.filter((h) => known.includes(h));
    const ignored = header.filter((h) => !known.includes(h));
    if (!matched.length) {
      alert('ไม่พบคอลัมน์ที่ตรงกับชุดข้อมูลนี้\n\nในไฟล์: ' + header.join(', ') +
        '\n\nที่รองรับ: ' + known.join(', '));
      return;
    }

    const allRows = await list(s.list).catch(() => rows);   // ทั้งชุด ไม่ใช่เฉพาะกลุ่มที่กรองอยู่
    const items = [], dups = [];
    table.slice(1).forEach((line) => {
      const item = {};
      header.forEach((h, i) => {
        const f = s.fields.find((x) => x.key === h) || (h === s.sortField ? { key: h, type: 'number' } : null);
        if (f) item[h] = castValue(f, line[i]);
      });
      // เส้นทางอนุมัติไม่มีช่อง Title ในไฟล์ → ตั้งให้แบบเดียวกับที่หน้าแก้ไขแบบฟอร์มตั้ง (SharePoint บังคับ Title)
      if (s.list === 'approvalMatrix' && !item.Title && item.FormCode) item.Title = `${item.FormCode} · ลำดับ ${item.StepOrder || ''}`.trim();
      // ซ้ำกับของเดิม หรือซ้ำกับแถวก่อนหน้าในไฟล์เดียวกัน → ข้าม
      const clash = findDuplicates(s, item, [...allRows, ...items]).length > 0;
      (clash ? dups : items).push(item);
    });

    if (!confirm(`ไฟล์ ${file.name}\n\nจะเพิ่ม ${items.length} รายการ` +
      (dups.length ? `\nข้ามที่ซ้ำ ${dups.length}` : '') +
      (ignored.length ? `\nข้ามคอลัมน์ที่ไม่รู้จัก: ${ignored.join(', ')}` : '') +
      '\n\nดำเนินการต่อหรือไม่') || !items.length) return;

    let done = 0; const failed = [];
    for (const item of items) {
      try { await create(s.list, item); done++; }
      catch (e) { failed.push(`${item[s.fields[0].key] || '-'} — ${e.message}`); }
    }
    clearCaches(); closeModal(); rerender();
    alert(`นำเข้าสำเร็จ ${done} รายการ` +
      (failed.length ? `\nไม่สำเร็จ ${failed.length}\n${failed.slice(0, 5).join('\n')}` : ''));
  };
}

async function openEditor(key, record) {
  let s = SCHEMA[key];
  // ตั้งค่าที่เป็นรายชื่ออีเมล: เลือกจากทะเบียนบุคลากรแทนการพิมพ์ (กันพิมพ์อีเมลผิด) · บันทึกเป็น "a, b" บรรทัดเดียว
  if (key === 'settings' && record && EMAIL_LIST_SETTINGS.includes(String(record.Title || '').trim())) {
    s = { ...s, fields: s.fields.map((f) => (f.key === 'Value' ? { ...f, type: 'people', full: true, emailsOnly: true,
      label: 'ค่า — เลือกรายชื่อจากทะเบียนบุคลากร', help: 'ติ๊กเลือกคน (กรองตามฝ่าย/ค้นหาชื่อได้) · ระบบเก็บเป็นอีเมลของคนที่เลือก คั่นด้วยจุลภาค' }
      : f.key === 'Title' ? { ...f, help: 'ชื่อค่านี้ใช้อ้างอิงในระบบ ห้ามเปลี่ยน' } : f)) };
  }
  const isNew = !record;
  // รอบประเมิน: เลือกรายชื่อแล้วกรอกข้อมูลทดลองงานและวันลาของแต่ละคนได้ในหน้าต่างเดียวกัน
  const isCycle = key === 'appraisalCycles';
  // แบบฟอร์ม: ตั้งเส้นทางอนุมัติได้ในหน้าต่างเดียวกัน (เขียนลง ApprovalMatrix ให้เอง)
  const isForm = key === 'formCatalog';
  // บุคลากร: ระดับชุดเก่า (5 ชั้น) → เลือกระดับชุดใหม่ที่ตรงกันไว้ให้ กดบันทึกแล้วได้ค่าใหม่เลย
  if (key === 'directory' && record && record.Level) {
    const { LEVELS, levelOf } = await import('./directory.page.js');
    if (!LEVELS.includes(String(record.Level).trim())) record = { ...record, Level: LEVELS[levelOf(record) - 1] };
  }
  openModal({
    title: `${s.icon} ${isCycle ? (isNew ? 'สร้างแบบประเมิน' : 'แก้ไขแบบประเมิน')
      : `${isNew ? 'เพิ่ม' : 'แก้ไข'}${s.title}`}`,
    wide: true,
    body: await formBody(s, record || {})
      + (isCycle ? cycleGridHost() : '')
      + (isForm ? eqManagersHost() + routeHost() + formViewersHost() : '')
      + (isNew && !s.readOnly && !isCycle ? `
        <div class="import-row">
          <span>หรือนำเข้าหลายรายการพร้อมกัน</span>
          <label class="btn-mini" for="csv-in">⬆ นำเข้าจากไฟล์ CSV</label>
          <input type="file" id="csv-in" accept=".csv,text/csv" hidden>
          <button class="btn-mini" id="csv-template">⬇ ดาวน์โหลดไฟล์ตัวอย่าง</button>
        </div>` : '')
,
    footer: `<button class="btn-mini" id="cancel">ยกเลิก</button>
             <button class="btn btn-primary" id="save">${isCycle && isNew ? 'สร้างแบบประเมิน'
               : isNew ? 'เพิ่มรายการ' : 'บันทึกการแก้ไข'}</button>`,
  });
  if (isNew && !s.readOnly && !isCycle) bindImport(s);
  bindDependents(s);
  bindShowFor(s);
  bindPhoto(s);
  bindFiles(s);
  bindFilters(s);
  bindPeoplePickers();
  bindCustomChoices();
  bindChipPickers();
  if (key === 'directory') import('../components/manager-suggest.js').then((m) => m.bindManagerSuggest());
  if (isCycle) bindCycleGrid(record || {});
  if (isForm) { bindEqManagers(record ? record.FormCode : ''); bindRouteEditor(record ? record.FormCode : ''); bindFormViewers(record ? record.FormCode : ''); }
  $('#cancel').onclick = closeModal;
  $('#save').onclick = async (ev) => {
    const data = collect(s);
    if (!data) return;
    // ชื่อผู้ประเมิน/ผู้ตรวจ/ผู้อนุมัติต้องตรงกับทะเบียนบุคลากร ไม่งั้นจะไม่มีใครเปิดใบนั้นได้
    if (isCycle && gridProblems().length) return;
    if (isForm && routeProblems()) return;
    const grid = isCycle ? readCycleGrid() : null;

    const btn = ev.currentTarget;
    const err = $('#form-error');

    // ตรวจค่าซ้ำ: ช่องห้ามซ้ำ (strict) บันทึกไม่ได้ · ช่องอื่นเตือนให้ยืนยัน (admin/duplicates.js)
    // เทียบกับข้อมูลทั้งชุด (ตาราง rows อาจถูกกรองตามกลุ่มอยู่)
    const allRows = await list(s.list).catch(() => rows);
    const stop = confirmDuplicates(s, data, allRows, isNew ? null : record.id);
    if (stop) {
      err.textContent = stop.message;
      err.hidden = false;
      const el = $('#f_' + stop.key);
      if (el) el.focus();
      return;
    }

    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = 'กำลังบันทึก…';

    try {
      // เก็บค่าเดิมไว้ในทะเบียนประวัติก่อน เพื่อให้ย้อนดูความคืบหน้าได้
      if (!isNew && s.history && record) {
        try {
          await create(s.history, {
            Title: record.Title,
            ProjectCode: record.ProjectCode || '',
            PlanProgress: record.PlanProgress ?? 0,
            ActualProgress: record.ActualProgress ?? 0,
            ActualPayment: record.ActualPayment ?? 0,
            Detail: record.Detail || '',
            RecordedDate: record.UpdatedDate || new Date().toISOString(),
            RecordedBy: state.user?.name || '',
          });
        } catch (e) {
          console.warn('บันทึกประวัติไม่สำเร็จ:', e.message);
        }
      }
      if (s.history) data.UpdatedDate = new Date().toISOString();
      // ตั้งค่าที่เป็นรายชื่ออีเมล: ขึ้นบรรทัดใหม่/; /เว้นวรรค → คั่นด้วย ", " บรรทัดเดียว
      // (โฟลว์แจ้งเตือนความคิดเห็นใช้ค่านี้เป็นช่อง To ของอีเมล — มีบรรทัดใหม่ปนจะ error ว่าอีเมลผิดรูปแบบ)
      if (s.list === 'settings' && EMAIL_LIST_SETTINGS.includes(String(data.Title || '').trim()) && typeof data.Value === 'string') {
        data.Value = data.Value.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean).join(', ');
      }

      const res = isNew ? await create(s.list, data)
                        : await update(s.list, record.id, data);
      const sheetFails = isCycle ? await saveCycleSheets(record, data, grid, btn) : [];
      const routeNotes = isForm ? await saveRoute(data.FormCode || (record && record.FormCode)) : [];
      const eqNotes = isForm ? [...await saveEqManagers(), ...await saveFormViewers(data.FormCode || (record && record.FormCode))] : [];
      // โครงการ ↔ บุคลากร: แก้ฝั่งหนึ่ง อีกฝั่งอัปเดตตาม
      const after = { ...(record || {}), ...data };
      const sync = s.list === 'projects' ? syncSummary(await syncFromProject(isNew ? null : record, after), 'ช่องโครงการของบุคลากร')
        : s.list === 'directory' ? syncSummary(await syncFromPerson(isNew ? null : record, after), 'ทีมของโครงการ') : '';
      clearCaches();
      closeModal();
      rerender();
      const notes = [];
      // ช่องหลายค่าที่ SharePoint ยังไม่เปิด Allow multiple values แยกแจ้งต่างหาก (ไม่ใช่คอลัมน์หาย)
      const multiOff = (res && res.skipped || []).filter((x) => /Allow multiple values/.test(x));
      if (multiOff.length) notes.push('บันทึกแล้วแต่ไม่ครบทุกค่า\n  ' + multiOff.join('\n  '));
      if (res && res.skipped) res.skipped = res.skipped.filter((x) => !/Allow multiple values/.test(x));
      // ค่าที่ไม่อยู่ในตัวเลือกของคอลัมน์ Choice (คอลัมน์มีอยู่แล้ว แค่ขาดตัวเลือก)
      const badChoice = (res && res.skipped || []).filter((x) => /ยังไม่มีในตัวเลือก/.test(x));
      if (badChoice.length) notes.push('บันทึกแล้ว แต่บางช่องยังไม่ถูกบันทึก\n  ' + badChoice.join('\n  '));
      if (res && res.skipped) res.skipped = res.skipped.filter((x) => !/ยังไม่มีในตัวเลือก/.test(x));
      if (res && res.skipped && res.skipped.length) {
        notes.push('ยังไม่มีคอลัมน์เหล่านี้ใน List "' + (s.spName || s.list) + '"\n  '
          + res.skipped.join('\n  '));
        // เตือนเป็นพิเศษถ้าช่องที่ใช้จัดกลุ่มถูกข้าม เพราะจะทำให้รายการลอยไม่ผูกกับกลุ่ม
        if (s.groupBy && res.skipped.some((x) => x.startsWith(s.groupBy))) {
          notes.push('⚠ คอลัมน์ ' + s.groupBy + ' หายไป ทำให้รายการนี้ไม่ผูกกับฟอร์มใด\n'
            + '  ต้องเพิ่มคอลัมน์ ' + s.groupBy + ' ใน SharePoint List "' + (s.spName || s.list)
            + '" ก่อน จึงจะใช้งานได้');
        }
      }
      if (res && res.dropped && res.dropped.length) {
        notes.push('SharePoint ปฏิเสธการบันทึกช่องที่เลือกได้หลายค่า\n  '
          + res.dropped.join('\n  ')
          + '\n  ข้อมูลอื่นบันทึกแล้ว ส่วนช่องเหล่านี้ต้องแก้ใน SharePoint โดยตรง');
      }
      notes.push(...eqNotes);
      if (routeNotes.length) {
        notes.push('เส้นทางอนุมัติ: SharePoint ไม่รับบางช่องของ List "ApprovalMatrix"\n  ' + routeNotes.join('\n  ')
          + '\n  ถ้าเป็นช่อง ApproverType ให้เพิ่มตัวเลือก "กรรมการผู้จัดการ", "รองกรรมการผู้จัดการด้านปฏิบัติการ",'
          + ' "รองกรรมการผู้จัดการด้านการเงิน" ในคอลัมน์นั้น (หรือเปลี่ยนเป็น Single line of text) แล้วบันทึกอีกครั้ง');
      }
      if (isCycle && lastSheetWarn.length) notes.push(...lastSheetWarn);
      if (sheetFails.length) {
        notes.push(`สร้างใบประเมินไม่สำเร็จ ${sheetFails.length} ใบ — ข้อมูลในตารางของคนเหล่านี้ยังไม่ถูกบันทึก\n  `
          + sheetFails.slice(0, 10).join('\n  ')
          + '\n  กดบันทึกอีกครั้งเพื่อลองใหม่ หรือกด ↻ ตรวจและสร้างใบที่ยังขาด ในหน้าประเมินผล');
      }
      if (notes.length) alert('บันทึกแล้ว แต่มีข้อสังเกต\n\n' + notes.join('\n\n') + (sync ? '\n\n' + sync : ''));
      else if (sync) alert('บันทึกแล้ว\n\n' + sync);
    } catch (e) {
      console.error(e);
      err.innerHTML = `บันทึกไม่สำเร็จ<br>${esc(e.message)}`;
      err.hidden = false;
      btn.disabled = false;
      btn.textContent = label;
    }
  };
}

/**
 * หลังบันทึกรอบประเมิน: สร้างใบประเมินให้ทุกคนในรายชื่อ แล้วเขียนข้อมูลที่กรอกในตารางลงแต่ละใบ
 * ถ้าเปลี่ยนชื่อรอบ ย้ายใบเดิมไปชื่อใหม่ก่อน ไม่ให้เกิดใบซ้ำ
 */
let lastSheetWarn = [];
async function saveCycleSheets(record, data, grid, btn) {
  lastSheetWarn = [];
  const title = clean(data.Title);
  const oldTitle = record ? clean(record.Title) : '';
  if (oldTitle && oldTitle !== title) {
    for (const r of await sheets(oldTitle)) {
      // eslint-disable-next-line no-await-in-loop
      await update('appraisals', r.id, {
        CycleName: title, Title: `${title} · ${clean(r.EmployeeName)}`,
      });
    }
  }
  const cycle = { ...(record || {}), ...data };
  // สร้างใบเฉพาะรอบที่เปิดอยู่ เหมือนการสร้างอัตโนมัติในหน้าประเมิน
  const res = clean(cycle.Status) === 'เปิด'
    ? await generateSheets(cycle, (d, n) => { btn.textContent = `กำลังสร้างใบประเมิน ${d}/${n}…`; })
    : { failed: [] };
  // รอบเปิดขั้นหัวหน้าประเมิน แต่ยังมีใบค้างขั้นประเมินตนเอง (สร้างไว้ก่อนเปลี่ยนขั้น) → ถามว่าจะข้ามไปเลยไหม
  if (clean(cycle.Status) === 'เปิด' && clean(cycle.Stage) === S_MGR) {
    const stuck = waitingSelf(await sheets(title));
    if (stuck.length && confirm(`มีใบประเมิน ${stuck.length} ใบที่ยังอยู่ขั้น "ประเมินตนเอง" `
      + `(${stuck.map((r) => clean(r.EmployeeName)).slice(0, 5).join(', ')}${stuck.length > 5 ? ' …' : ''})\n\n`
      + 'ตกลง = ข้ามขั้นประเมินตนเอง ส่งให้หัวหน้าประเมินเลย\n'
      + 'ยกเลิก = คงไว้ ให้พนักงานประเมินตนเองก่อน (ส่งตามหลังได้)')) {
      await skipSelf(stuck, state.user?.name || state.user?.email || 'ผู้ดูแลระบบ',
        (d, n) => { btn.textContent = `กำลังส่งให้หัวหน้าประเมิน ${d}/${n}…`; });
    }
  }
  if (grid) {
    await saveCycleGrid(await sheets(title), grid,
      (d, n) => { btn.textContent = `กำลังบันทึกข้อมูลผู้ถูกประเมิน ${d}/${n}…`; });
  }
  lastSheetWarn = res.warn || [];
  return res.failed;
}

/** หน้าแบบย่อสำหรับเมนูพิเศษ (VIRTUAL): หัวหน้า + เมนูชุดข้อมูล + แผงของเมนูนั้น */
function shell(sets, panel) {
  return `
  <section class="page page-admin">
    <div class="wrap">
      <h1 class="page-title">${esc(meta.title)}</h1>
      <p class="page-lead">เพิ่ม แก้ไข หรือลบข้อมูลทุกชุดที่แสดงบนเว็บ โดยไม่ต้องแก้ไขโค้ด</p>
      <div class="admin-layout">
        <nav class="set-nav">
          ${sets.map((k) => [k, SCHEMA[k] || VIRTUAL[k]]).map(([k, v]) => `
            <button data-set="${k}" aria-current="${key === k ? 'page' : 'false'}">
              <span>${v.icon}</span> ${esc(v.title)}</button>`).join('')}
        </nav>
        <div class="panel">${panel}</div>
      </div>
    </div>
  </section>`;
}

function formLabel(code) {
  return formNames[code] ? `${code} · ${formNames[code]}` : code;
}

export function mount(ctx) {
  if (VIRTUAL[key]) {
    onClick('set', (k) => {
      if (VIRTUAL[key].unsaved() && !confirm(`ยังไม่ได้บันทึก${VIRTUAL[key].label}ที่แก้ไว้ ออกจากหน้านี้เลยไหม?`)) return;
      setState({ adminSet: k, adminGroup: '' });
    });
    VIRTUAL[key].bind();
    return;
  }
  hydratePhotos($('#app'));

  // ค้นหา + ตัวกรอง ฝ่าย/แผนก แบบกรองในที่ (ไม่รีเฟรชทั้งหน้า เคอร์เซอร์ไม่หลุด)
  const q = $('#admin-q');
  const facetSels = $$('.facet-select');
  if (q || facetSels.length) {
    const applyFilter = () => {
      const term = (q?.value || '').trim().toLowerCase();
      const picked = {};
      facetSels.forEach((se) => { if (se.value) picked[se.dataset.facet] = se.value; });
      let shown = 0;
      $$('#admin-tbody tr[data-search]').forEach((tr) => {
        let ok = !term || tr.dataset.search.includes(term);
        for (const k in picked) { if (tr.getAttribute('data-f-' + k) !== picked[k]) ok = false; }
        tr.style.display = ok ? '' : 'none';
        if (ok) shown += 1;
      });
      const nm = $('#admin-nomatch'); if (nm) nm.style.display = shown ? 'none' : '';
      const c = $('#admin-count'); if (c) c.textContent = shown;
    };
    if (q) q.oninput = applyFilter;
    facetSels.forEach((se) => { se.onchange = applyFilter; });
  }

  onClick('set', (k) => setState({ adminSet: k, adminGroup: '' }));

  const gsel = $('.group-select');
  if (gsel) gsel.onchange = () => setState({ adminGroup: gsel.value });

    onClick('new', () => openEditor(key, null));
    onClick('psync', async (_, btn) => {
      if (!confirm('ตรวจให้โครงการกับบุคลากรตรงกันทั้งหมด\n\n'
        + '• คนที่ติ๊กโครงการไว้แต่ยังไม่อยู่ในทีม → เพิ่มเข้าทีมโครงการ\n'
        + '• คนที่อยู่ในทีม/เป็นผู้รับผิดชอบ แต่ช่องโครงการยังไม่มี → เพิ่มโครงการให้\n\n'
        + 'ระบบเติมเฉพาะที่ขาด ไม่ลบข้อมูลใด ๆ · ต้องการทำต่อหรือไม่')) return;
      btn.disabled = true;
      const { reconcileAll } = await import('../services/project-sync.js');
      try {
        const r = await reconcileAll((d, t) => { btn.textContent = `กำลังซิงก์ ${d}/${t}…`; });
        clearCaches(); rerender();
        alert(r.done.length || r.failed.length
          ? `ซิงก์แล้ว ${r.done.length} รายการ${r.failed.length ? ` · ไม่สำเร็จ ${r.failed.length}` : ''}\n\n`
            + [...r.done, ...r.failed].slice(0, 25).join('\n') + (r.done.length + r.failed.length > 25 ? '\n…' : '')
          : 'โครงการกับบุคลากรตรงกันอยู่แล้ว ไม่มีอะไรต้องแก้');
      } catch (e) { alert('ซิงก์ไม่สำเร็จ — ' + e.message); btn.disabled = false; }
    });
  onClick('group', () => {}); // select ใช้ onchange แยกด้านล่าง
  onClick('prev', (id) => previewAnnouncement(rows.find((r) => String(r.id) === String(id))));
  onClick('edit', (id) => openEditor(key, rows.find((r) => String(r.id) === String(id))));
  /** สลับลำดับกับแถวข้างเคียง แล้วเขียนเลขลำดับใหม่ทั้งคู่ */
  const f = s.sortField;

  /** เขียนเลขลำดับใหม่เฉพาะแถวที่เปลี่ยน ทีละไม่เกิน 6 รายการพร้อมกัน กัน SharePoint ปฏิเสธ */
  const saveOrder = async (order, onProgress = () => {}) => {
    const changed = order.map((r, k) => ({ r, n: k + 1 })).filter(({ r, n }) => +r[f] !== n);
    let done = 0;
    for (let k = 0; k < changed.length; k += 6) {
      const res = await Promise.all(changed.slice(k, k + 6).map(({ r, n }) => update(s.list, r.id, { [f]: n })));
      // ไม่มีคอลัมน์ลำดับใน SharePoint → ลำดับบันทึกไม่ได้ แจ้งครั้งเดียวแล้วหยุด (ไม่งั้นดูเหมือนกดแล้วไม่เกิดอะไร)
      if (res.some((x) => x && (x.skipped || []).includes(f))) {
        clearCaches(); rerender();
        alert(`จัดลำดับไม่ได้ — List "${s.spName || s.list}" ใน SharePoint ยังไม่มีคอลัมน์ ${f}\n\nเพิ่มคอลัมน์ชื่อ ${f} ชนิด Number แล้วลองใหม่`);
        return;
      }
      done = Math.min(changed.length, k + 6);
      onProgress(done, changed.length);
    }
    clearCaches();
    rerender();
  };

  /** แถวที่มองเห็นอยู่บนจอ (หลังค้นหา/กรองฝ่าย) เรียงตามที่แสดง */
  const visibleIds = () => [...$$('#admin-tbody tr[data-id]')]
    .filter((tr) => tr.style.display !== 'none').map((tr) => tr.dataset.id);

  /** ย้ายแถวไปอยู่ลำดับที่ n (นับจากแถวที่เห็นบนจอ) คนอื่นเลื่อนตามให้เอง */
  const moveTo = async (id, n) => {
    const vis = visibleIds();
    const from = vis.indexOf(String(id));
    const to = Math.max(0, Math.min(vis.length - 1, n - 1));
    if (from < 0 || from === to) { rerender(); return; }

    const order = allRows.slice();
    const item = order.find((r) => String(r.id) === String(id));
    order.splice(order.indexOf(item), 1);
    let at = order.findIndex((r) => String(r.id) === vis[to]);
    if (to > from) at += 1;                 // ย้ายลง: วางหลังแถวเป้าหมาย
    order.splice(at, 0, item);
    await saveOrder(order);
  };

  // ลูกศรเลื่อนทีละขั้น เทียบกับแถวถัดไปที่เห็นบนจอ (ไม่ข้ามไปสลับกับฝ่ายอื่นที่ถูกซ่อน)
  const move = (id, step) => {
    const pos = visibleIds().indexOf(String(id));
    if (pos >= 0) moveTo(id, pos + 1 + step);
  };
  onClick('up', (id) => move(id, -1));
  onClick('down', (id) => move(id, 1));

  /* ลากจับ ⠿ ขึ้น-ลงเพื่อย้ายลำดับ — ปล่อยแล้วบันทึกลำดับใหม่ทันที (ใช้ moveTo ตัวเดียวกับปุ่ม ↑ ↓) */
  const tbody = $('#admin-tbody');
  if (f && tbody) {
    let dragId = null;
    const clearMarks = () => $$('#admin-tbody tr.drop-before, #admin-tbody tr.drop-after')
      .forEach((tr) => tr.classList.remove('drop-before', 'drop-after'));
    $$('[data-drag]').forEach((h) => {
      h.ondragstart = (e) => {
        dragId = h.dataset.drag;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragId);
        const tr = h.closest('tr');
        tr.classList.add('dragging');
        try { e.dataTransfer.setDragImage(tr, 20, 20); } catch (err) { /* บางเบราว์เซอร์ไม่รองรับ */ }
      };
      h.ondragend = () => { dragId = null; clearMarks(); $$('#admin-tbody tr.dragging').forEach((tr) => tr.classList.remove('dragging')); };
    });
    tbody.ondragover = (e) => {
      const tr = e.target.closest('tr[data-id]');
      if (!dragId || !tr) return;
      e.preventDefault();
      const r = tr.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      clearMarks();
      if (tr.dataset.id !== dragId) tr.classList.add(after ? 'drop-after' : 'drop-before');
    };
    tbody.ondragleave = (e) => { if (!tbody.contains(e.relatedTarget)) clearMarks(); };
    tbody.ondrop = (e) => {
      e.preventDefault();
      const tr = e.target.closest('tr[data-id]');
      const id = dragId;
      clearMarks();
      if (!id || !tr || tr.dataset.id === id) return;
      const vis = visibleIds().filter((x) => x !== id);          // ลำดับบนจอโดยไม่นับแถวที่ลาก
      const r = tr.getBoundingClientRect();
      let at = vis.indexOf(tr.dataset.id) + (e.clientY > r.top + r.height / 2 ? 1 : 0);
      tr.closest('tbody').style.opacity = '.6';                  // บอกว่ากำลังบันทึก
      moveTo(id, at + 1);
    };
  }

  // คลิกเลขลำดับ → พิมพ์ตำแหน่งใหม่
  onClick('pos', (id, el) => {
    const cur = visibleIds().indexOf(String(id)) + 1;
    const input = document.createElement('input');
    input.type = 'number'; input.min = 1; input.value = cur;
    input.className = 'no-input';
    el.replaceWith(input);
    input.focus(); input.select();
    let finished = false;
    const commit = () => {
      if (finished) return; finished = true;
      const n = parseInt(input.value, 10);
      if (!n || n === cur) { rerender(); return; }
      input.disabled = true;
      moveTo(id, n);
    };
    input.onkeydown = (e) => {
      if (e.key === 'Enter') commit();
      if (e.key === 'Escape') { finished = true; rerender(); }
    };
    input.onblur = commit;
  });

  // เรียงบุคลากรอัตโนมัติ: ฝ่าย → ระดับในผัง → แผนก → ลำดับเดิม → ชื่อ
  onClick('autosort', async (_, btn) => {
    if (!confirm('เรียงบุคลากรทั้งหมดใหม่ตามฝ่าย → ระดับในผัง → แผนก ?\n'
      + 'ลำดับที่จัดมือไว้จะถูกแทนที่ (คนระดับเดียวกันในแผนกเดียวกันยังคงลำดับเดิม)')) return;
    const { levelOf } = await import('./directory.page.js');
    const [deps, secs] = await Promise.all([list('departments').catch(() => []), list('sections').catch(() => [])]);
    const rank = (arr) => {
      const m = new Map();
      arr.slice().sort((a, b) => (+a.SortOrder || 0) - (+b.SortOrder || 0))
        .forEach((x, i) => m.set(String(x.Title).trim(), i));
      return (v) => (m.has(String(v || '').trim()) ? m.get(String(v || '').trim()) : 9999);
    };
    const dRank = rank(deps); const sRank = rank(secs);
    const order = allRows.slice().sort((a, b) =>
      (dRank(a.Department) - dRank(b.Department))
      || (levelOf(a) - levelOf(b))
      || (sRank(a.Section) - sRank(b.Section))
      || ((+a[f] || 0) - (+b[f] || 0))
      || String(a.Title || '').localeCompare(String(b.Title || ''), 'th'));
    btn.disabled = true;
    await saveOrder(order, (d, t) => { btn.textContent = `กำลังบันทึก ${d}/${t}…`; });
  });

  onClick('del', async (id) => {
    const r = rows.find((x) => String(x.id) === String(id));
    if (!r) return;
    // ใบประเมิน: บอกรายละเอียดให้ชัดก่อนลบ (คะแนน/ลายเซ็น/ประวัติในใบหายทั้งหมด)
    const ask = s.list === 'appraisals'
      ? `ลบใบประเมินนี้ใช่หรือไม่\n\nผู้ถูกประเมิน: ${r.EmployeeName || '—'}\nรอบ: ${r.CycleName || '—'}\nชุดแบบประเมิน: ${r.FormSet || '—'}\nสถานะ: ${r.Status || '—'}\n\nคะแนน ลายเซ็น และประวัติในใบนี้จะหายทั้งหมด กู้คืนไม่ได้`
      : `ต้องการลบ "${r.Title}" ออกจาก${s.title} ใช่หรือไม่`;
    if (!confirm(ask)) return;
    try {
      await remove(s.list, id);
      const sync = s.list === 'projects' ? syncSummary(await syncFromProject(r, null), 'ช่องโครงการของบุคลากร')
        : s.list === 'directory' ? syncSummary(await syncFromPerson(r, null), 'ทีมของโครงการ') : '';
      clearCaches();
      rerender();
      if (sync) alert('ลบแล้ว\n\n' + sync);
    } catch (e) {
      console.error(e);
      alert('ลบไม่สำเร็จ — ' + e.message);
    }
  });
}

/**
 * เปิดฟอร์มแก้ไขโครงการจากที่อื่น (เช่นหน้าแดชบอร์ด)
 * เป็นฟังก์ชันอิสระที่ไม่พึ่งตัวแปรของหน้า admin จึงเรียกจากหน้าอื่นได้
 * เก็บประวัติค่าเดิมและเติม UpdatedDate เหมือนแก้ในหน้าจัดการข้อมูล
 */
export async function openProjectEditor(record, onSaved) {
  const sc = SCHEMA.projects;

  openModal({
    title: `${sc.icon} อัปเดตโครงการ`,
    wide: true,
    body: await formBody(sc, record || {}),
    footer: `<button class="btn-mini" id="pe-cancel">ยกเลิก</button>
             <button class="btn btn-primary" id="pe-save">บันทึกการแก้ไข</button>`,
  });

  bindDependents(sc);
  bindPhoto(sc);
  bindFiles(sc);
  bindFilters(sc);
  bindPeoplePickers();

  $('#pe-cancel').onclick = closeModal;
  $('#pe-save').onclick = async (ev) => {
    const data = collect(sc);
    if (!data) return;
    // ตรวจชื่อ/รหัสโครงการซ้ำเหมือนหน้าจัดการข้อมูล
    const all = await list(sc.list).catch(() => []);
    const stop = confirmDuplicates(sc, data, all, record ? record.id : null);
    if (stop) { const el = $('#f_' + stop.key); if (el) el.focus(); return; }
    const btn = ev.currentTarget;
    btn.disabled = true;
    btn.textContent = 'กำลังบันทึก…';
    try {
      // เก็บค่าเดิมลงประวัติก่อนเขียนทับ
      if (sc.history && record) {
        try {
          await create(sc.history, {
            Title: record.Title, ProjectCode: record.ProjectCode || '',
            PlanProgress: record.PlanProgress ?? 0, ActualProgress: record.ActualProgress ?? 0,
            ActualPayment: record.ActualPayment ?? 0, Detail: record.Detail || '',
            RecordedDate: record.UpdatedDate || new Date().toISOString(),
            RecordedBy: state.user?.name || '',
          });
        } catch (e) { console.warn('บันทึกประวัติไม่สำเร็จ:', e.message); }
      }
      data.UpdatedDate = new Date().toISOString();
      const res = await update(sc.list, record.id, data);
      const sync = syncSummary(await syncFromProject(record, { ...record, ...data }), 'ช่องโครงการของบุคลากร');
      const lost = [...((res && res.skipped) || []), ...((res && res.dropped) || [])];
      clearCaches();
      closeModal();
      const msg = [lost.length ? 'บางช่องยังไม่ถูกบันทึก\n  ' + lost.join('\n  ') : '', sync].filter(Boolean).join('\n\n');
      if (msg) alert('บันทึกแล้ว\n\n' + msg);
      if (onSaved) onSaved();
    } catch (e) {
      console.error(e);
      const err = $('#form-error');
      if (err) { err.innerHTML = `บันทึกไม่สำเร็จ<br>${esc(e.message)}`; err.hidden = false; }
      btn.disabled = false;
      btn.textContent = 'บันทึกการแก้ไข';
    }
  };
}
