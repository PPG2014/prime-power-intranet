/**
 * ส่งออกแบบประเมินผลระหว่างทดลองงาน จากไฟล์ Excel ต้นฉบับ ISO (FM-HRM-004 Rev.02) — หน้าตาตรงต้นฉบับทุกจุด
 *
 * เติมข้อมูลลงเซลล์ของ assets/forms/FM-HRM-004.xlsx (คงสไตล์ เส้น ฟอนต์ หัว/ท้ายกระดาษ โลโก้ ตามไฟล์)
 * แล้วแสดงเป็น 3 หน้า: หน้า 1 แบบฟอร์ม (แถว 1–43) · หน้า 2–3 เกณฑ์การให้คะแนน (รูปในไฟล์ แถว 44–80 และ 81–117)
 * ดาวน์โหลดเป็นไฟล์ Excel ต้นฉบับที่กรอกแล้วได้ด้วย
 *
 * แถวหัวข้อในต้นฉบับ: ผลลัพธ์ของงาน 4 ข้อ (แถว 14–17) · ผลพฤติกรรม 6 ข้อ (แถว 19–24)
 * ชุดเกณฑ์ที่มีข้อมากกว่านั้น (เช่น ชุดมาตรฐาน 6 + 6 = 12 ข้อ) → แทรกแถวเพิ่มในหมวดนั้น (สไตล์เดียวกับแถวต้นฉบับ)
 *   ส่วนอื่นเลื่อนลงตาม หน้าแรกย่อให้พอดี 1 หน้าเหมือนเดิม · ต้องมี 2 หมวด (ไม่ใช่ → ใช้เอกสารแบบเดิม)
 */
import { fillXlsxTemplate } from '../utils/xlsx-template.js';

