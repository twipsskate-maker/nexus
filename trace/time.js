/* NEXUS TRACE — เทียบเวลากล้อง (ยกจาก NEXUS: app.js เครื่องมือเทียบเวลา + v222 ถ่ายภาพเทียบเวลา — ถ้อยคำรายงานเหมือนเดิม)
   คำนวณในเครื่องทั้งหมด ภาพไม่ถูกส่งไปไหน · รายการที่ "เก็บไว้" บันทึกในตู้ข้อมูลเข้ารหัส เห็นทุกเครื่อง */
(() => {
'use strict';
const A = () => window.TRACE_APP;
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t = v => String(v ?? '').trim();
const pad = n => String(n).padStart(2, '0');
// ---- รูปแบบเวลา (เหมือน NEXUS) ----
const hms = d => `${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;
const thDate = d => d.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
const local = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const parse = v => { const d = new Date(v); return isNaN(d) ? null : d; };
const todayIso = () => local(new Date()).slice(0, 10);
const timeVal = d => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const fmtThai = d => (!d || isNaN(d)) ? '-' : new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'medium', hour12: false }).format(d);
const fmtTime = d => (!d || isNaN(d)) ? '-' : new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d);
function dur(ms) { let s = Math.round(Math.abs(ms) / 1000); const d = Math.floor(s / 86400); s %= 86400; const h = Math.floor(s / 3600); s %= 3600; const m = Math.floor(s / 60); s %= 60;
  return [d && `${d} วัน`, h && `${h} ชั่วโมง`, m && `${m} นาที`, (s || (!d && !h && !m)) && `${s} วินาที`].filter(Boolean).join(' '); }
function formatDuration(ms) { const sign = ms < 0 ? '-' : '+'; const a = Math.abs(Math.round(ms / 1000)); const h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60), s = a % 60; const p = []; if (h) p.push(`${h} ชม.`); if (m || h) p.push(`${m} นาที`); p.push(`${s} วินาที`); return `${sign} ${p.join(' ')}`; }
function formatDrift(ms) { const tt = Math.max(0, Math.round(ms / 1000)); const d = Math.floor(tt / 86400), h = Math.floor((tt % 86400) / 3600), m = Math.floor((tt % 3600) / 60), s = tt % 60; const p = []; if (d) p.push(`${d} วัน`); if (h || d) p.push(`${h} ชม.`); if (m || h || d) p.push(`${m} นาที`); p.push(`${s} วินาที`); return p.join(' '); }
// diff = เวลาจริง − เวลากล้อง : บวก = กล้องช้ากว่า (ต้องบวกเพิ่ม)
function compareText(label, real, cam) {
  const diff = real - cam; const same = Math.abs(diff) < 1000;
  const camDate = real.toDateString() === cam.toDateString() ? '' : `วันที่ ${thDate(cam)} `;
  return `จากการตรวจสอบเทียบเวลากล้องวงจรปิด${label ? ` ${label}` : ''} เมื่อวันที่ ${thDate(real)} เวลาจริง ${hms(real)} น. กล้องวงจรปิดแสดง${camDate}เวลา ${hms(cam)} น. ` +
    (same ? 'เวลาของกล้องวงจรปิดตรงกับเวลาจริง' : `เวลาของกล้องวงจรปิด${diff > 0 ? 'ช้ากว่า' : 'เร็วกว่า'}เวลาจริง ${dur(diff)} ดังนั้นเวลาที่ปรากฏในกล้องวงจรปิดดังกล่าวต้อง${diff > 0 ? 'บวกเพิ่ม' : 'หักออก'} ${dur(diff)} จึงจะเป็นเวลาจริง`);
}
function convertText(real, cam, ev) { const diff = real - cam; const r = new Date(ev.getTime() + diff); return `เวลาตามกล้องวงจรปิด ${hms(ev)} น. ตรงกับเวลาจริง ${r.toDateString() !== ev.toDateString() ? `วันที่ ${thDate(r)} ` : ''}${hms(r)} น.`; }

const st = { img: null, url: '', sw: { running: false, startedAt: 0, elapsedMs: 0, laps: [] }, swTimer: 0 };
function render(v) {
  const now = new Date(), nowV = local(now), nowT = timeVal(now), today = todayIso();
  v.innerHTML = `<h2>⏱️ เทียบเวลากล้อง</h2>
  <div class="card row" style="justify-content:space-between"><div><small class="muted">เวลาปัจจุบัน (เครื่องนี้)</small><br><b id="tNow" style="font-size:20px">${esc(fmtThai(now))}</b></div><button type="button" data-c="now">คัดลอกเวลา</button></div>

  <details class="tcard" data-photo><summary>📷 ถ่ายภาพเทียบเวลา (แบบเดิม)</summary><div>
   <p class="muted" style="margin:0">ถ่ายภาพหน้าจอกล้อง (หรือเลือกภาพ) — ใช้เวลาขณะถ่ายเป็นเวลาจริง แล้วกรอกเวลาที่ปรากฏบนหน้าจอกล้อง จะได้ข้อความสำหรับรายงานสืบสวน และภาพที่มีเวลากำกับ</p>
   <label class="shot">📷 ถ่าย / เลือกภาพหน้าจอกล้อง<input type="file" accept="image/*" capture="environment" id="pFile" hidden></label>
   <img id="pPrev" class="prev" alt="ภาพหน้าจอกล้อง" hidden><small class="muted" id="pInfo">ยังไม่มีภาพ</small>
   <label>ชื่อกล้อง / จุดติดตั้ง<input id="pLabel" placeholder="เช่น กล้องหน้าร้าน 7-Eleven สาขา..."></label>
   <div class="grid2"><label>เวลาจริง (ขณะถ่ายภาพ)<input type="datetime-local" step="1" id="pReal" value="${nowV}"></label><label>เวลาที่ปรากฏบนหน้าจอกล้อง<input type="datetime-local" step="1" id="pCam" value="${nowV}"></label></div>
   <div class="res" id="pRes" role="status"></div>
   <div class="row"><button type="button" class="pri" data-c="pCopy">คัดลอกข้อความรายงาน</button><button type="button" data-c="pImg">💾 บันทึกภาพกำกับเวลา</button><button type="button" data-c="pKeep">บันทึกเข้ารายการ</button></div>
   <label>แปลงเวลาเหตุการณ์ในกล้อง → เวลาจริง<input type="datetime-local" step="1" id="pEv" value="${nowV}"></label>
   <div class="res" id="pConv"></div><div class="row"><button type="button" data-c="pConvCopy">คัดลอกเวลาจริงของเหตุการณ์</button></div>
  </div></details>
  <details class="tcard"><summary>🗂️ รายการเทียบเวลาที่บันทึกไว้ (<span id="hCount">0</span>) — เปิดดูได้ทุกเครื่อง</summary><div id="hList"></div></details>

  <details class="tcard"><summary>📝 รายงานผลต่างเวลากล้อง (กรอกเอง)</summary><div>
   <label>รูปแบบการกรอก<select id="rMode"><option value="time">กรอกเฉพาะเวลา</option><option value="datetime">เลือกวันที่และเวลา</option></select></label>
   <div class="grid2" data-rm="time"><label>วันที่อ้างอิง<input type="date" id="rDate" value="${today}"></label><label>เวลาจริง (มาตรฐาน)<input type="time" step="1" id="rReal" value="${nowT}"></label><label>เวลากล้อง<input type="time" step="1" id="rCam" value="${nowT}"></label></div>
   <div class="grid2" data-rm="datetime" hidden><label>เวลาจริง (มาตรฐาน)<input type="datetime-local" step="1" id="rRealDT" value="${nowV}"></label><label>เวลากล้อง<input type="datetime-local" step="1" id="rCamDT" value="${nowV}"></label></div>
   <label>บันทึกเพิ่มเติม (ไม่บังคับ)<input id="rNote" placeholder="เช่น อ่านเวลาจากมุมขวาบนของภาพ / จุดกล้อง / เลขกล้อง"></label>
   <div class="res" id="rRes"></div>
   <div class="row"><button type="button" data-now="rReal">ใส่เวลาจริงปัจจุบัน</button><button type="button" data-now="rCam">ใส่เวลากล้องเป็นเวลาปัจจุบัน</button><button type="button" class="pri" data-c="rCopy">คัดลอกรายงาน</button></div>
  </div></details>

  <details class="tcard"><summary>🔁 แปลงเวลาบนกล้อง → เวลาจริง</summary><div>
   <p class="muted" style="margin:0">ใส่เวลาจริงที่ทราบ และเวลาที่แสดงบนกล้อง ณ เหตุการณ์เดียวกัน แล้วแปลงเวลาบนกล้องอื่นเป็นเวลาจริง</p>
   <div class="grid2"><label>เวลาจริง/เวลาอ้างอิง<input type="datetime-local" step="1" id="cReal" value="${nowV}"></label><label>เวลาที่แสดงบนกล้อง<input type="datetime-local" step="1" id="cShown" value="${nowV}"></label><label>เวลาบนกล้องที่ต้องการแปลง<input type="datetime-local" step="1" id="cTarget" value="${nowV}"></label></div>
   <div class="res" id="cRes"></div><div class="row"><button type="button" data-now="cReal">ใส่เวลาจริงปัจจุบัน</button><button type="button" data-now="cShown">ใส่เวลากล้องเป็นเวลาปัจจุบัน</button><button type="button" data-c="cCopy">คัดลอกผลเทียบเวลา</button></div>
  </div></details>

  <details class="tcard"><summary>➕ บวกลบเวลา</summary><div>
   <div class="grid2"><label>เวลาเริ่มต้น<input type="datetime-local" step="1" id="aBase" value="${nowV}"></label><label>จำนวน<input type="number" min="0" step="1" id="aAmt" value="10"></label>
    <label>หน่วย<select id="aUnit"><option value="1000">วินาที</option><option value="60000" selected>นาที</option><option value="3600000">ชั่วโมง</option><option value="86400000">วัน</option></select></label>
    <label>วิธีคำนวณ<select id="aMode"><option value="1">บวกเวลา</option><option value="-1">ลบเวลา</option></select></label></div>
   <div class="res" id="aRes"></div><div class="row"><button type="button" data-now="aBase">ใส่เวลาปัจจุบัน</button><button type="button" data-c="aCopy">คัดลอกผลบวกลบ</button></div>
  </div></details>

  <details class="tcard"><summary>⏲️ จับเวลา</summary><div>
   <div class="stopwatch" id="swD">00:00:00</div>
   <div class="row"><button type="button" class="pri" data-sw="start">เริ่ม</button><button type="button" data-sw="pause">หยุด</button><button type="button" data-sw="lap">บันทึกรอบ</button><button type="button" data-sw="reset">ล้าง</button></div><div id="swL" class="muted"></div>
  </div></details>

  <details class="tcard"><summary>🔤 แปลงรูปแบบเวลา</summary><div>
   <label>เวลาที่ต้องการแปลง<input type="datetime-local" step="1" id="fIn" value="${nowV}"></label><div class="res" id="fRes"></div>
   <div class="row"><button type="button" data-now="fIn">ใส่เวลาปัจจุบัน</button><button type="button" data-c="fCopy">คัดลอกผลแปลงเวลา</button></div>
  </div></details>

  <details class="tcard"><summary>🧭 ลำดับเวลาไล่กล้อง (Timeline)</summary><div>
   <p class="muted" style="margin:0">พิมพ์เวลาต่อบรรทัด เช่น <code>08:10:30 จุดที่ 1</code> ระบบเรียงเวลาและคำนวณช่วงห่างให้</p>
   <label>วันที่อ้างอิง<input type="date" id="lDate" value="${today}"></label>
   <label>รายการเวลาและหมายเหตุ<textarea id="lIn" rows="5">08:10 จุดกล้องที่ 1&#10;08:25 จุดกล้องที่ 2&#10;08:42 จุดกล้องที่ 3</textarea></label>
   <div class="res tl" id="lRes"></div><div class="row"><button type="button" data-c="lCopy">คัดลอก Timeline</button></div>
  </div></details>`;
  if (window.TRACE_FIELD) window.TRACE_FIELD.mount(v); // การ์ดใหม่ "เทียบเวลาหน้างาน" (field.js) — การ์ดเดิมไม่เปลี่ยน
  update(); hist();
  clearInterval(st.clock); st.clock = setInterval(() => { const el = $('#tNow'); if (!el) return clearInterval(st.clock); el.textContent = fmtThai(new Date()); }, 1000);
  v.oninput = v.onchange = e => { if (e.target.id === 'pFile') return pickPhoto(e.target); update(); };
  v.onclick = onClick;
}
const val = id => parse($('#' + id)?.value);
function report() {
  const mode = $('#rMode').value;
  const onDate = id => { const m = ($('#' + id).value || '').match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/); if (!m) return null; return parse(`${$('#rDate').value || todayIso()}T${pad(+m[1])}:${m[2]}:${pad(+(m[3] || 0))}`); };
  const real = mode === 'datetime' ? val('rRealDT') : onDate('rReal'), cam = mode === 'datetime' ? val('rCamDT') : onDate('rCam');
  if (!real || !cam) return { ok: false, message: 'กรุณาใส่เวลาจริงและเวลากล้องให้ครบ' };
  const delta = cam - real, abs = Math.abs(delta);
  const incDate = mode === 'datetime' && (real.toDateString() !== cam.toDateString() || abs >= 86400000);
  const drift = formatDrift(abs);
  const direction = delta > 0 ? `กล้องเร็วกว่าเวลามาตรฐาน ${drift}` : delta < 0 ? `กล้องช้ากว่าเวลามาตรฐาน ${drift}` : 'กล้องตรงกับเวลามาตรฐาน';
  const f = d => incDate ? fmtThai(d) : fmtTime(d);
  return { ok: true, real, cam, realText: f(real), camText: f(cam), direction, note: incDate ? 'เทียบเวลาข้ามวัน/เกิน 24 ชม. ให้ระบุวันที่ประกอบ' : '', extra: t($('#rNote').value) };
}
const reportCopy = r => ['เทียบเวลากล้อง', `เวลาจริง (มาตรฐาน): ${r.realText}`, `เวลากล้อง: ${r.camText}`, `ส่วนต่างเวลา: ${r.direction}`, r.extra ? `บันทึก: ${r.extra}` : '', r.note ? `หมายเหตุ: ${r.note}` : ''].filter(Boolean).join('\n');
function update() {
  // ภาพ
  const real = val('pReal'), cam = val('pCam'), ev = val('pEv'), label = t($('#pLabel')?.value);
  if (!real || !cam) { $('#pRes').textContent = 'กรอกเวลาจริงและเวลาที่ปรากฏบนหน้าจอกล้อง'; $('#pConv').textContent = ''; }
  else { const diff = real - cam; $('#pRes').innerHTML = `<b>${Math.abs(diff) < 1000 ? '✅ ตรงกับเวลาจริง' : diff > 0 ? `⏪ กล้องช้ากว่าเวลาจริง ${esc(dur(diff))}` : `⏩ กล้องเร็วกว่าเวลาจริง ${esc(dur(diff))}`}</b>\n${esc(compareText(label, real, cam))}`; $('#pConv').textContent = ev ? convertText(real, cam, ev) : ''; }
  // รายงาน
  const mode = $('#rMode').value; document.querySelectorAll('[data-rm]').forEach(el => { el.hidden = el.dataset.rm !== mode; });
  const r = report(); $('#rRes').textContent = r.ok ? reportCopy(r) : r.message;
  // แปลงบนกล้อง
  const cr = val('cReal'), cs = val('cShown'), ct = val('cTarget');
  $('#cRes').textContent = cr && cs && ct ? (() => { const off = cr - cs, c = new Date(ct.getTime() + off); return `ส่วนต่างกล้อง: ${formatDuration(off)}\nเวลาบนกล้องที่แปลงแล้ว: ${fmtThai(c)}\nเวลาเฉพาะ: ${fmtTime(c)}`; })() : 'กรุณาใส่เวลาให้ครบ';
  // บวกลบ
  const ab = val('aBase'), amt = Number($('#aAmt').value || 0);
  $('#aRes').textContent = ab && isFinite(amt) ? (() => { const d = amt * +$('#aUnit').value * +$('#aMode').value, x = new Date(ab.getTime() + d); return `ผลลัพธ์: ${fmtThai(x)}\nเวลาเฉพาะ: ${fmtTime(x)}\nส่วนต่าง: ${formatDuration(d)}`; })() : 'กรุณาใส่เวลาและจำนวนให้ถูกต้อง';
  // รูปแบบ
  const fi = val('fIn'); $('#fRes').textContent = fi ? `รูปแบบไทย: ${fmtThai(fi)}\nISO: ${fi.toISOString()}\nวันที่: ${local(fi).slice(0, 10)}\nเวลา: ${fmtTime(fi)}\nUnix timestamp: ${Math.floor(fi / 1000)}` : 'กรุณาใส่เวลาที่ต้องการแปลง';
  // timeline
  const dv = $('#lDate').value || todayIso();
  const evs = ($('#lIn').value || '').split(/\r?\n/).map(l => { const m = t(l).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(.*)$/); if (!m || +m[1] > 23 || +m[2] > 59 || +(m[3] || 0) > 59) return null; const d = parse(`${dv}T${pad(+m[1])}:${m[2]}:${pad(+(m[3] || 0))}`); return d ? { date: d, note: m[4].trim() } : null; }).filter(Boolean).sort((a, b) => a.date - b.date);
  $('#lRes').innerHTML = evs.length ? evs.slice(0, 60).map((e, i) => `<div><b>${esc(fmtTime(e.date))}</b><span>${esc(e.note || 'ไม่ระบุจุด')}</span><small>${esc(i ? formatDuration(e.date - evs[i - 1].date) : 'เริ่มต้น')}</small></div>`).join('') : '<span>ยังไม่มีรายการ Timeline ที่อ่านได้</span>';
  swShow();
}
function hist() {
  const h = A().timecmp(); $('#hCount').textContent = h.length;
  $('#hList').innerHTML = h.length ? h.map(x => `<div class="hrow" data-hid="${esc(x.id)}"><span>${esc(x.text)}<br><small class="muted">${esc(x.from === 'mobile' ? '📱' : x.from === 'nexus' ? 'นำเข้าจากระบบเดิม' : '💻')} ${esc(new Date(x.at || x.createdAt).toLocaleString('th-TH'))}</small></span>${x.kind === 'field' && window.TRACE_FIELD ? '<button type="button" data-h="open">เปิด</button>' : ''}<button type="button" data-h="copy">คัดลอก</button><button type="button" class="ghost" data-h="del">ลบ</button></div>`).join('') : '<p class="muted">ยังไม่มีรายการ</p>';
  $('#hList').querySelectorAll('[data-h="open"]').forEach(b => { b.textContent = 'เปิดแก้ไข'; });
}
async function pickPhoto(input) {
  const file = input.files && input.files[0]; if (!file) return;
  if (st.url) URL.revokeObjectURL(st.url); st.url = URL.createObjectURL(file); const img = new Image(); img.src = st.url; try { await img.decode(); } catch {} st.img = img;
  const prev = $('#pPrev'); prev.src = st.url; prev.hidden = false;
  const when = new Date(Math.abs(Date.now() - file.lastModified) < 5 * 60 * 1000 ? Date.now() : file.lastModified || Date.now());
  for (const id of ['pReal', 'pCam', 'pEv']) $('#' + id).value = local(when);
  $('#pInfo').textContent = `เวลาจริงนำมาจากเวลาถ่ายภาพ: ${thDate(when)} ${hms(when)} น. — แก้ไขได้หากไม่ถูกต้อง แล้วกรอกเวลาที่ปรากฏบนหน้าจอกล้อง`;
  $('#pCam').focus(); update();
}
async function stamped() {
  const real = val('pReal'), cam = val('pCam'); if (!real || !cam) return null; const label = t($('#pLabel').value);
  const img = st.img; const W = img ? Math.min(1600, img.naturalWidth) : 1200, H = img ? Math.round(img.naturalHeight * W / img.naturalWidth) : 0; const bar = Math.round(W * 0.2);
  const c = document.createElement('canvas'); c.width = W; c.height = H + bar; const x = c.getContext('2d'); x.fillStyle = '#0b1d3a'; x.fillRect(0, 0, W, c.height); if (img) x.drawImage(img, 0, 0, W, H);
  const k = W / 1200, F = '"Sarabun","Leelawadee UI","Tahoma",sans-serif'; x.fillStyle = '#d4a537'; x.fillRect(0, H, W, 6 * k);
  const diff = real - cam; const lines = [[`${label || 'เทียบเวลากล้องวงจรปิด'}`, '#f3d27a', `700 ${30 * k}px ${F}`], [`เวลาจริง ${thDate(real)} ${hms(real)} น.   |   เวลาบนหน้าจอกล้อง ${hms(cam)} น.`, '#ffffff', `600 ${32 * k}px ${F}`], [Math.abs(diff) < 1000 ? 'เวลากล้องตรงกับเวลาจริง' : `กล้อง${diff > 0 ? 'ช้ากว่า' : 'เร็วกว่า'}เวลาจริง ${dur(diff)}`, '#fde68a', `700 ${36 * k}px ${F}`]];
  let y = H + 52 * k; for (const [s, col, f] of lines) { x.fillStyle = col; x.font = f; x.fillText(s, 30 * k, y, W - 60 * k); y += bar / 3.4; }
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
}
const swEl = () => st.sw.elapsedMs + (st.sw.running ? Date.now() - st.sw.startedAt : 0);
const swFmt = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(pad).join(':'); };
function swShow() { const d = $('#swD'); if (!d) return; d.textContent = swFmt(swEl()); $('#swL').innerHTML = st.sw.laps.length ? st.sw.laps.map((l, i) => `รอบ ${i + 1}: ${swFmt(l)}`).join(' · ') : 'ยังไม่มีรอบที่บันทึก'; }
async function onClick(e) {
  const app = A();
  const now = e.target.closest('[data-now]'); if (now) { const el = $('#' + now.dataset.now); const d = new Date(); el.value = el.type === 'time' ? timeVal(d) : local(d); update(); return; }
  const sw = e.target.closest('[data-sw]'); if (sw) { const a = sw.dataset.sw, s = st.sw;
    if (a === 'start' && !s.running) { s.running = true; s.startedAt = Date.now(); clearInterval(st.swTimer); st.swTimer = setInterval(() => { if (!$('#swD')) return clearInterval(st.swTimer); swShow(); }, 250); }
    else if (a === 'pause' && s.running) { s.elapsedMs = swEl(); s.running = false; }
    else if (a === 'lap') s.laps = [...s.laps, swEl()].slice(-10);
    else if (a === 'reset') { st.sw = { running: false, startedAt: 0, elapsedMs: 0, laps: [] }; }
    swShow(); return; }
  const h = e.target.closest('[data-h]'); if (h) { const id = h.closest('[data-hid]').dataset.hid; const x = app.timecmp().find(i => i.id === id); if (!x) return;
    if (h.dataset.h === 'copy') return app.copyText(x.text, 'ข้อความ');
    if (h.dataset.h === 'open') return window.TRACE_FIELD.load(x);
    try { app.delTimecmp(id); hist(); } catch { app.toast('ไม่มีอินเทอร์เน็ต ไม่สามารถแก้ไขได้'); } return; }
  const c = e.target.closest('[data-c]'); if (!c) return; const k = c.dataset.c;
  if (k === 'now') return app.copyText(`เวลาปัจจุบัน: ${fmtThai(new Date())}`, 'เวลา');
  const real = val('pReal'), cam = val('pCam'), ev = val('pEv'), label = t($('#pLabel').value);
  if (k.startsWith('p') && (!real || !cam)) return app.toast('กรอกเวลาจริงและเวลาบนหน้าจอกล้องก่อน');
  if (k === 'pCopy') return app.copyText(compareText(label, real, cam), 'ข้อความรายงาน');
  if (k === 'pConvCopy' && ev) return app.copyText(convertText(real, cam, ev), 'เวลาจริง');
  if (k === 'pKeep') { try { app.addTimecmp({ label, real: local(real), cam: local(cam), text: compareText(label, real, cam) }); hist(); app.toast('บันทึกเข้ารายการแล้ว (เปิดดูได้ทุกเครื่อง)'); } catch { app.toast('ไม่มีอินเทอร์เน็ต ไม่สามารถบันทึกได้'); } return; }
  if (k === 'pImg') { const blob = await stamped(); if (!blob) return; const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `เทียบเวลากล้อง ${label || ''} ${real.getFullYear() + 543}-${pad(real.getMonth() + 1)}-${pad(real.getDate())} ${pad(real.getHours())}${pad(real.getMinutes())}.jpg`.replace(/\s+/g, ' ').replace(/[\\/:*?"<>|]/g, ' '); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return app.toast('บันทึกภาพแล้ว (โฟลเดอร์ Downloads)'); }
  if (k === 'rCopy') { const r = report(); return r.ok ? app.copyText(reportCopy(r), 'รายงาน') : app.toast(r.message); }
  const map = { cCopy: 'cRes', aCopy: 'aRes', fCopy: 'fRes', lCopy: 'lRes' };
  if (map[k]) return app.copyText($('#' + map[k]).innerText.trim(), '');
}
window.TRACE_TIME = { render, compareText, convertText, hist };
})();
