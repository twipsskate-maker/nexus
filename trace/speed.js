/* NEXUS TRACE — ระยะทาง-ความเร็ว (คำนวณในเครื่องทั้งหมด ไม่บันทึก ไม่ส่งไปไหน)
   1) กรอก 2 ใน 3 (ระยะทาง / ความเร็ว / เวลา) ได้ตัวที่เหลือ
   2) ความเร็วเท่านี้ วิ่งได้กี่เมตร/กิโล ใน 1 วิ…1 ชม. และใช้เวลากี่นาทีต่อระยะ
   3) กล้อง 2 จุด: เวลาผ่านจุด A–B + ระยะ → ความเร็วเฉลี่ย · ไม่มีเวลาจุด B → ช่วงเวลาที่ควรไปถึง (ใช้ไล่กล้องถัดไป)
   หลัก: 1 กม./ชม. = 1/3.6 ม./วิ · ระยะจากพิกัด = เส้นตรง (haversine) ถนนจริงยาวกว่า ให้วัดใน Google Maps */
(() => {
'use strict';
const A = () => window.TRACE_APP;
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t = v => String(v ?? '').trim();
const pad = n => String(n).padStart(2, '0');
const num = v => { const s = t(v).replace(/,/g, ''); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
// ตัวเลขอ่านง่าย: ทศนิยมไม่เกิน d ตำแหน่ง ตัด 0 ท้าย
const nf = (n, d = 2) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('th-TH', { maximumFractionDigits: d });

// ---- เวลา ----
function dur(sec) { // 3725 → "1 ชั่วโมง 2 นาที 5 วินาที"
  let s = Math.round(Math.abs(sec)); const h = Math.floor(s / 3600); s %= 3600; const m = Math.floor(s / 60); s %= 60;
  return [h && `${h} ชั่วโมง`, m && `${m} นาที`, (s || (!h && !m)) && `${s} วินาที`].filter(Boolean).join(' ');
}
// เวลานาฬิกา hh:mm:ss / hh.mm / hhmmss → วินาทีของวัน
function clock(v) {
  const s = t(v).replace(/\s*น\.?$/, ''); let m = s.match(/^(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?$/);
  if (!m && /^\d{4}(\d{2})?$/.test(s)) m = [0, s.slice(0, 2), s.slice(2, 4), s.slice(4, 6) || '0'];
  if (!m) return null; const h = +m[1], mi = +m[2], se = +(m[3] || 0);
  return h < 24 && mi < 60 && se < 60 ? h * 3600 + mi * 60 + se : null;
}
const clockStr = sec => { sec = ((Math.round(sec) % 86400) + 86400) % 86400; return `${pad(Math.floor(sec / 3600))}.${pad(Math.floor(sec % 3600 / 60))}.${pad(sec % 60)}`; };
// ตัวเลขล้วนบนแป้นมือถือ → hh:mm:ss (เหมือนช่องเทียบเวลา)
function maskT(v) {
  if (!/^\d+$/.test(v) && !/^\d{2}:(\d{0,3}|\d{2}:\d{0,3})$/.test(v)) return v;
  const d = v.replace(/\D/g, '').slice(0, 6); return d.length > 4 ? `${d.slice(0, 2)}:${d.slice(2, 4)}:${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
}

// ---- สูตร ----
// กรอก 2 ใน 3 → ตัวที่เหลือ (km, kmh, sec) — find = 'time' | 'dist' | 'speed'
function solve(find, km, kmh, sec) {
  if (find === 'time') return km > 0 && kmh > 0 ? { sec: km / kmh * 3600 } : null;
  if (find === 'dist') return kmh > 0 && sec > 0 ? { km: kmh * sec / 3600 } : null;
  if (find === 'speed') return km > 0 && sec > 0 ? { kmh: km / (sec / 3600) } : null;
  return null;
}
function hav(a, b) { // กม. เส้นตรงบนผิวโลก
  const R = 6371.0088, r = x => x * Math.PI / 180, dLa = r(b.lat - a.lat), dLo = r(b.lng - a.lng);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
function coords(u) {
  u = t(u); const m = u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || u.match(/[?&](?:q|query|ll|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || u.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || u.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  return m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180 ? { lat: +m[1], lng: +m[2] } : null;
}
const distText = km => km < 1 ? `${nf(km * 1000, 0)} เมตร` : `${nf(km, 2)} กม.`;

const ST = { find: 'time', dist: '', unit: 'km', speed: '', h: '', m: '', s: '', q: '60', aT: '', bT: '', ab: '', aLoc: '', bLoc: '', lo: '30', hi: '60' };
const PRESET = [['เดิน', 5], ['วิ่ง', 10], ['รถจักรยานยนต์ในซอย', 30], ['ในเขตเมือง', 50], ['ถนนสายหลัก', 80], ['ทางหลวง', 100], ['ความเร็วสูง', 120]];

function kmOf() { const n = num(ST.dist); return n == null ? null : ST.unit === 'm' ? n / 1000 : n; }
function secOf() { const h = num(ST.h) || 0, m = num(ST.m) || 0, s = num(ST.s) || 0; const tot = h * 3600 + m * 60 + s; return tot > 0 ? tot : null; }

function resSolve() {
  const km = kmOf(), kmh = num(ST.speed), sec = secOf(), r = solve(ST.find, km, kmh, sec);
  if (!r) return { html: '<span class="muted">กรอกข้อมูลอีก 2 ช่องให้ครบ</span>', text: '' };
  if (r.sec != null) { const text = `ระยะทาง ${distText(km)} ด้วยความเร็ว ${nf(kmh, 1)} กม./ชม. ใช้เวลาประมาณ ${dur(r.sec)}`; return { html: `ใช้เวลา <b style="font-size:22px">${esc(dur(r.sec))}</b>\n<small class="muted">${esc(text)}</small>`, text }; }
  if (r.km != null) { const text = `ความเร็ว ${nf(kmh, 1)} กม./ชม. ในเวลา ${dur(sec)} ได้ระยะทางประมาณ ${distText(r.km)}`; return { html: `ได้ระยะทาง <b style="font-size:22px">${esc(distText(r.km))}</b>\n<small class="muted">${esc(text)}</small>`, text }; }
  const text = `ระยะทาง ${distText(km)} ใช้เวลา ${dur(sec)} ความเร็วเฉลี่ยประมาณ ${nf(r.kmh, 1)} กม./ชม.`;
  return { html: `ความเร็วเฉลี่ย <b style="font-size:22px">${esc(nf(r.kmh, 1))} กม./ชม.</b> <small class="muted">(${esc(nf(r.kmh / 3.6, 1))} ม./วินาที)</small>\n<small class="muted">${esc(text)}</small>`, text };
}
function quickTable() {
  const v = num(ST.q); if (!(v > 0)) return '<span class="muted">ระบุความเร็ว</span>';
  const ms = v / 3.6, per = [[1, '1 วินาที'], [5, '5 วินาที'], [10, '10 วินาที'], [30, '30 วินาที'], [60, '1 นาที'], [300, '5 นาที'], [600, '10 นาที'], [1800, '30 นาที'], [3600, '1 ชั่วโมง']];
  const need = [[0.1, '100 เมตร'], [0.5, '500 เมตร'], [1, '1 กม.'], [2, '2 กม.'], [5, '5 กม.'], [10, '10 กม.'], [20, '20 กม.'], [50, '50 กม.']];
  return `<p style="margin:0 0 6px"><b>${esc(nf(v, 1))} กม./ชม.</b> = <b>${esc(nf(ms, 2))} เมตร ทุก 1 วินาที</b></p>
   <div class="grid2"><table class="t"><tr><th>ในเวลา</th><th>ระยะทางที่ได้</th></tr>${per.map(([s, l]) => `<tr><td>${l}</td><td><b>${esc(distText(v * s / 3600))}</b></td></tr>`).join('')}</table>
   <table class="t"><tr><th>ระยะทาง</th><th>ใช้เวลา</th></tr>${need.map(([k, l]) => `<tr><td>${l}</td><td><b>${esc(dur(k / v * 3600))}</b></td></tr>`).join('')}</table></div>`;
}
// กล้อง 2 จุด
function abCalc() {
  const a = clock(ST.aT), b = clock(ST.bT), pa = coords(ST.aLoc), pb = coords(ST.bLoc);
  const straight = pa && pb ? hav(pa, pb) : null;
  let km = num(ST.ab); const typed = km != null && km > 0; if (!typed) km = null;
  const useKm = km != null ? km : straight;
  const out = { a, b, pa, pb, straight, km: useKm, typed };
  if (a != null && b != null) { let d = b - a; if (d < 0) d += 86400; out.sec = d; if (useKm && d > 0) out.kmh = useKm / (d / 3600); }
  if (a != null && b == null && useKm) { const lo = num(ST.lo), hi = num(ST.hi); if (lo > 0 && hi > 0) { const [s1, s2] = [Math.min(lo, hi), Math.max(lo, hi)]; out.win = { s1, s2, from: a + useKm / s2 * 3600, to: a + useKm / s1 * 3600 }; } }
  return out;
}
function abText(o) {
  if (o.kmh == null) return '';
  return `จากการตรวจสอบภาพกล้องวงจรปิด พบผ่านจุดที่ 1 เวลา ${clockStr(o.a)} น. และผ่านจุดที่ 2 เวลา ${clockStr(o.b)} น. ใช้เวลา ${dur(o.sec)} ระยะทาง${o.typed ? '' : 'เส้นตรง'}ประมาณ ${distText(o.km)} คิดเป็นความเร็วเฉลี่ยประมาณ ${nf(o.kmh, 1)} กิโลเมตรต่อชั่วโมง`;
}
function resAB() {
  const o = abCalc(), L = [];
  if (o.straight != null) L.push(`ระยะเส้นตรงจากพิกัด <b>${esc(distText(o.straight))}</b> <small class="muted">(ระยะทางถนนจริงยาวกว่า — กด "วัดระยะถนน" แล้วใส่ระยะทางจริง)</small>`);
  if (o.sec != null) L.push(`ใช้เวลาระหว่าง 2 จุด <b>${esc(dur(o.sec))}</b>`);
  if (o.kmh != null) {
    const warn = o.kmh > 150 ? ' <span class="tag" style="background:#fde2e0;color:#a4281e">ความเร็วผิดปกติ — ตรวจสอบเวลากล้องที่เทียบแล้วและระยะทาง</span>' : o.kmh < 3 ? ' <span class="tag">ความเร็วต่ำมาก — อาจหยุดแวะระหว่างทาง</span>' : '';
    L.push(`ความเร็วเฉลี่ย <b style="font-size:22px">${esc(nf(o.kmh, 1))} กม./ชม.</b>${warn}`);
  }
  if (o.win) L.push(`หากใช้ความเร็ว ${esc(nf(o.win.s1, 0))}–${esc(nf(o.win.s2, 0))} กม./ชม. ควรถึงจุดที่ 2 ประมาณ <b style="font-size:20px">${esc(clockStr(o.win.from))} – ${esc(clockStr(o.win.to))} น.</b>\n<small class="muted">ใช้ไล่ตรวจสอบภาพกล้องจุดถัดไป (เป็นเวลาจริง — แปลงเป็นเวลากล้องได้ที่หน้าเทียบเวลา)</small>`);
  if (!L.length) L.push('<span class="muted">ระบุเวลาผ่านจุดที่ 1 และระยะทาง (พิมพ์เอง หรือวางพิกัด 2 จุด) · มีเวลาจุดที่ 2 = คำนวณความเร็ว · ไม่มี = คำนวณช่วงเวลาที่ควรไปถึง</span>');
  return { html: L.join('\n'), text: abText(o), o };
}

function html() {
  const v = k => esc(ST[k]);
  const ro = (id, ph, k, mode = 'decimal') => `<input id="${id}" value="${v(k)}" placeholder="${esc(ph)}" inputmode="${mode}" autocomplete="off">`;
  const dis = k => ST.find === k ? ' disabled' : '';
  return `<h2>🚗 ระยะทาง-ความเร็ว</h2>
  <details class="tcard" open><summary>🧮 คำนวณระยะทาง / ความเร็ว / เวลา</summary><div>
   <div class="row" role="radiogroup">หาค่า: ${[['time', '⏱️ เวลา'], ['dist', '📏 ระยะทาง'], ['speed', '🚗 ความเร็ว']].map(([k, l]) => `<button type="button" data-find="${k}" class="${ST.find === k ? 'pri' : ''}" aria-pressed="${ST.find === k}">${l}</button>`).join('')}</div>
   <div class="grid2">
    <label>ระยะทาง<div class="row" style="flex-wrap:nowrap">${ro('spDist', 'เช่น 3.5', 'dist').replace('<input', `<input${dis('dist')}`)}<select id="spUnit" style="width:auto"${dis('dist')}><option value="km"${ST.unit === 'km' ? ' selected' : ''}>กม.</option><option value="m"${ST.unit === 'm' ? ' selected' : ''}>เมตร</option></select></div></label>
    <label>ความเร็ว (กม./ชม.)${ro('spSpeed', 'เช่น 60', 'speed').replace('<input', `<input${dis('speed')}`)}</label>
    <label>เวลา<div class="row" style="flex-wrap:nowrap;gap:4px">${[['spH', 'h', 'ชม.'], ['spM', 'm', 'นาที'], ['spS', 's', 'วินาที']].map(([id, k, l]) => `${ro(id, '0', k, 'numeric').replace('<input', `<input${dis('time')} style="width:60px" aria-label="${l}"`)}<small>${l}</small>`).join('')}</div></label>
   </div>
   <div class="row">${PRESET.map(([l, s]) => `<button type="button" class="ghost" data-sp="${s}" title="${s} กม./ชม.">${l} ${s}</button>`).join('')}</div>
   <div class="res" id="spRes" role="status"></div>
   <div class="row"><button type="button" data-c="copy1">คัดลอกข้อความ</button><button type="button" class="ghost" data-c="clear1">ล้างข้อมูล</button></div>
  </div></details>

  <details class="tcard" open><summary>📹 กล้อง 2 จุด → ความเร็วเฉลี่ย / เวลาที่ควรไปถึง</summary><div>
   <p class="muted" style="margin:0">ใช้เวลาจริง (ที่เทียบเวลากล้องแล้ว) · คำนวณข้ามเวลาเที่ยงคืนได้ · พิมพ์เฉพาะตัวเลข เช่น 195035</p>
   <div class="grid2">
    <label>เวลาผ่านจุดที่ 1${ro('spAT', 'ชช:นน:วว', 'aT', 'numeric')}</label>
    <label>เวลาผ่านจุดที่ 2 (ไม่บังคับ)${ro('spBT', 'ชช:นน:วว', 'bT', 'numeric')}</label>
    <label>ระยะทางถนน (กม.)${ro('spAB', 'จาก Google Maps เช่น 4.2', 'ab')}</label>
   </div>
   <details><summary class="muted">หรือวางพิกัด / ลิงก์ Google Maps 2 จุด (คำนวณระยะเส้นตรง)</summary><div class="grid2" style="margin-top:6px">
    <label>จุดที่ 1${ro('spALoc', '13.6xxxxx, 100.6xxxxx', 'aLoc', 'url')}</label><label>จุดที่ 2${ro('spBLoc', '13.6xxxxx, 100.6xxxxx', 'bLoc', 'url')}</label></div>
    <div class="row" style="margin-top:6px"><button type="button" data-c="route">🗺️ วัดระยะถนนใน Google Maps</button></div></details>
   <label class="row" style="gap:6px">กรณีไม่มีเวลาจุดที่ 2: คำนวณที่ความเร็ว${ro('spLo', '30', 'lo').replace('<input', '<input style="width:70px"')}ถึง${ro('spHi', '60', 'hi').replace('<input', '<input style="width:70px"')}กม./ชม.</label>
   <div class="res" id="spABRes" role="status"></div>
   <div class="row"><button type="button" data-c="copy2">คัดลอกข้อความรายงาน</button><button type="button" class="ghost" data-c="clear2">ล้างข้อมูล</button></div>
  </div></details>

  <details class="tcard" open><summary>🚦 ตารางระยะทางตามความเร็ว</summary><div>
   <label class="row" style="gap:6px">ความเร็ว${ro('spQ', '60', 'q').replace('<input', '<input style="width:90px"')}กม./ชม.</label>
   <div class="row">${PRESET.map(([l, s]) => `<button type="button" class="ghost" data-q="${s}">${l} ${s}</button>`).join('')}</div>
   <div id="spTable"></div>
  </div></details>
  <p class="muted">คำนวณภายในเครื่องนี้ ไม่บันทึกข้อมูล · ผลลัพธ์เป็นค่าประมาณ (ความเร็วเฉลี่ย ไม่ใช่ความเร็ว ณ ขณะใดขณะหนึ่ง)</p>`;
}
const IDS = { spDist: 'dist', spSpeed: 'speed', spH: 'h', spM: 'm', spS: 's', spQ: 'q', spAT: 'aT', spBT: 'bT', spAB: 'ab', spALoc: 'aLoc', spBLoc: 'bLoc', spLo: 'lo', spHi: 'hi' };
function update() {
  const r1 = $('#spRes'); if (r1) r1.innerHTML = resSolve().html;
  const r2 = $('#spABRes'); if (r2) r2.innerHTML = resAB().html;
  const tb = $('#spTable'); if (tb) tb.innerHTML = quickTable();
}
async function copy(text) {
  if (!text) return A().toast('ยังไม่มีผลลัพธ์ให้คัดลอก');
  try { await navigator.clipboard.writeText(text); A().toast('คัดลอกแล้ว'); } catch { A().toast('คัดลอกไม่สำเร็จ — กดค้างที่ข้อความเพื่อคัดลอก'); }
}
function render(v) {
  v.innerHTML = html(); update();
  v.oninput = e => {
    const k = IDS[e.target.id]; if (k) { if (k === 'aT' || k === 'bT') { const m = maskT(e.target.value); if (m !== e.target.value) e.target.value = m; } ST[k] = e.target.value; update(); }
    if (e.target.id === 'spUnit') { ST.unit = e.target.value; update(); }
  };
  v.onchange = v.oninput;
  v.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.find) { // ค่าที่เพิ่งคำนวณได้ ใส่ลงช่องก่อนสลับ
      const sol = solve(ST.find, kmOf(), num(ST.speed), secOf());
      if (sol && sol.sec != null) { const s = Math.round(sol.sec); ST.h = String(Math.floor(s / 3600) || ''); ST.m = String(Math.floor(s % 3600 / 60) || ''); ST.s = String(s % 60 || ''); }
      if (sol && sol.km != null) { ST.dist = String(+(ST.unit === 'm' ? sol.km * 1000 : sol.km).toFixed(ST.unit === 'm' ? 0 : 3)); }
      if (sol && sol.kmh != null) ST.speed = String(+sol.kmh.toFixed(1));
      ST.find = b.dataset.find; return render(v); }
    if (b.dataset.sp) { if (ST.find === 'speed') ST.find = 'time'; ST.speed = b.dataset.sp; return render(v); }
    if (b.dataset.q) { ST.q = b.dataset.q; const i = $('#spQ'); if (i) i.value = ST.q; return update(); }
    const c = b.dataset.c;
    if (c === 'copy1') return copy(resSolve().text);
    if (c === 'copy2') return copy(resAB().text);
    if (c === 'clear1') { Object.assign(ST, { dist: '', speed: '', h: '', m: '', s: '' }); return render(v); }
    if (c === 'clear2') { Object.assign(ST, { aT: '', bT: '', ab: '', aLoc: '', bLoc: '' }); return render(v); }
    if (c === 'route') { const pa = coords(ST.aLoc), pb = coords(ST.bLoc); if (!pa || !pb) return A().toast('โปรดวางพิกัดให้ครบ 2 จุดก่อน');
      window.open(`https://www.google.com/maps/dir/?api=1&origin=${pa.lat},${pa.lng}&destination=${pb.lat},${pb.lng}&travelmode=driving`, '_blank', 'noopener,noreferrer'); return A().toast('ดูระยะทาง (กม.) ใน Google Maps แล้วกรอกในช่อง "ระยะทางถนน"'); }
  };
}
window.TRACE_SPEED = { render, _t: { dur, clock, clockStr, maskT, solve, hav, coords, distText, abCalc, abText, ST } };
})();