export const ISO_URL = 'assets/forms/FM-HRM-004.xlsx';
const PAGE_ROWS = [[1, 43], [44, 80], [81, 117]];
const SEC_ROWS = [[14, 15, 16, 17], [19, 20, 21, 22, 23, 24]];
const SEC_HEAD = [13, 18];
const SCORE_COL = ['F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'];   // 10 → 1

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
/** dd/mm/yyyy (พ.ศ.) */
const thDate = (v) => {
  const d = v ? new Date(v) : null;
  return d && !isNaN(d) ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear() + 543}` : '';
};
const num = (v) => (String(v ?? '').trim() !== '' && !isNaN(+v) ? +v : clean(v));

/** ใช้ไฟล์ต้นฉบับได้ไหม: ต้องมี 2 หมวด (ผลลัพธ์ของงาน · ผลพฤติกรรม) · จำนวนข้อเกินแถว → แทรกแถวเพิ่ม */
export const isoFits = (sections = []) => sections.length === 2;

/** จำนวนแถวที่ต้องแทรกในแต่ละหมวด → { e0, e1, inserts, row(แถวต้นฉบับ) → แถวจริง } */
function layoutOf(sections = []) {
  const e0 = Math.max(0, ((sections[0] || {}).items || []).length - SEC_ROWS[0].length);
  const e1 = Math.max(0, ((sections[1] || {}).items || []).length - SEC_ROWS[1].length);
  const last0 = SEC_ROWS[0][SEC_ROWS[0].length - 1]; const last1 = SEC_ROWS[1][SEC_ROWS[1].length - 1];
  const row = (r) => r + (r > last0 ? e0 : 0) + (r > last1 ? e1 : 0);
  return { e0, e1, row, inserts: [{ after: last0, count: e0 }, { after: last1 + e0, count: e1 }],
    secRows: [Array.from({ length: SEC_ROWS[0].length + e0 }, (_, i) => SEC_ROWS[0][0] + i),
      Array.from({ length: SEC_ROWS[1].length + e1 }, (_, i) => row(SEC_ROWS[1][0]) + i)] };
}

/** ติ๊กช่อง "(   )" ในข้อความต้นฉบับ */
const tick = (text, on) => (on ? text.replace('(   )', '( ✓ )') : text);
/** แทนจุดไข่ปลาชุดแรกด้วยค่า (คงจุดไว้ถ้าไม่มีค่า) */
const fillDots = (text, val) => (val ? text.replace(/[.…]{3,}/, ` ${val} `) : text);

/** เซลล์ที่ต้องเติม + รูปลายเซ็น (ช่องเส้นปะที่วางลายเซ็น) */
export function isoCells(p = {}) {
  const L = layoutOf(p.sections);
  const emp = p.employee || {};
  const ans = p.answers || {};
  const notes = p.notes || {};
  const att = p.attendance || {};
  const sum = p.summary || {};
  const sg = p.sign || {};
  const cells = {
    B3: clean(emp.name), B4: clean(emp.position), B5: clean(emp.section), B6: clean(emp.department), B7: thDate(emp.startDate),
  };
  // วันที่ประเมินครั้งที่ 1–4 และครบทดลองงาน
  const rounds = p.rounds || [];
  const end = rounds.find((r) => /ครบ/.test(r.label || ''));
  rounds.filter((r) => r !== end).slice(0, 4).forEach((r, i) => { cells[`N${3 + i}`] = thDate(r.date); });
  if (end) cells.N7 = thDate(end.date);

  // หัวข้อ + คะแนน (✓ ในช่อง 10…1) + ความคิดเห็นรายข้อ
  let n = 0;
  const items = {};   // แถวจริงหลังแทรกแล้ว (ไม่ต้องเลื่อนซ้ำ)
  (p.sections || []).forEach((sec, si) => {
    if (SEC_HEAD[si]) items[`A${L.row(SEC_HEAD[si])}`] = clean(sec.name);
    (sec.items || []).forEach((it, i) => {
      n += 1;
      const r = L.secRows[si] && L.secRows[si][i];
      if (!r) return;
      items[`A${r}`] = `${n < 10 ? '   ' : '  '}${n}. ${clean(it.title)}`;
      const v = +ans[it.id];
      if (v >= 1 && v <= 10) items[`${SCORE_COL[10 - v]}${r}`] = '✓';
      if (notes[it.id]) items[`P${r}`] = clean(notes[it.id]);
    });
  });
  // เซลล์ที่อยู่ใต้ตารางหัวข้อ: อ้างแถวต้นฉบับ แล้วเลื่อนตามจำนวนแถวที่แทรก (ดูท้ายฟังก์ชัน)
  if (p.total !== '' && p.total != null) cells.M26 = num(p.total);
  if (p.grade) cells.Q26 = clean(p.grade);

  // ส่วนที่ 3 บันทึกการมาปฏิบัติงาน
  Object.assign(cells, { A31: num(att.late ?? ''), C31: num(att.absent ?? ''), E31: num(att.personal ?? ''), J31: num(att.sick ?? ''), P31: num(att.other ?? '') });

  // ส่วนที่ 4 สรุปผล (ข้อความต้นฉบับ แค่ติ๊กและเติมวันที่)
  cells.A33 = fillDots(tick('   (   ) เห็นควรบรรจุ ตั้งแต่วันที่..........................................', sum.result === 'บรรจุ'),
    sum.result === 'บรรจุ' ? thDate(sum.confirmDate) : '');
  cells.H33 = tick('   (   ) ทดลองงานต่อ 30 วัน', sum.result === 'ต่อทดลองงาน');
  cells.A34 = tick('   (   ) ไม่ผ่านทดลองงาน\n          ให้ปฏิบัติงานวันสุดท้าย วันที่ ', sum.result === 'ไม่ผ่าน')
    + (sum.result === 'ไม่ผ่าน' && (sum.lastDate || sum.confirmDate) ? ` ${thDate(sum.lastDate || sum.confirmDate)}` : '....................................');
  cells.H34 = fillDots(tick('   (   ) อื่นๆ (ระบุ)...............................................................', sum.result === 'อื่นๆ'),
    sum.result === 'อื่นๆ' ? clean(sum.other) : '');

  // ผู้อนุมัติ: อนุมัติ / ไม่อนุมัติ
  const ap = sg.approver || {};
  cells.L37 = tick('   (   ) อนุมัติ', ap.approved === true);
  cells.P37 = tick('(   ) ไม่อนุมัติ', ap.approved === false);

  // ชื่อในวงเล็บ + วันที่ (4.1 ผู้ประเมิน · 4.2 ฝ่ายทรัพยากรมนุษย์ · 4.3 ผู้อนุมัติ)
  const nm = (x, blank) => (clean(x && x.name) ? `( ${clean(x.name)} )` : blank);
  cells.A40 = nm(sg.evaluator, '(….................................. )');
  cells.D40 = nm(sg.hr, '    ( …...................................... )').replace(/^\(/, '    (');
  cells.K40 = nm(ap, '  ( …...................................... )').replace(/^\(/, '  (');
  cells.A41 = fillDots('  วันที่ ..........................................', thDate(sg.evaluator && sg.evaluator.date));
  cells.E41 = thDate(sg.hr && sg.hr.date) || '….........................................';
  cells.L41 = fillDots('  วันที่ .............................................................', thDate(ap.date));
  cells.K41 = '';   // ต้นฉบับมีคำว่า "วันที่" ซ้อนใต้ช่อง L41 · ใช้ L41 ช่องเดียว

  // ลายเซ็น: วางบนเส้นปะแรกของแต่ละช่อง · บุคลากรรับทราบวางบนเส้นเหนือคำว่า "บุคลากรรับทราบ"
  const sigs = {};
  if (sg.evaluator && sg.evaluator.sig) sigs.A38 = sg.evaluator.sig;
  if (sg.hr && sg.hr.sig) sigs.D38 = sg.hr.sig;
  if (ap.sig) sigs.K38 = ap.sig;
  if (sg.employee && sg.employee.sig) sigs.P42 = sg.employee.sig;
  // เลื่อนเซลล์ใต้ตารางหัวข้อ (แถว 25 ลงไป) ตามแถวที่แทรก · แถวหัวข้อคำนวณแถวจริงไว้แล้ว
  const below = SEC_ROWS[1][SEC_ROWS[1].length - 1];
  const move = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => {
    const m = /^([A-Z]+)(\d+)$/.exec(k);
    return [m && +m[2] > below ? `${m[1]}${L.row(+m[2])}` : k, v];
  }));
  const extra = L.e0 + L.e1;
  return { cells: { ...move(cells), ...items }, sigs: move(sigs), inserts: L.inserts,
    pageRows: PAGE_ROWS.map(([a, b], i) => (i === 0 ? [a, b + extra] : [a + extra, b + extra])) };
}

/** เปิดหน้าต่างพิมพ์ / บันทึกเป็น PDF + ปุ่มดาวน์โหลด Excel ต้นฉบับที่กรอกแล้ว */
export async function openProbationIso(p, { title = 'แบบประเมินผลระหว่างทดลองงาน', fileName = 'FM-HRM-004 แบบประเมินผลระหว่างทดลองงาน' } = {}) {
  const { cells, sigs, inserts, pageRows } = isoCells(p);
  const blob = await fillXlsxTemplate(ISO_URL, [{ name: 'Template', cells, insertRows: inserts }]);
  const { xlsxToHtml } = await import('../utils/xlsx-html.js');
  const { html } = await xlsxToHtml(blob, { overlays: [sigs], pageRows });
  const { openPRWindow } = await import('./pr-fm-pur-004.js');
  await openPRWindow(html, title);
  const pr = document.getElementById('pr-print');
  if (pr) {
    pr.insertAdjacentHTML('beforebegin', '<button class="btn-mini" id="pr-xlsx">⬇ Excel ต้นฉบับ ISO</button>');
    document.getElementById('pr-xlsx').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${fileName}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };
  }
}
