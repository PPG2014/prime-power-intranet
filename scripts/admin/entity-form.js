/** ฟอร์มเพิ่ม/แก้ไขที่ใช้ร่วมทุกชุดข้อมูล ขับเคลื่อนด้วย SCHEMA */
import { esc, $, $$ } from '../core/dom.js';
import { list } from '../services/data.js';
import { settings } from '../utils/settings.js';
import { CONFIG } from '../core/config.js';
import { uploadPhoto, uploadFile, kb, fileSize, fileKind, hydratePhotos } from '../services/photos.js';

/** รูปที่เลือกไว้ในฟอร์มที่เปิดอยู่ เก็บเป็น data URL */
let draftPhotos = {};   // ลิงก์รูปของแต่ละช่อง แยกตาม key (รูปภาพ/ลายเซ็น ใช้คนละช่อง)
/** ไฟล์แนบของฟอร์มที่เปิดอยู่ */
let draftFiles = [];

/** ค่าหลายรายการอาจมาเป็นอาร์เรย์ (จาก SharePoint) หรือสตริงคั่นจุลภาค (จากข้อมูลตัวอย่าง) */
/** ค่าจาก SharePoint มาเป็น ISO ส่วนช่อง input ต้องการ YYYY-MM-DD */
export const toDateInput = (v) => {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d)) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** ไฟล์แนบเก็บเป็น JSON ในคอลัมน์ข้อความ แปลงกลับให้ปลอดภัยแม้ข้อมูลเสีย */
export const toFiles = (v) => {
  if (Array.isArray(v)) return v;
  try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; }
  catch (e) { return []; }
};
/** รายการแนบที่เป็นลิงก์ (เช่น Google Drive / OneDrive) — เก็บรวมในช่องไฟล์แนบ kind = 'LINK' */
export const isLink = (a) => !!a && a.kind === 'LINK';
/** ชื่อโดเมนของลิงก์ (แสดงเป็นข้อมูลประกอบ) */
export const linkHost = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };

/**
 * ค่าหลายรายการอาจมาได้สามแบบ
 * อาร์เรย์ของข้อความ, อาร์เรย์ของออบเจ็กต์จาก SharePoint, หรือสตริงคั่นจุลภาค
 * ต้องคลี่ให้เป็นอาร์เรย์ของข้อความเสมอ ไม่งั้นเทียบกับตัวเลือกในฟอร์มไม่ตรง
 * แล้วเครื่องหมายถูกที่เคยติ๊กไว้จะหายไปตอนเปิดแก้ไข
 */
/** ช่องติ๊กแบบเลือกได้ข้อเดียว (data-single): ติ๊กข้อหนึ่ง ข้ออื่นในกลุ่มหลุดเอง */
document.addEventListener('change', (ev) => {
  const box = ev.target.closest && ev.target.closest('[data-single]');
  if (!box || !ev.target.checked) return;
  box.querySelectorAll('input[type=checkbox]').forEach((i) => { if (i !== ev.target) i.checked = false; });
});

export const toArray = (v) => {
  const raw = Array.isArray(v)
    ? v
    : String(v || '').split(',').map((x) => x.trim());

  return raw
    .map((x) => (x && typeof x === 'object'
      ? (x.LookupValue ?? x.Label ?? x.Title ?? x.DisplayName ?? x.Email ?? '')
      : x))
    .filter(Boolean);
};

/**
 * คืนตัวเลือกเป็น [{ value, label }]
 * ถ้าช่องนี้ผูกกับช่องอื่น (dependsOn) จะกรองให้เหลือเฉพาะที่ตรงกับค่าของช่องแม่
 */
