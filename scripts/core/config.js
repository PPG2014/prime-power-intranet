/**
 * ค่าตั้งต้นของระบบ — แก้ที่นี่ที่เดียว
 * ห้ามใส่รหัสผ่านหรือ client secret ในไฟล์นี้
 * เพราะเว็บบน GitHub Pages เปิดสาธารณะ ใครก็อ่านโค้ดได้
 */
export const CONFIG = {
  appName: 'Prime Power Group',

  /**
   * เลขรุ่นโค้ด — เปิด Console (F12) จะเห็นบรรทัดนี้ ใช้ตรวจว่าเบราว์เซอร์รันโค้ดล่าสุดแล้ว
   * ⚠ เปลี่ยนค่านี้ทุกครั้งที่อัปโหลดโค้ดใหม่ เบราว์เซอร์ของผู้ใช้จะโหลดรุ่นใหม่ให้เอง
   *   (ดู scripts/core/version-check.js) ถ้าไม่เปลี่ยน ผู้ใช้อาจได้ไฟล์เก่าค้างอยู่ราว 10 นาที
   */
  build: '2026-12-15-probation-thai-names',

  /** ออกจากระบบอัตโนมัติเมื่อไม่มีการใช้งานนานเกินกี่นาที (services/idle-logout.js) */
  idleMinutes: 60,

  /**
   * 'sharepoint' = ข้อมูลจริงจาก SharePoint List  |  'mock' = ไฟล์ตัวอย่างใน data/mock
   * ถ้าตั้งเป็น mock จะมีป้ายสีส้มขึ้นบนแถบบนสุดและในหน้าจัดการข้อมูล
   * อย่าลืมสลับกลับเป็น sharepoint ก่อนอัปขึ้นเซิร์ฟเวอร์
   */
  dataSource: 'sharepoint',

  /** ได้จากการจดทะเบียนแอปใน Entra ID — ค่าสองตัวนี้ไม่ใช่ความลับ */
  auth: {
    clientId: '4e75dabb-44b1-486f-bc4f-82ee14be22ea',
    tenantId: '2ca2640f-6b35-45d1-930b-9b4ee11fb711',
    /** สิทธิ์ที่ขอตอนล็อกอิน — ต้องมีทุกคน */
    scopes: ['User.Read', 'Sites.ReadWrite.All'],
    /** สิทธิ์เสริม ขอเฉพาะตอนกดจองห้องจริง (ตรวจห้องว่าง + สร้างนัดหมาย) · Microsoft Graph แบบ Delegated */
    calendarScopes: ['Calendars.ReadWrite'],
    teamsScopes: ['Chat.Create', 'ChatMessage.Send'],   // แจ้งผู้ยื่นทาง Teams พร้อมสลิปโอนเงิน
    /**
     * URL ที่เด้งกลับหลังล็อกอิน — คำนวณจากที่อยู่ปัจจุบัน จึงใช้ได้ทั้งบน GitHub Pages
     * และบน localhost โดยไม่ต้องแก้โค้ด ค่าที่ได้จะลงท้ายด้วย / เสมอ
     * ต้องลงทะเบียน URL แบบมี / ปิดท้ายไว้ใน Entra ID ให้ตรงกัน
     */
    get redirectUri() {
      return typeof location === 'undefined'
        ? ''
        : location.origin + location.pathname.replace(/[^/]*$/, '');
    },
  },

  sharepoint: {
    hostname: 'primepowertl.sharepoint.com',
    sitePath: '/sites/Intranet_PrimePower',

    /** site id เต็ม — เสถียรกว่า path ถ้าวันหนึ่งมีการย้ายหรือเปลี่ยนชื่อไซต์ */
    siteId: 'primepowertl.sharepoint.com,e481f722-4912-4179-b0a5-c10aec848455,6df21c66-f30e-4ead-8063-227aca2ea3d1',

    /**
     * อ้าง List ด้วย GUID ไม่ใช่ชื่อ ด้วยสองเหตุผล
     * 1. ไซต์นี้มี "Documents" ซ้ำกันสองตัว — List ที่เราสร้าง กับคลังเอกสารที่ติดมากับไซต์
     *    ถ้าอ้างด้วยชื่อ ระบบอาจหยิบผิดตัวโดยไม่มีข้อความเตือน
     * 2. ใครเปลี่ยนชื่อ List ในอนาคต ระบบยังทำงานได้เหมือนเดิม
     */
    lists: {
      departments:    '0963b2d2-7519-467e-8dc1-59b7f102b94b',
      sections:       '31d3973a-44ee-41cf-92c3-079a073be892',
      projects:       'b65c8e68-c2cc-4d2a-be5a-c944f02c681a',
      projectHistory: '92cbad4e-8b1c-4f9c-8eb8-5e0baedbb8ac',
      directory:      '6cf0471b-85a4-403f-84aa-07f6fc200bb8',
      approvalMatrix: 'fc1465b8-a4fc-4055-b20a-7e3712a592fe',
      reportingLine:  'aad62b58-f63c-46b4-88be-b436aa615bc0',
      formCatalog:    '03984a70-eade-4334-9e52-c90273560868',
      formFields:     'b34c2b04-4b73-4a09-a512-2b51f63ce122',
      requests:       '09a369a9-0d42-44f5-bec8-644c78ec1d10',
      requestHistory: '426b2721-db57-47db-83b9-888dff4b27a1',
      policies:       'b18baffa-d8d7-4183-8b87-735310919398',
      documents:      '0a41f646-cfff-44c4-b0fd-782cb61e19db',
      announcements:  'e023bbe8-3278-41de-becf-5b14413ef53b',
      news:           'affaf4c2-1334-4c6c-8b1d-715c52cea788',
      rooms:          '2ea30ef2-89dd-4064-b021-4f9c8c664d8d',
      settings:       '84daeac7-b49e-4ea4-99d2-1c7a1523aace',
      feedback:       '61ff05c2-28d7-4d22-8059-af2943f02050',
      // ใส่ GUID ก็ได้ หรือใส่ชื่อ List เฉย ๆ ระบบจะไปหา ID ให้เอง
      appraisalCycles:   '715c7214-092b-486e-a3ed-379910eab13a',
      appraisalCriteria: '51a79f50-9d59-465d-99fc-4ae517b409eb',
      appraisals:        '9d803289-3936-4998-8185-970e7e5cc4cd',
      // บันทึกการใช้งาน (services/data.js) — สร้าง List ชื่อ AuditLog แล้วใช้ชื่อนี้ได้เลย หรือเปลี่ยนเป็น GUID
      auditLog:          'AuditLog',
      // ทะเบียนเครื่องมือและอุปกรณ์ (services/equipment.js) — สร้าง List ชื่อ Equipment ตาม docs/sharepoint-todo.md
      equipment:         'Equipment',
    },
  },

  /** กลุ่มใน SharePoint ที่ถือว่าเป็นผู้ดูแลระบบ */
  adminGroup: 'Intranet Owners',

  ui: {
    popupIntervalSeconds: 5,
    maxPhotoBytes: 2 * 1024 * 1024,
    maxAttachmentBytes: 8 * 1024 * 1024,
  },
};