export async function optionsFor(field, parentValue) {
  // emptyChoice: เริ่มเป็น "ยังไม่เลือก" (ช่องบังคับกรอกจะเตือนตอนบันทึก) แทนการเลือกตัวแรกให้เอง
  if (field.type === 'choice') return [...(field.emptyChoice ? [{ value: '', label: field.emptyChoice }] : []), ...field.options.map((o) => ({ value: o, label: o }))];
  if (field.type !== 'lookup') return [];

  let rows = (await list(field.from))
    .filter((r) => r.IsActive !== false)
    .sort((a, b) => (+a.SortOrder || 0) - (+b.SortOrder || 0));

  // allOptions: ใช้ dependsOn แค่คุมการแสดงช่อง แต่ตัวเลือกไม่กรองตามฝ่าย (เช่น โครงการ ใช้ได้ทุกฝ่ายที่ไปประจำโครงการ)
  if (field.dependsOn && !field.allOptions) {
    if (!parentValue) {
      rows = [];
    } else {
      /**
       * คอลัมน์ Lookup ใน SharePoint บางครั้ง Graph ส่งกลับมาเป็นเลข id
       * ในคีย์ที่ลงท้ายด้วย LookupId แทนที่จะเป็นชื่อ จึงต้องเทียบทั้งสองแบบ
       */
      let ids = [];
      if (field.matchList) {
        const parents = await list(field.matchList);
        ids = parents.filter((x) => x.Title === parentValue).map((x) => String(x.id));
      }
      const idKey = field.matchField + 'LookupId';
      rows = rows.filter((r) =>
        r[field.matchField] === parentValue ||
        (r[idKey] !== undefined && ids.includes(String(r[idKey]))));
    }
  }

  const vf = field.valueField || 'Title';
  const opts = rows.map((r) => ({
    value: r[vf],
    label: field.labelWith && r[field.labelWith] && field.labelWith !== vf
      ? `${r[vf]} · ${r[field.labelWith]}` : r[vf],
  }));
  return field.allowEmpty ? [{ value: '', label: '— ไม่ระบุ —' }, ...opts] : opts;
}

/** สร้างรายการ <option> พร้อมเก็บค่าเดิมที่ไม่มีในรายการไว้ให้เห็น */
export function optionHtml(opts, value, emptyHint) {
  const known = opts.some((o) => o.value === value);
  const extra = !known && value
    ? `<option value="${esc(value)}" selected>${esc(value)} (ค่าเดิมที่ไม่มีในรายการ)</option>` : '';
  const body = opts.map((o) =>
    `<option value="${esc(o.value)}" ${o.value === value ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  if (!extra && !opts.filter((o) => o.value).length && emptyHint)
    return `<option value="">${esc(emptyHint)}</option>`;
  return extra + body;
}

/** ช่องที่แสดงเฉพาะบางฝ่าย เช่นช่องโครงการ — อ่านรายชื่อฝ่ายจากตั้งค่าระบบ */
export async function fieldVisible(field, record) {
  // แสดงตามค่าของช่องอื่นในฟอร์ม เช่น ช่อง KPI แสดงเฉพาะเมื่อเลือกชุดแบบประเมิน KPI
  if (field.showFor) return !!field.showFor.test(String(record[field.showFor.key] ?? '').trim());
  if (!field.showIfDeptIn) return true;
  const cfg = await settings();
  const allow = String(cfg[field.showIfDeptIn] || '')
    .split(',').map((x) => x.trim()).filter(Boolean);
  return allow.includes(record[field.dependsOn || 'Department']);
}

export async function formBody(schema, record = {}) {
  // ป้ายช่องที่ตั้งชื่อเองได้ในตั้งค่าระบบ (labelSetting) เช่น Site Manager → SiteManagerLabel
  if (schema.fields.some((f) => f.labelSetting)) {
    const { settings } = await import('../utils/settings.js');
    const st = await settings().catch(() => ({}));
    schema = { ...schema, fields: schema.fields.map((f) => (f.labelSetting && String(st[f.labelSetting] || '').trim()
      ? { ...f, label: String(st[f.labelSetting]).trim() } : f)) };
  }
  const parts = [];
  for (const f of schema.fields) {
    const id = 'f_' + f.key;
    const v = record[f.key] ?? '';
    const help = f.help ? `<div class="field-help">${esc(f.help)}</div>` : '';
    let input;

    if (f.type === 'files') {
      draftFiles = toFiles(v);
      input = `<div class="file-field">
        <div class="file-list" id="${id}_list"></div>
        <div class="file-btns"><label class="btn-mini upload-btn" for="${id}_input">+ แนบไฟล์</label>${f.links
          ? `<button type="button" class="btn-mini" id="${id}_linkbtn">🔗 + แนบลิงก์</button>` : ''}</div>
        ${f.links ? `<div class="link-add" id="${id}_linkbox" hidden>
          <input type="url" id="${id}_linkurl" placeholder="วางลิงก์ เช่น https://drive.google.com/…">
          <input type="text" id="${id}_linkname" placeholder="ชื่อที่แสดง (ไม่ใส่ก็ได้)">
          <div class="link-add-acts"><button type="button" class="btn-mini primary" id="${id}_linkok">เพิ่มลิงก์</button>
          <button type="button" class="btn-mini" id="${id}_linkcancel">ยกเลิก</button></div></div>` : ''}
        <input type="file" id="${id}_input" multiple hidden
          accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.dwg">
        <div class="photo-status" id="${id}_status"></div>
      </div>
      <input type="hidden" id="${id}">`;
    } else if (f.type === 'photo') {
      draftPhotos[f.key] = v || '';
      input = `<div class="photo-field">
        <div class="photo-preview${f.keepRatio ? ' keep' : ''}" id="${id}_prev">${v
          ? `<img data-photo="${esc(v)}" alt="">` : '<span>ยังไม่มีรูป</span>'}</div>
        <div class="photo-actions">
          <label class="btn-mini upload-btn" for="${id}_file">เลือกรูป</label>
          <input type="file" id="${id}_file" accept="image/*" hidden>
          <button type="button" class="btn-mini danger" id="${id}_clear">ลบรูป</button>
        </div>
        <div class="photo-status" id="${id}_status"></div>
        <div class="field-help">${f.sign
          ? 'เซ็นบนกระดาษขาวแล้วถ่ายรูป หรือใช้ไฟล์ PNG/JPG ได้เลย ไม่ต้องตัดรูปมาก่อน<br>ระบบตัดขอบว่าง ปรับพื้นเป็นสีขาว และจัดลายเซ็นไว้กลางกรอบขนาดเดียวกันทุกคน'
          : f.keepRatio ? 'ระบบคงสัดส่วนเดิม (ไม่ครอป) เติมพื้นขาว และย่อให้อัตโนมัติ'
          : 'รูปติดบัตรแนวตั้ง ถ่ายจากมือถือได้เลย ไม่ต้องย่อมาก่อน<br>ระบบครอปเป็นสัดส่วน 3:4 และย่อให้อัตโนมัติ'}</div>
      </div>
      <input type="hidden" id="${id}">`;
    } else if (f.type === 'multilookup') {
      const opts = await optionsFor({ ...f, type: 'lookup', allowEmpty: false },
        f.dependsOn ? record[f.dependsOn] : undefined);
      const chosen = toArray(v);
      // chips: ช่องพิมพ์ค้นหา + ป้ายรายการที่เลือก แทนรายการติ๊กยาว ๆ
      // ช่องติ๊กจริงยังอยู่แต่ซ่อนไว้ การบันทึก (collect) จึงทำงานเหมือนเดิมทุกอย่าง
      const chipUi = f.chips ? `<div class="chip-pick" data-chips="${id}">
          <div class="chip-sel"></div>
          <input class="chip-q" list="${id}_dl" placeholder="${esc(f.placeholder || 'พิมพ์ค้นหาแล้วเลือก (เลือกได้หลายรายการ)')}" autocomplete="off">
          <datalist id="${id}_dl">${opts.map((o) => `<option value="${esc(o.label)}"></option>`).join('')}</datalist>
        </div>` : '';
      input = `${chipUi}${f.searchable && !f.chips
        ? `<input class="check-filter" data-filter="${id}"
             placeholder="พิมพ์เพื่อกรองรายชื่อ" autocomplete="off">` : ''}
        <div class="check-list" id="${id}"${f.chips ? ' hidden' : ''}>
        ${opts.length ? opts.map((o) => `<label class="check-item">
          <input type="checkbox" value="${esc(o.value)}"
            ${chosen.includes(o.value) ? 'checked' : ''}>
          <span>${esc(o.label)}</span></label>`).join('')
          : `<div class="check-empty">${esc(f.emptyHint || '— ไม่มีตัวเลือก —')}</div>`}
      </div>`;
    } else if (f.type === 'checks') {
      // ติ๊กได้หลายข้อจากตัวเลือกคงที่ · เก็บเป็นข้อความคั่นด้วย ", " (คอลัมน์ Single line of text)
      const chosen = String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
      // single: เลือกได้ข้อเดียว — ติ๊กข้อหนึ่ง ข้ออื่นหลุดเอง (กดซ้ำเพื่อเอาออกได้)
      input = `<div class="check-list check-inline" id="${id}"${f.single ? ' data-single="1"' : ''}>${f.options.map((o) => `<label class="check-item">
          <input type="checkbox" value="${esc(o)}" ${chosen.includes(o) ? 'checked' : ''}>
          <span>${esc((f.labels && f.labels[o]) || o)}</span></label>`).join('')}</div>`;
    } else if (f.type === 'people') {
      // เลือกบุคลากรจากทะเบียน กรองตามฝ่ายและค้นหาชื่อได้ เก็บเป็นอีเมลบรรทัดละคน
      const staff = (await list('directory').catch(() => []))
        .filter((x) => x.IsActive !== false && (!f.emailsOnly || String(x.Email || '').includes('@')))
        .sort((a, b) => String(a.Department || '').localeCompare(String(b.Department || ''), 'th')
          || String(a.Title || '').localeCompare(String(b.Title || ''), 'th'));
      // ค่าเดิมคั่นได้ทั้งบรรทัดใหม่ จุลภาค และ ; (ตั้งค่าระบบที่เป็นรายชื่ออีเมลเก็บแบบ "a, b")
      const raw = String(v || '').split(/\r?\n|[,;]/).map((x) => x.trim()).filter(Boolean);
      const picked = new Set(raw.map((x) => x.toLowerCase()));
      const on = (p) => picked.has(String(p.Email || '').trim().toLowerCase())
        || picked.has(String(p.Title || '').trim().toLowerCase());
      const depts = [...new Set(staff.map((p) => String(p.Department || '').trim()).filter(Boolean))];
      // ค่าเดิมที่ไม่มีในทะเบียน (เช่น บัญชีกลางของระบบ) ยังคงไว้ ไม่หายตอนบันทึก — เอาติ๊กออกได้
      const known = new Set(staff.flatMap((p) => [String(p.Email || '').trim().toLowerCase(), String(p.Title || '').trim().toLowerCase()]));
      const others = raw.filter((x) => !known.has(x.toLowerCase()));

      input = `<div class="people-pick" id="${id}">
        <div class="people-tools">
          <select class="people-dept"><option value="">ทุกฝ่าย</option>
            ${depts.map((d) => `<option>${esc(d)}</option>`).join('')}</select>
          <input class="people-q" placeholder="พิมพ์ชื่อเพื่อค้นหา" autocomplete="off">
          <span class="people-count"></span>
        </div>
        <div class="check-list people-list">
          ${others.map((x) => `<label class="check-item" data-dept="">
            <input type="checkbox" value="${esc(x)}" checked>
            <span>${esc(x)}<span class="dim"> · ไม่อยู่ในทะเบียนบุคลากร</span></span></label>`).join('')}
          ${staff.map((p) => `<label class="check-item" data-dept="${esc(String(p.Department || '').trim())}">
            <input type="checkbox" value="${esc(p.Email || p.Title)}" ${on(p) ? 'checked' : ''}>
            <span>${esc(p.Title)}<span class="dim"> · ${esc(p.Position || '')}${
              p.Section ? ` · ${esc(p.Section)}` : ''}</span></span></label>`).join('')}
        </div>
        <div class="people-actions">
          <button type="button" class="btn-mini" data-people-all>เลือกทั้งหมดที่เห็น</button>
          <button type="button" class="btn-mini" data-people-none>ล้างการเลือก</button>
        </div>
      </div>`;
    } else if (f.type === 'textarea') {
      input = `<textarea id="${id}" rows="4">${esc(v)}</textarea>`;
    } else if (f.type === 'date') {
      input = `<input id="${id}" type="date" value="${esc(toDateInput(v))}">`;
    } else if (f.type === 'number') {
      input = `<input id="${id}" type="number" value="${esc(v)}" step="${esc(f.step || 'any')}"${
        f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''} inputmode="decimal">`;
    } else if (f.type === 'yesno') {
      input = `<label class="switch"><input id="${id}" type="checkbox" ${v !== false ? 'checked' : ''}>
        <span>เปิดใช้งาน</span></label>`;
    } else if (f.type === 'lookup' && f.searchable) {
      /**
       * ตัวเลือกที่มีเป็นร้อยรายการอย่างรายชื่อบุคลากร เลื่อนหาไม่ไหว
       * ใช้ input คู่กับ datalist เพื่อให้พิมพ์ค้นหาได้และยังกดเลือกจากรายการได้
       */
      const opts = await optionsFor(f, f.dependsOn ? record[f.dependsOn] : undefined);
      input = `<input id="${id}" list="${id}_opts" value="${esc(v)}"
                 placeholder="${esc(f.placeholder || 'พิมพ์เพื่อค้นหา')}" autocomplete="off">
        <datalist id="${id}_opts">
          ${opts.filter((o) => o.value).map((o) =>
            `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}
        </datalist>`;
    } else if (f.type === 'choice' && f.custom) {
      // ตัวเลือกสำเร็จรูป + "อื่นๆ / กำหนดเอง" ให้พิมพ์ค่าเองได้ ค่าที่ไม่อยู่ในรายการถือเป็นค่าที่กำหนดเอง
      const own = v && !f.options.includes(v);
      input = `<select id="${id}" data-custom-for="${id}_custom">
          <option value=""></option>
          ${f.options.map((o) => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}
          <option value="__custom" ${own ? 'selected' : ''}>${esc(f.custom)}</option>
        </select>
        <input id="${id}_custom" class="custom-input" value="${esc(own ? v : '')}"
          placeholder="${esc(f.customHint || 'พิมพ์ค่าที่ต้องการ')}" ${own ? '' : 'hidden'}>`;
    } else if (f.type === 'choice' || f.type === 'lookup') {
      const opts = await optionsFor(f, f.dependsOn ? record[f.dependsOn] : undefined);
      input = `<select id="${id}">${optionHtml(opts, v, f.emptyHint)}</select>`;
    } else {
      input = `<input id="${id}" value="${esc(v)}">`;
    }

    const shown = await fieldVisible(f, record);
    parts.push(`<div class="field${f.full ? ' field-full' : ''}" data-field="${f.key}"
      ${shown ? '' : 'hidden'}>
      <label for="${id}">${esc(f.label)}${f.required ? ' *' : ''}</label>${help}${input}</div>`);
  }
  return `<div class="field-grid">${parts.join('')}</div>
          <div class="field-error" id="form-error" hidden></div>`;
}

/** อ่านค่าจากฟอร์ม คืน null ถ้ากรอกไม่ครบ พร้อมแสดงข้อความบอกจุดที่ผิด */
export function collect(schema) {
  const out = {};
  const hiddenNow = new Set();
  for (const f of schema.fields) {
    const el = $('#f_' + f.key);
    if (!el) continue;
    // ช่องที่ซ่อนอยู่เพราะไม่เกี่ยวกับตัวเลือกปัจจุบัน (showFor) → ล้างค่า ไม่บันทึกค่าค้าง และไม่บังคับกรอก
    if (f.showFor && $(`[data-field="${f.key}"]`)?.hidden) {
      out[f.key] = f.type === 'date' ? null : f.type === 'number' ? 0 : '';
      hiddenNow.add(f.key);
      continue;
    }
    if (f.type === 'photo') { out[f.key] = draftPhotos[f.key] || ''; continue; }
    if (f.type === 'files') { out[f.key] = JSON.stringify(draftFiles); continue; }
    if (f.type === 'people') {
      out[f.key] = [...el.querySelectorAll('input:checked')].map((c) => c.value).join('\n');
      continue;
    }
    if (f.type === 'multilookup') {
      out[f.key] = [...el.querySelectorAll('input:checked')].map((c) => c.value);
      continue;
    }
    if (f.type === 'checks') {
      out[f.key] = [...el.querySelectorAll('input:checked')].map((c) => c.value).join(', ');
      continue;
    }
    if (f.custom && el.value === '__custom') {
      out[f.key] = ($('#f_' + f.key + '_custom') || {}).value?.trim() || '';
      continue;
    }
    out[f.key] = f.type === 'yesno' ? el.checked
               : f.type === 'number' ? (+el.value || 0)
               : f.type === 'date' ? (el.value ? new Date(el.value + 'T00:00:00').toISOString() : null)
               : el.value.trim();
  }
  // เติมชนิดและขนาดไฟล์จากไฟล์แนบไฟล์แรก เฉพาะช่องที่ผู้ใช้ยังไม่ได้กรอกเอง
  if (schema.fields.some((f) => f.type === 'files') && draftFiles.length) {
    const first = draftFiles.find((a) => !isLink(a));   // ชนิด/ขนาดเอาจากไฟล์จริง · มีแต่ลิงก์ → ชนิด = ลิงก์
    if ('FileFormat' in out && !out.FileFormat) out.FileFormat = first ? first.kind : 'ลิงก์';
    if ('FileSize' in out && !out.FileSize && first) out.FileSize = first.sizeText;
  }

  const err = $('#form-error');
  const missing = schema.fields.find((f) => f.required && !hiddenNow.has(f.key) && !String(out[f.key] || '').trim());
  if (missing) {
    err.textContent = `กรอก${missing.label}ก่อนบันทึก`;
    err.hidden = false;
    $('#f_' + missing.key).focus();
    return null;
  }
  if (out.Email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.Email)) {
    err.textContent = 'รูปแบบอีเมลไม่ถูกต้อง ตรวจสอบอีกครั้ง';
    err.hidden = false;
    $('#f_Email').focus();
    return null;
  }
  return out;
}

/**
 * ผูกช่องที่ขึ้นกับช่องอื่น เช่น แผนก ที่ต้องเปลี่ยนตามฝ่ายที่เลือก
 * เรียกหลังฟอร์มขึ้นจอแล้ว
 */
/** ผูกปุ่มเลือกรูปและปุ่มลบรูป เรียกหลังฟอร์มขึ้นจอ */
/**
 * โฟลเดอร์ปลายทางของไฟล์ = ชื่อ List / ชื่อฝ่ายที่เลือกไว้ในฟอร์ม
 * แยกตามฝ่ายเพื่อให้หาไฟล์ใน SharePoint ได้ง่ายเมื่อมีไฟล์จำนวนมาก
 */
function folderFor(schema) {
  const root = schema.spName || schema.list;
  const dept = $('#f_Department');
  const name = dept && dept.value ? dept.value : 'ไม่ระบุฝ่าย';
  return schema.fields.some((f) => f.key === 'Department') ? `${root}/${name}` : root;
}

export function bindPhoto(schema) {
  const hintName = () => ($('#f_Title') && $('#f_Title').value) || 'photo';

  for (const f of schema.fields) {
    if (f.type !== 'photo') continue;
    const id = 'f_' + f.key;
    const file = $('#' + id + '_file');
    hydratePhotos($('#' + id + '_prev'));     // รูปเดิมใน SharePoint ต้องโหลดผ่าน token
    const prev = $('#' + id + '_prev');
    const clear = $('#' + id + '_clear');
    if (!file) continue;

    file.onchange = async (ev) => {
      const img = ev.target.files[0];
      if (!img) return;

      const status = $('#' + id + '_status');
      const setStatus = (t, cls = '') => { if (status) { status.className = 'photo-status ' + cls; status.textContent = t; } };

      // ไม่จำกัดขนาดไฟล์ต้นทาง เพราะระบบย่อให้เองอยู่แล้ว
      setStatus('กำลังย่อรูปและอัปโหลด…');
      try {
        const url = await uploadPhoto(img, hintName(), folderFor(schema), f.sign ? 'sign' : f.keepRatio ? 'keep' : 'card');
        draftPhotos[f.key] = url;
        prev.innerHTML = `<img data-photo="${esc(url)}" alt="">`;
        hydratePhotos(prev);
        setStatus(`เรียบร้อย · จากไฟล์ ${kb(img.size)} ย่อเหลือประมาณ 60–80 KB`, 'ok');
      } catch (err) {
        setStatus(err.message, 'bad');
      } finally {
        ev.target.value = '';
      }
    };

    if (clear) clear.onclick = () => {
      draftPhotos[f.key] = '';
      prev.innerHTML = '<span>ยังไม่มีรูป</span>';
      file.value = '';
    };
  }
}

/** ผูกช่องไฟล์แนบ เรียกหลังฟอร์มขึ้นจอ */
export function bindFiles(schema) {
  for (const f of schema.fields) {
    if (f.type !== 'files') continue;
    const id = 'f_' + f.key;
    const box = $('#' + id + '_list');
    const input = $('#' + id + '_input');
    const status = $('#' + id + '_status');
    if (!box || !input) continue;

    const draw = () => {
      box.innerHTML = draftFiles.length
        ? draftFiles.map((a, k) => `<div class="file-row">
            <span class="file-icon">${isLink(a) ? '🔗' : /^(JPG|JPEG|PNG|GIF|WEBP)$/.test(a.kind) ? '🖼' : '📄'}</span>
            <span class="file-name">${isLink(a) ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a>` : esc(a.name)}</span>
            <span class="file-meta">${isLink(a) ? `ลิงก์ · ${esc(linkHost(a.url))}` : `${esc(a.kind)} · ${esc(a.sizeText || fileSize(a.size))}`}</span>
            <button type="button" class="btn-mini danger" data-rm="${k}">ลบ</button>
          </div>`).join('')
        : `<div class="file-empty">ยังไม่มีไฟล์แนบ${f.links ? 'หรือลิงก์' : ''}</div>`;
      box.querySelectorAll('[data-rm]').forEach((b) => {
        b.onclick = () => { draftFiles.splice(+b.dataset.rm, 1); draw(); };
      });
    };
    draw();

    // แนบลิงก์ (Google Drive / OneDrive / เว็บไซต์) — ช่องที่เปิด links: true
    const lb = $('#' + id + '_linkbox');
    if (lb) {
      const url = $('#' + id + '_linkurl'); const nm = $('#' + id + '_linkname');
      $('#' + id + '_linkbtn').onclick = () => { lb.hidden = false; url.focus(); };
      $('#' + id + '_linkcancel').onclick = () => { lb.hidden = true; url.value = ''; nm.value = ''; };
      const add = () => {
        let u = url.value.trim();
        if (u && !/^[a-z]+:\/\//i.test(u)) u = 'https://' + u;
        if (!/^https?:\/\/[^\s]+\.[^\s]+$/i.test(u)) {
          status.className = 'photo-status bad'; status.textContent = 'ลิงก์ไม่ถูกต้อง — ต้องขึ้นต้นด้วย https://'; url.focus(); return;
        }
        draftFiles.push({ name: nm.value.trim() || linkHost(u) || u, url: u, kind: 'LINK' });
        url.value = ''; nm.value = ''; lb.hidden = true;
        status.className = 'photo-status ok'; status.textContent = 'เพิ่มลิงก์แล้ว — กดบันทึกเพื่อเก็บ';
        draw();
      };
      $('#' + id + '_linkok').onclick = add;
      [url, nm].forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }));
    }

    input.onchange = async (ev) => {
      const picked = [...ev.target.files];
      if (!picked.length) return;
      status.className = 'photo-status';
      status.textContent = `กำลังอัปโหลด ${picked.length} ไฟล์…`;

      let ok = 0;
      for (const file of picked) {
        try {
          draftFiles.push(await uploadFile(file, folderFor(schema), (pct) => {
            status.className = 'photo-status';
            status.textContent = `กำลังอัปโหลด ${file.name} · ${pct}%`;
          }));
          ok++; draw();
        }
        catch (err) { status.className = 'photo-status bad'; status.textContent = err.message; }
      }
      if (ok === picked.length) {
        status.className = 'photo-status ok';
        status.textContent = `แนบแล้ว ${ok} ไฟล์`;
      }
      ev.target.value = '';
    };
  }
}

/** ช่องกรองรายชื่อเหนือกล่องติ๊ก ซ่อนรายการที่ไม่ตรงคำค้นแบบทันที */
export function bindFilters(schema) {
  $$('[data-filter]').forEach((box) => {
    const listEl = $('#' + box.dataset.filter);
    if (!listEl) return;
    box.oninput = () => {
      const q = box.value.trim().toLowerCase();
      listEl.querySelectorAll('.check-item').forEach((item) => {
        item.hidden = q ? !item.textContent.toLowerCase().includes(q) : false;
      });
    };
  });
}

/** ช่องเลือกหลายรายการแบบพิมพ์ค้นหา (multilookup ที่ตั้ง chips: true) */
export function bindChipPickers() {
  $$('[data-chips]').forEach((box) => {
    const listEl = $('#' + box.dataset.chips);
    if (!listEl) return;
    const sel = box.querySelector('.chip-sel');
    const q = box.querySelector('.chip-q');
    const items = () => [...listEl.querySelectorAll('.check-item')];
    const labelOf = (it) => it.querySelector('span').textContent.trim();
    const paint = () => {
      const on = items().filter((it) => it.querySelector('input').checked);
      sel.innerHTML = on.length ? on.map((it) => `<span class="chip">${esc(labelOf(it))}
          <button type="button" data-unchip="${esc(it.querySelector('input').value)}" aria-label="เอาออก">×</button></span>`).join('')
        : '<span class="chip-none">ยังไม่ได้เลือก</span>';
      sel.querySelectorAll('[data-unchip]').forEach((b) => {
        b.onclick = () => {
          const c = items().map((it) => it.querySelector('input')).find((x) => x.value === b.dataset.unchip);
          if (c) { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); }
          paint();
        };
      });
    };
    const pick = () => {
      const v = q.value.trim();
      const it = items().find((x) => labelOf(x) === v || x.querySelector('input').value === v);
      if (!it) return;
      const c = it.querySelector('input');
      if (!c.checked) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }
      q.value = '';
      paint();
    };
    q.addEventListener('change', pick);
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pick(); } });
    paint();
  });
}

/** ช่องเลือกที่มี "อื่นๆ / กำหนดเอง": แสดงช่องพิมพ์เมื่อเลือกตัวเลือกนั้น */
export function bindCustomChoices() {
  $$('select[data-custom-for]').forEach((sel) => {
    const box = $('#' + sel.dataset.customFor);
    sel.addEventListener('change', () => {
      box.hidden = sel.value !== '__custom';
      if (!box.hidden) box.focus();
    });
  });
}

/** ตัวกรองของช่องเลือกบุคลากร */
export function bindPeoplePickers() {
  $$('.people-pick').forEach((box) => {
    const dept = box.querySelector('.people-dept');
    const q = box.querySelector('.people-q');
    const items = [...box.querySelectorAll('.check-item')];
    const count = box.querySelector('.people-count');

    const apply = () => {
      const d = dept.value.trim();
      const text = q.value.trim().toLowerCase();
      items.forEach((it) => {
        it.hidden = (d && it.dataset.dept !== d) || (text && !it.textContent.toLowerCase().includes(text));
      });
      const chosen = items.filter((it) => it.querySelector('input').checked).length;
      count.textContent = `เลือกแล้ว ${chosen} คน · แสดง ${items.filter((it) => !it.hidden).length} รายการ`;
    };
    dept.onchange = apply;
    q.oninput = apply;
    box.querySelectorAll('input[type=checkbox]').forEach((c) => { c.onchange = apply; });
    box.querySelector('[data-people-all]').onclick = () => {
      items.filter((it) => !it.hidden).forEach((it) => { it.querySelector('input').checked = true; });
      apply();
    };
    box.querySelector('[data-people-none]').onclick = () => {
      items.forEach((it) => { it.querySelector('input').checked = false; });
      apply();
    };
    apply();
  });
}

/** ช่องที่แสดงตามค่าของช่องอื่น (showFor) — เปลี่ยนค่าแล้วแสดง/ซ่อนทันที */
export function bindShowFor(schema) {
  const keys = [...new Set(schema.fields.filter((f) => f.showFor).map((f) => f.showFor.key))];
  keys.forEach((k) => {
    const src = $('#f_' + k);
    if (!src) return;
    const apply = () => {
      schema.fields.filter((f) => f.showFor && f.showFor.key === k).forEach((f) => {
        const box = $(`[data-field="${f.key}"]`);
        if (box) box.hidden = !f.showFor.test(String(src.value || '').trim());
      });
    };
    src.addEventListener('change', apply);
    apply();
  });
}

export function bindDependents(schema) {
  // จับกลุ่มตามช่องแม่ก่อน เพราะช่องแม่หนึ่งช่องอาจมีลูกหลายช่อง
  // ถ้าผูก onchange ทีละช่อง ตัวหลังจะทับตัวแรกและลูกช่องแรกจะหยุดทำงาน
  const byParent = new Map();
  for (const f of schema.fields) {
    if (!f.dependsOn) continue;
    if (!byParent.has(f.dependsOn)) byParent.set(f.dependsOn, []);
    byParent.get(f.dependsOn).push(f);
  }

  for (const [parentKey, children] of byParent) {
    const parent = $('#f_' + parentKey);
    if (!parent) continue;

    parent.onchange = async () => {
      for (const f of children) {
        const child = $('#f_' + f.key);
        if (!child) continue;

        if (f.type === 'people') {
      out[f.key] = [...el.querySelectorAll('input:checked')].map((c) => c.value).join('\n');
      continue;
    }
    if (f.type === 'multilookup') {
          const opts = await optionsFor({ ...f, type: 'lookup', allowEmpty: false }, parent.value);
          child.innerHTML = opts.length
            ? opts.map((o) => `<label class="check-item">
                <input type="checkbox" value="${esc(o.value)}"><span>${esc(o.label)}</span></label>`).join('')
            : `<div class="check-empty">${esc(f.emptyHint || '— ไม่มีตัวเลือก —')}</div>`;
        } else {
          const opts = await optionsFor(f, parent.value);
          child.innerHTML = optionHtml(opts, '', f.emptyHint);
        }

        const box = $(`[data-field="${f.key}"]`);
        if (box) {
          const show = await fieldVisible(f, { [f.dependsOn]: parent.value });
          box.hidden = !show;
          if (!show && child.value !== undefined) child.value = '';
        }
      }
    };
  }
}
