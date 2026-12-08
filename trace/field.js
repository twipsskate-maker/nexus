/* NEXUS TRACE — เทียบเวลาหน้างาน (เฟส 1) : การ์ดใหม่หน้าเดียว เพิ่มไว้บนสุดของหน้าเทียบเวลา (การ์ดเดิมไม่แตะ)
   จุด → Google Maps/GPS → เซิฟ/กล้อง → ภาพ (ถ่ายพร้อมนาฬิกาเวลาจริง / เลือกภาพ / ไม่ใส่) → เวลาจริง/เวลากล้อง → ผล → หาภาพ → 🔍 พบ
   ออก: รายงาน LINE · ย่อหน้ารายงาน · ภาพสแตมป์ (ตรากอง กรอบดำ) · เก็บเข้ารายการ (เข้ารหัส เห็นทุกเครื่อง) — คำนวณในเครื่องทั้งหมด */
(() => {
'use strict';
const A = () => window.TRACE_APP;
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t = v => String(v ?? '').trim();
const pad = n => String(n).padStart(2, '0');
const hms = d => `${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;
const thShort = d => d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
const thLong = d => d.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
const inp = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear() + 543} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const sameDay = (a, b) => a.toDateString() === b.toDateString();
function dur(ms) { let s = Math.round(Math.abs(ms) / 1000); const d = Math.floor(s / 86400); s %= 86400; const h = Math.floor(s / 3600); s %= 3600; const m = Math.floor(s / 60); s %= 60;
  return [d && `${d} วัน`, h && `${h} ชั่วโมง`, m && `${m} นาที`, (s || (!d && !h && !m)) && `${s} วินาที`].filter(Boolean).join(' '); }
// วันเวลาแบบที่พิมพ์: 04/12/2569 19:50:35 · 4-12-26 19.50 · ปี พ.ศ./ค.ศ. ได้ทั้งคู่ · พิมพ์แค่เวลาได้ (ใช้วันที่ของ base)
function parseTh(s, base) {
  s = t(s).replace(/\s+น\.?$/, ''); if (!s) return null;
  let m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/) || s.match(/^(\d{1,2})\.(\d{2})(?:\.(\d{2}))?$/);
  if (m) { if (!base) return null; const d = new Date(base); d.setHours(+m[1], +m[2], +(m[3] || 0), 0); return +m[1] < 24 && +m[2] < 60 ? d : null; }
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})[\sT,]+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$/); if (!m) return null;
  let y = +m[3]; if (y < 100) y = y >= 50 ? 2500 + y : 2000 + y; if (y > 2400) y -= 543;
  const d = new Date(y, +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0));
  return d.getDate() === +m[1] && d.getMonth() === +m[2] - 1 && +m[4] < 24 && +m[5] < 60 ? d : null;
}
// ---- สถานะ (คงไว้แม้หน้าวาดใหม่ตอนซิงก์) ----
const F = { inc: '', site: '', map: '', lat: '', lng: '', srv: '', cam: '', real: '', camT: '', tol: '5', want: '', found: '', foundCam: '', insp: localStorage.getItem('tr-insp') || '', unit: localStorage.getItem('tr-unit') || 'กก.สส.3 บก.สส.ภ.1', photo: null, photoUrl: '', photoNote: '', fphoto: null, fphotoUrl: '', box: null, shape: localStorage.getItem('tr-shape') || 'oval', tag: '' };
const FIELDS = { fwInc: 'inc', fwSite: 'site', fwMap: 'map', fwSrv: 'srv', fwCam: 'cam', fwTol: 'tol', fwFound: 'found', fwInsp: 'insp', fwUnit: 'unit', fwTag: 'tag',
  fwRealD: 'realD', fwRealT: 'realT', fwCamD: 'camD', fwCamTm: 'camTm', fwWantD: 'wantD', fwWantT: 'wantT', fwFcD: 'fcD', fwFcT: 'fcT' };
// วันเวลาแยก 2 ช่อง (วันที่ / เวลา) — มือถือขึ้นแป้นตัวเลข ไม่มี / : ระบบเติมให้เองตอนพิมพ์
const PARTS = { real: ['realD', 'realT'], camT: ['camD', 'camTm'], want: ['wantD', 'wantT'], foundCam: ['fcD', 'fcT'] };
const PART_OF = {}; for (const [k, [a, b]] of Object.entries(PARTS)) { PART_OF[a] = [k, 'd']; PART_OF[b] = [k, 't']; F[a] = ''; F[b] = ''; }
function compose(k) { const [a, b] = PARTS[k]; F[k] = [t(F[a]), t(F[b])].filter(Boolean).join(' '); }
function setDT(k, s) { const [a, b] = PARTS[k], p = t(s).split(/\s+/).filter(Boolean); F[a] = p.length > 1 ? p[0] : ''; F[b] = p.length > 1 ? p[1] : (p[0] || ''); compose(k); }
function maskD(v) { if (!/^\d+$/.test(v) && !/^\d{2}\/(\d{0,3}|\d{2}\/\d{0,5})$/.test(v)) return v; const d = v.replace(/\D/g, '').slice(0, 8); return d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d; }
function maskT(v) { if (!/^\d+$/.test(v) && !/^\d{2}:(\d{0,3}|\d{2}:\d{0,3})$/.test(v)) return v; const d = v.replace(/\D/g, '').slice(0, 6); return d.length > 4 ? `${d.slice(0, 2)}:${d.slice(2, 4)}:${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d; }
let emblem = null; (() => { const i = new Image(); i.onload = () => { emblem = i; }; i.src = 'assets/emblem.jpg'; })();

function calc() {
  const real = parseTh(F.real), cam = parseTh(F.camT, real || new Date());
  if (!real || !cam) return null;
  if (/^\d{1,2}[:.]\d{2}([:.]\d{2})?(\s*น\.?)?$/.test(t(F.camT))) { // พิมพ์แค่เวลา → ใช้วันที่ใกล้เวลาจริงที่สุด (ข้ามเที่ยงคืนได้)
    if (cam - real > 43200000) cam.setDate(cam.getDate() - 1); else if (real - cam > 43200000) cam.setDate(cam.getDate() + 1); }
  const diff = cam - real; // + = กล้องเร็ว, − = กล้องช้า (ตามแนวทาง: offset = เวลาบนภาพ − เวลาจริง)
  const same = Math.abs(diff) < 1000;
  const res = same ? 'กล้องตรงกับเวลาจริง' : `กล้อง${diff < 0 ? 'ช้ากว่า' : 'เร็วกว่า'}เวลาจริง ${dur(diff)}`;
  const tol = +F.tol || 0;
  return { real, cam, diff, same, res, sign: same ? '' : diff < 0 ? '−' : '+', tol };
}
function evTimes(c) { // เวลาที่ใช้ในรายงาน: ถ้ามีเวลาบนกล้องตอนที่พบ ใช้อันนั้น (วันเกิดเหตุ) ไม่งั้นใช้เวลาที่เทียบ
  const fc = parseTh(F.foundCam, c.cam);
  return fc ? { cam: fc, real: new Date(fc.getTime() - c.diff), found: true } : { cam: c.cam, real: c.real, found: false };
}
const siteLine = () => [t(F.site) ? `กล้อง ${t(F.site)}` : 'กล้อง', t(F.srv), t(F.cam)].filter(Boolean).join(' · ');
function lineText(c) {
  const e = evTimes(c);
  return [t(F.inc), `📍 จุด : ${siteLine()}`,
    `🕗 เวลากล้อง:  วันที่ ${thShort(e.cam)} เวลา ${hms(e.cam)} น.`,
    `🕗 เวลาจริง:     วันที่ ${thShort(e.real)} เวลา ${hms(e.real)} น.`,
    `⏰ : ${c.res}`,
    t(F.found) ? `🔍 : จากการตรวจสอบภาพจากกล้องวงจรปิด พบ ${t(F.found)}` : ''].filter(Boolean).join('\n');
}
function paraText(c) {
  const e = evTimes(c), site = [t(F.site) && `กล้องวงจรปิด ${t(F.site)}`, t(F.srv) && `(${t(F.srv)})`].filter(Boolean).join(' ');
  let s = `จากการตรวจสอบเทียบเวลากล้องวงจรปิด${site ? ' ' + site : ''} เมื่อวันที่ ${thLong(c.real)} โดยเทียบกับเวลามาตรฐานจากโทรศัพท์เคลื่อนที่ซึ่งรับเวลาอัตโนมัติจากเครือข่าย เวลาจริง ${hms(c.real)} น. กล้องวงจรปิดแสดง${sameDay(c.real, c.cam) ? '' : `วันที่ ${thLong(c.cam)} `}เวลา ${hms(c.cam)} น. `;
  s += c.same ? 'เวลาของกล้องวงจรปิดตรงกับเวลาจริง' : `เวลาของกล้องวงจรปิด${c.diff < 0 ? 'ช้ากว่า' : 'เร็วกว่า'}เวลาจริง ${dur(c.diff)} ดังนั้นเวลาที่ปรากฏในกล้องวงจรปิดดังกล่าวต้อง${c.diff < 0 ? 'บวกเพิ่ม' : 'หักออก'} ${dur(c.diff)} จึงจะเป็นเวลาจริง`;
  if (e.found && !sameDay(e.real, c.real)) { const days = Math.round((new Date(c.real.toDateString()) - new Date(e.real.toDateString())) / 86400000); if (days > 0) s += ` ทั้งนี้ การเทียบเวลากระทำหลังวันเกิดเหตุ (${thLong(e.real)}) เป็นเวลา ${days} วัน`; }
  return s + ' เวลาที่ระบุในรายงานฉบับนี้ได้ปรับเป็นเวลาจริงแล้วทั้งสิ้น';
}
function coordsFrom(u) {
  u = t(u); let m = u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || u.match(/[?&](?:q|query|ll|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || u.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || u.match(/^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/);
  return m ? { lat: (+m[1]).toFixed(6), lng: (+m[2]).toFixed(6) } : null;
}

function html() {
  const v = k => esc(F[k]);
  const dtIn = (idD, kD, idT, kT, phD) => `<input id="${idD}" value="${v(kD)}" placeholder="${esc(phD || 'วว/ดด/ปปปป')}" inputmode="numeric" autocomplete="off" aria-label="วันที่"><input id="${idT}" value="${v(kT)}" placeholder="ชช:นน:วว" inputmode="numeric" autocomplete="off" aria-label="เวลา">`;
  return `<details class="tcard fw" open id="fwCard"><summary>📍 เทียบเวลาหน้างาน</summary><div>
   <label>ชื่อเหตุ (เว้นได้)<input id="fwInc" value="${v('inc')}" placeholder="เช่น เหตุรถจยย. Honda Scoopy i S12 (คันที่ขี่ไปจอดข้างรถยนต์ต้องสงสัย)"></label>
   <label>จุด<input id="fwSite" value="${v('site')}" placeholder="เช่น หน้าหมู่บ้านซิตี้ (ขึ้นเป็น กล้องวงจรปิด หน้าหมู่บ้านซิตี้)"></label>
   <div class="row"><button type="button" data-f="gmap">🗺️ เปิด Google Maps</button><button type="button" data-f="gps">📡 GPS ตรงนี้</button><small class="muted" id="fwCoord">${F.lat ? `พิกัด ${esc(F.lat)}, ${esc(F.lng)}` : ''}</small></div>
   <label>ลิงก์ Google Maps (แชร์ตำแหน่งแล้ววางที่นี่ หรือพิมพ์พิกัด)<input id="fwMap" value="${v('map')}" placeholder="https://maps.app.goo.gl/… หรือ 13.6xxxxx, 100.6xxxxx" inputmode="url"></label>
   <div class="grid2"><label>เซิฟ (มีหลายเซิฟค่อยใส่)<input id="fwSrv" value="${v('srv')}" placeholder="เช่น เซิฟ 1 ป้อมยาม"></label><label>กล้อง (พิมพ์เอง)<input id="fwCam" value="${v('cam')}" placeholder="เช่น กล้องส่องภายใน"></label></div>
   <div class="row"><button type="button" class="gold" data-f="shoot">📷 ถ่ายจอ DVR (มีนาฬิกาเวลาจริง)</button><label class="shot" style="padding:7px 12px;border-width:1px">🖼️ เลือกภาพที่มีอยู่<input type="file" accept="image/*" id="fwPick" hidden></label>${F.photo ? '<button type="button" class="ghost" data-f="nophoto">เอาภาพออก</button>' : ''}</div>
   ${F.photoUrl ? `<img src="${esc(F.photoUrl)}" class="prev" alt="ภาพจอกล้อง">` : ''}<small class="muted" id="fwPhotoNote">${esc(F.photoNote || 'ไม่ใส่ภาพก็ได้ — พิมพ์เวลาเองทั้งสองช่อง')}</small>
   <div class="fw-dt"><b>เวลาจริง</b>${dtIn('fwRealD', 'realD', 'fwRealT', 'realT')}<button type="button" data-f="now" title="ใส่เวลาปัจจุบัน">ตอนนี้</button>
    <b>เวลากล้อง</b>${dtIn('fwCamD', 'camD', 'fwCamTm', 'camTm', 'วันเดียวกัน')}<span></span></div>
   <div class="row"><small class="muted">พิมพ์แต่ตัวเลข เช่น 04122569 / 195035 ระบบใส่ / : ให้เอง · ปี พ.ศ. หรือ ค.ศ. ก็ได้</small><label class="row" style="gap:4px">อ่านคลาด ±<select id="fwTol" style="width:auto">${['0', '2', '5', '10', '30'].map(x => `<option value="${x}"${F.tol === x ? ' selected' : ''}>${x} วิ</option>`).join('')}</select></label></div>
   <div class="res" id="fwRes" role="status"></div>
   <div class="fw-dt"><b>หาภาพ: เวลาจริงที่อยากดู</b>${dtIn('fwWantD', 'wantD', 'fwWantT', 'wantT', 'วันที่เทียบ')}<span></span></div>
   <div class="res" id="fwWantRes" hidden></div>
   <label>🔍 พบ (เว้นได้)<textarea id="fwFound" rows="2" placeholder="เช่น รถจยย. ขับขี่มุ่งหน้า ปั๊มบางจาก > จุดรถยนต์ต้องสงสัยจอดรอ">${v('found')}</textarea></label>
   <div class="fw-dt"><b>เวลาบนกล้องตอนที่พบ (วันเกิดเหตุ)</b>${dtIn('fwFcD', 'fcD', 'fwFcT', 'fcT', 'วันเกิดเหตุ')}<span></span></div><small class="muted">เว้นได้ — ถ้าเว้น รายงานใช้เวลาที่เทียบ</small>
   <div class="row"><label class="shot" style="padding:7px 12px;border-width:1px">🖼️ ภาพที่พบ (ใส่กรอบแดง)<input type="file" accept="image/*" id="fwFPick" hidden></label>${F.fphoto ? '<button type="button" class="ghost" data-f="nobox">ล้างกรอบแดง</button><button type="button" class="ghost" data-f="nofphoto">เอาภาพพบออก</button>' : ''}</div>
   ${F.fphotoUrl ? `<div class="fw-boxwrap" id="fwBoxWrap"><img src="${esc(F.fphotoUrl)}" alt="ภาพที่พบ" draggable="false"><div class="fw-box${F.shape === 'oval' ? ' oval' : ''}" id="fwBox"${F.box ? ` style="left:${F.box.x * 100}%;top:${F.box.y * 100}%;width:${F.box.w * 100}%;height:${F.box.h * 100}%"` : ' hidden'}></div></div><small class="muted">ลากนิ้ว/เมาส์บนภาพเพื่อตีกรอบแดงที่เป้าหมาย (ลากใหม่ = กรอบใหม่)</small><div class="grid2"><label>รูปกรอบ<select id="fwShape"><option value="oval"${F.shape === 'oval' ? ' selected' : ''}>วงรีแดง</option><option value="rect"${F.shape === 'rect' ? ' selected' : ''}>สี่เหลี่ยมแดง</option></select></label><label>ป้ายเหลืองที่กรอบ (เว้นได้)<input id="fwTag" value="${v('tag')}" placeholder="เช่น รถจยย.ต้องสงสัย"></label></div>` : ''}
   <details><summary class="muted">ผู้ตรวจบนภาพสแตมป์ (จำไว้ในเครื่องนี้)</summary><div class="grid2" style="margin-top:6px"><label>ผู้ตรวจ<input id="fwInsp" value="${v('insp')}" placeholder="ยศ ชื่อ นามสกุล"></label><label>หน่วย<input id="fwUnit" value="${v('unit')}"></label></div></details>
   <pre class="res" id="fwLine" style="font-family:inherit;margin:0"></pre>
   <div class="row"><button type="button" class="pri" data-f="copyLine">คัดลอกรายงาน LINE</button><button type="button" data-f="line">📤 ส่ง LINE (ข้อความ+ภาพ)</button><button type="button" data-f="img">💾 ภาพเทียบเวลา</button>${F.fphoto ? '<button type="button" data-f="fimg">💾 ภาพที่พบ</button>' : ''}<button type="button" data-f="para">คัดลอกย่อหน้ารายงาน</button><button type="button" data-f="save">เก็บเข้ารายการ</button><button type="button" data-f="csv">📊 ตาราง Excel ทุกจุด</button><button type="button" class="ghost" data-f="clear">ล้างหน้านี้</button></div>
   <div class="warn" id="fwQueue"${Q.length ? '' : ' hidden'}>⏳ รอเก็บเข้ารายการ ${Q.length} รายการ (ออฟไลน์)</div>
  </div></details>`;
}
function show() {
  const c = calc(), res = $('#fwRes'); if (!res) return;
  if (!c) { res.innerHTML = F.real || F.camT ? '<span class="muted">พิมพ์วันเวลาให้ครบ เช่น 04/12/2569 19:50:35</span>' : '<span class="muted">กรอกเวลาจริงและเวลากล้อง</span>'; $('#fwLine').textContent = ''; $('#fwWantRes').hidden = true; return; }
  const day = Math.abs(c.diff) >= 86400000, big = Math.abs(c.diff) > 1800000;
  res.innerHTML = `<b style="font-size:18px">${esc(c.sign ? c.sign + ' ' : '')}${esc(c.res)}</b>${c.tol ? ` <small class="muted">(± ${c.tol} วินาที)</small>` : ''}<br><small>${c.same ? 'ใช้เวลาบนกล้องได้เลย' : c.diff < 0 ? `เวลาบนกล้อง + ${esc(dur(c.diff))} = เวลาจริง` : `เวลาบนกล้อง − ${esc(dur(c.diff))} = เวลาจริง`}</small>` +
    (day ? '<div class="warn" style="margin-top:6px">คลาดเกิน 1 วัน — หาภาพให้เปิดที่ <b>วันที่ของกล้อง</b> ไม่ใช่วันที่จริง (ไม่งั้นจะหาไม่เจอแล้วเข้าใจผิดว่าภาพถูกทับ)</div>' : big ? '<div class="warn" style="margin-top:6px">คลาดเกิน 30 นาที — ตรวจว่าเครื่องตั้งเขตเวลา/วันที่ผิดหรือไม่</div>' : '');
  const w = parseTh(F.want, c.real), wr = $('#fwWantRes');
  if (w) { const at = new Date(w.getTime() + c.diff); wr.hidden = false; wr.innerHTML = `ไปเปิดดูบนกล้องที่ <b style="font-size:17px">วันที่ ${esc(thShort(at))} เวลา ${esc(hms(at))} น.</b><br><small class="muted">ช่วงดูแนะนำ ${esc(hms(new Date(at - 900000)))}–${esc(hms(new Date(+at + 900000)))} น. (±15 นาที)</small>`; }
  else wr.hidden = true;
  $('#fwLine').textContent = lineText(c);
}
function mount(v) {
  const anchor = v.querySelector('details.tcard'); if (!anchor) return;
  anchor.insertAdjacentHTML('beforebegin', html());
  const card = $('#fwCard');
  card.addEventListener('input', e => { const k = FIELDS[e.target.id]; if (!k) return;
    if (PART_OF[k]) { const [whole, kind] = PART_OF[k], m = (kind === 'd' ? maskD : maskT)(e.target.value); if (m !== e.target.value) e.target.value = m; F[k] = m; compose(whole); return show(); }
    F[k] = e.target.value; if (k === 'insp' || k === 'unit') localStorage.setItem('tr-' + k, F[k]); if (k === 'map') { const c = coordsFrom(F.map); if (c) { F.lat = c.lat; F.lng = c.lng; $('#fwCoord').textContent = `พิกัด ${c.lat}, ${c.lng}`; } else if (/goo\.gl|maps\.app/.test(F.map)) $('#fwCoord').textContent = 'ลิงก์สั้นเก็บไว้เปิดแผนที่ได้ แต่ไม่มีตัวเลขพิกัด — ถ้าอยู่ที่จุดกด 📡 GPS'; } show(); });
  card.addEventListener('change', e => { if (e.target.id === 'fwTol') { F.tol = e.target.value; show(); } if (e.target.id === 'fwPick') pick(e.target); if (e.target.id === 'fwFPick') pickFound(e.target); if (e.target.id === 'fwShape') { F.shape = e.target.value; localStorage.setItem('tr-shape', F.shape); const bx = $('#fwBox'); if (bx) bx.classList.toggle('oval', F.shape === 'oval'); } });
  card.addEventListener('click', onClick);
  boxDraw();
  show();
}
function pickFound(input) { const f = input.files && input.files[0]; input.value = ''; if (!f) return; if (F.fphotoUrl) URL.revokeObjectURL(F.fphotoUrl); F.fphoto = f; F.fphotoUrl = URL.createObjectURL(f); F.box = null; rerender(); }
function boxDraw() { // ตีกรอบแดงบนภาพที่พบ (เก็บเป็นสัดส่วน 0–1 ใช้ได้ทุกขนาดภาพ)
  const wrap = $('#fwBoxWrap'), box = $('#fwBox'); if (!wrap) return; let st = null;
  const pt = e => { const r = wrap.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  const paint = b => { box.hidden = false; Object.assign(box.style, { left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%' }); };
  wrap.addEventListener('pointerdown', e => { e.preventDefault(); st = pt(e); wrap.setPointerCapture(e.pointerId); });
  wrap.addEventListener('pointermove', e => { if (!st) return; const p = pt(e); F.box = { x: Math.min(st.x, p.x), y: Math.min(st.y, p.y), w: Math.abs(p.x - st.x), h: Math.abs(p.y - st.y) }; paint(F.box); });
  const end = () => { if (st && F.box && (F.box.w < 0.01 || F.box.h < 0.01)) { F.box = null; box.hidden = true; } st = null; };
  wrap.addEventListener('pointerup', end); wrap.addEventListener('pointercancel', end);
}
function rerender() { const c = $('#fwCard'); if (!c) return; const open = c.open; c.outerHTML = html(); const n = $('#fwCard'); n.open = open; const v = n.parentElement; n.remove(); mount(v); }
function setPhoto(blob, note) { if (F.photoUrl) URL.revokeObjectURL(F.photoUrl); F.photo = blob; F.photoUrl = blob ? URL.createObjectURL(blob) : ''; F.photoNote = note || ''; rerender(); }

// ---- เวลาในไฟล์ภาพ (EXIF DateTimeOriginal) ----
function exifDate(buf) {
  try { const v = new DataView(buf); if (v.getUint16(0) !== 0xFFD8) return null; let o = 2;
    while (o + 10 < v.byteLength) { const mk = v.getUint16(o), len = v.getUint16(o + 2);
      if (mk === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) { const b = o + 10, le = v.getUint16(b) === 0x4949; const g16 = p => v.getUint16(p, le), g32 = p => v.getUint32(p, le);
        const ifd = p => { const n = g16(p), r = {}; for (let i = 0; i < n; i++) { const e = p + 2 + i * 12; r[g16(e)] = { n: g32(e + 4), at: e + 8 }; } return r; };
        const s = x => { if (!x) return ''; const p = x.n > 4 ? b + g32(x.at) : x.at; let r = ''; for (let i = 0; i < x.n - 1 && p + i < v.byteLength; i++) r += String.fromCharCode(v.getUint8(p + i)); return r; };
        const i0 = ifd(b + g32(b + 4)); let d = ''; if (i0[0x8769]) { const ex = ifd(b + g32(i0[0x8769].at)); d = s(ex[0x9003]) || s(ex[0x9004]); } d = d || s(i0[0x0132]);
        const m = d.match(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; }
      if ((mk & 0xFF00) !== 0xFF00) return null; o += 2 + len; }
  } catch {} return null;
}
async function pick(input) {
  const f = input.files && input.files[0]; input.value = ''; if (!f) return;
  let when = null; try { when = exifDate(await f.slice(0, 256 * 1024).arrayBuffer()); } catch {}
  const src = when ? 'เวลาถ่ายในไฟล์ภาพ' : 'เวลาไฟล์ (อาจไม่ใช่เวลาถ่าย)'; when = when || new Date(f.lastModified || Date.now());
  setDT('real', inp(when)); setPhoto(f, `เวลาจริงเติมจาก${src}: ${thShort(when)} ${hms(when)} น. — ตรวจก่อนใช้ ถ้าภาพส่งผ่าน LINE มาเวลามักหาย ให้พิมพ์เอง`);
  setTimeout(() => $('#fwCamTm') && $('#fwCamTm').focus(), 50);
}

// ---- กล้องถ่ายภาพ มีนาฬิกาเวลาจริงบนจอ (กดชัตเตอร์ = ล็อกเวลาจริง + ฝังนาฬิกาลงภาพ) ----
async function shoot() {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); }
  catch { A().toast('เปิดกล้องในหน้านี้ไม่ได้ — ใช้กล้องของเครื่องแทน'); const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.capture = 'environment'; i.onchange = () => { const f = i.files[0]; if (!f) return; const now = new Date(); setDT('real', inp(now)); setPhoto(f, `เวลาจริง = ตอนได้ภาพ ${hms(now)} น. (กล้องของเครื่อง ไม่มีนาฬิกาบนภาพ)`); }; i.click(); return; }
  const ov = document.createElement('div'); ov.className = 'fw-cam';
  ov.innerHTML = `<video playsinline muted autoplay></video><div class="fw-clock"><small>เวลาจริง (เดินทุกวินาที)</small><b></b><small></small></div><div class="fw-bar"><button type="button" data-x="close">ยกเลิก</button><button type="button" class="fw-shutter" data-x="snap" aria-label="ถ่ายภาพ"></button><span></span></div>`;
  document.body.append(ov); const vid = ov.querySelector('video'); vid.srcObject = stream;
  const clk = ov.querySelector('.fw-clock'); const tick = () => { const d = new Date(); clk.children[1].textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; clk.children[2].textContent = `วันที่ ${thShort(d)}`; };
  tick(); const timer = setInterval(tick, 200);
  const close = () => { clearInterval(timer); stream.getTracks().forEach(x => x.stop()); ov.remove(); };
  ov.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (!b) return;
    if (b.dataset.x === 'close') return close();
    const at = new Date(); const W = vid.videoWidth || 1280, H = vid.videoHeight || 720; const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(vid, 0, 0, W, H);
    const k = W / 1280, F2 = '"Sarabun","Leelawadee UI","Tahoma",sans-serif', bw = 330 * k, bh = 112 * k; x.fillStyle = 'rgba(11,29,58,.88)'; x.fillRect(16 * k, 16 * k, bw, bh); x.strokeStyle = '#d4a537'; x.lineWidth = 3 * k; x.strokeRect(16 * k, 16 * k, bw, bh);
    x.fillStyle = '#f3d27a'; x.font = `600 ${20 * k}px ${F2}`; x.fillText('เวลาจริง (ตอนกดถ่าย)', 30 * k, 44 * k); x.fillStyle = '#fff'; x.font = `700 ${46 * k}px ${F2}`; x.fillText(`${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`, 30 * k, 92 * k); x.font = `500 ${18 * k}px ${F2}`; x.fillText(`วันที่ ${thShort(at)}`, 30 * k, 118 * k);
    c.toBlob(bl => { close(); setDT('real', inp(at)); setPhoto(bl, `ถ่ายเมื่อเวลาจริง ${thShort(at)} ${hms(at)} น. (นาฬิกาติดในภาพแล้ว) — กรอกเวลาที่เห็นบนจอกล้อง`); setTimeout(() => $('#fwCamTm') && $('#fwCamTm').focus(), 50); }, 'image/jpeg', 0.92);
  });
}

// ---- ภาพสแตมป์: ภาพ + แถบกรมท่า ตรากอง บรรทัดเวลาตรงคอลัมน์ กรอบดำ ----
function loadImg(blob) { return new Promise(ok => { if (!blob) return ok(null); const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = u; }); }
function wrap(x, s, w) { const out = []; let cur = ''; for (const ch of Array.from(s)) { if (x.measureText(cur + ch).width > w && cur) { out.push(cur); cur = ch; } else cur += ch; } if (cur) out.push(cur); return out; }
async function stamp(c, kind) { // kind: 'cmp' = ภาพเทียบเวลา (เวลาจริงก่อน) · 'found' = ภาพที่พบ (เวลากล้องก่อน + 🔍 พบ + กรอบแดง)
  const fnd = kind === 'found', img = await loadImg(fnd ? F.fphoto : F.photo); const e = evTimes(c);
  const W = img ? Math.max(1000, Math.min(1600, img.naturalWidth)) : 1200, H = img ? Math.round(img.naturalHeight * W / img.naturalWidth) : 0, k = W / 1200, FN = '"Sarabun","Leelawadee UI","Tahoma",sans-serif';
  const meas = document.createElement('canvas').getContext('2d');
  const em = 150 * k, x0 = 24 * k + em + 24 * k, tw = W - x0 - 28 * k;
  const camLine = `กล้องวงจรปิด ${t(F.site) || ''}${t(F.srv) ? ' · ' + t(F.srv) : ''}${t(F.cam) ? ' · ' + t(F.cam) : ''}`.trim();
  const head = (fnd ? [t(F.inc) && [t(F.inc), '#f3d27a', `700 ${30 * k}px ${FN}`], [camLine, '#f3d27a', `600 ${28 * k}px ${FN}`]] : [[camLine, '#f3d27a', `700 ${30 * k}px ${FN}`]]).filter(Boolean);
  const rows = fnd ? [['เวลากล้อง', e.cam], ['เวลาจริง', e.real]] : [['เวลาจริง', c.real], ['เวลากล้อง', c.cam]];
  const rowF = `600 ${31 * k}px ${FN}`, resF = `700 ${33 * k}px ${FN}`, foundF = `600 ${28 * k}px ${FN}`, footF = `400 ${22 * k}px ${FN}`;
  meas.font = foundF; const foundL = fnd && t(F.found) ? wrap(meas, `🔍 พบ ${t(F.found)}`, tw) : [];
  const lh = 44 * k, n = head.length + rows.length + 1 + foundL.length + 1; const bar = Math.max(em + 48 * k, 30 * k + n * lh);
  const B = 8 * k, cv = document.createElement('canvas'); cv.width = W + 2 * B; cv.height = H + bar + 2 * B; const x = cv.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = '#0b1d3a'; x.fillRect(B, B + H, W, bar); if (img) x.drawImage(img, B, B, W, H);
  if (fnd && img && F.box) { const bx = B + F.box.x * W, by = B + F.box.y * H, bw = F.box.w * W, bh = F.box.h * H; x.strokeStyle = '#ff1a1a'; x.lineWidth = Math.max(4, 6 * k);
    if (F.shape === 'oval') { x.beginPath(); x.ellipse(bx + bw / 2, by + bh / 2, bw / 2 + 6 * k, bh / 2 + 6 * k, 0, 0, Math.PI * 2); x.stroke(); } else x.strokeRect(bx, by, bw, bh);
    if (t(F.tag)) { x.font = `700 ${30 * k}px ${FN}`; const tw2 = x.measureText(t(F.tag)).width + 28 * k, th = 48 * k; const lx = Math.min(Math.max(B + 6 * k, bx + bw / 2 - tw2 / 2), B + W - tw2 - 6 * k); let ly = by - th - 14 * k; if (ly < B + 6 * k) ly = Math.min(by + bh + 14 * k, B + H - th - 6 * k);
      x.fillStyle = '#ffd43b'; x.beginPath(); if (x.roundRect) x.roundRect(lx, ly, tw2, th, 10 * k); else x.rect(lx, ly, tw2, th); x.fill(); x.fillStyle = '#111'; x.textBaseline = 'middle'; x.fillText(t(F.tag), lx + 14 * k, ly + th / 2); x.textBaseline = 'alphabetic'; } }
  x.fillStyle = '#d4a537'; x.fillRect(B, B + H, W, 5 * k);
  if (emblem) x.drawImage(emblem, B + 24 * k, B + H + (bar - em) / 2, em, em);
  let y = B + H + 22 * k + 32 * k; const X = B + x0;
  for (const [s, col, f] of head) { x.fillStyle = col; x.font = f; x.fillText(s, X, y, tw); y += lh; }
  x.font = rowF; const c1 = Math.max(...rows.map(r => x.measureText(r[0]).width)) + 22 * k, ds = rows.map(r => `วันที่ ${thShort(r[1])}`), c2 = Math.max(...ds.map(s => x.measureText(s).width)) + 22 * k;
  rows.forEach((r, i) => { x.fillStyle = '#fff'; x.fillText(r[0], X, y); x.fillText(ds[i], X + c1, y); x.fillText(`เวลา ${hms(r[1])} น.`, X + c1 + c2, y); y += lh; });
  x.fillStyle = '#ffd0c8'; x.font = resF; x.fillText(`${c.sign ? c.sign + ' ' : ''}${c.res}${c.tol ? ` (± ${c.tol} วินาที)` : ''}`, X, y, tw); y += lh;
  x.fillStyle = '#b7f0c8'; x.font = foundF; for (const l of foundL) { x.fillText(l, X, y); y += lh; }
  x.fillStyle = '#c9d4ea'; x.font = footF; x.fillText([t(F.insp) && `ผู้ตรวจ ${t(F.insp)}`, t(F.unit), F.lat && `${F.lat}, ${F.lng}`].filter(Boolean).join(' · '), X, y, tw);
  return new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.9));
}
const fname = (d, kind) => `${kind === 'found' ? 'ภาพพบ' : 'เทียบเวลา'} ${t(F.site) || 'กล้อง'} ${d.getFullYear() + 543 - 2500}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.jpg`.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').slice(0, 70);

async function onClick(e) {
  const b = e.target.closest('[data-f]'); if (!b) return; const a = b.dataset.f, app = A();
  if (a === 'gmap') { const q = F.lat ? `${F.lat},${F.lng}` : t(F.site); window.open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q || 'ตำแหน่งของฉัน'), '_blank', 'noopener,noreferrer'); return app.toast('ปักหมุดใน Google Maps → แชร์ → คัดลอกลิงก์ แล้ววางในช่องลิงก์'); }
  if (a === 'gps') { if (!navigator.geolocation) return app.toast('เครื่องนี้ไม่มี GPS'); app.toast('กำลังหาตำแหน่ง…');
    return navigator.geolocation.getCurrentPosition(p => { F.lat = p.coords.latitude.toFixed(6); F.lng = p.coords.longitude.toFixed(6); if (!t(F.map)) F.map = `https://maps.google.com/?q=${F.lat},${F.lng}`; rerender(); app.toast(`ได้พิกัดแล้ว (คลาด ~${Math.round(p.coords.accuracy)} ม.)`); }, () => app.toast('หาตำแหน่งไม่ได้ — เปิด GPS/อนุญาตตำแหน่งก่อน'), { enableHighAccuracy: true, timeout: 15000 }); }
  if (a === 'shoot') return shoot();
  if (a === 'csv') return exportCsv();
  if (a === 'nophoto') return setPhoto(null, '');
  if (a === 'nobox') { F.box = null; return rerender(); }
  if (a === 'nofphoto') { if (F.fphotoUrl) URL.revokeObjectURL(F.fphotoUrl); F.fphoto = null; F.fphotoUrl = ''; F.box = null; return rerender(); }
  if (a === 'now') { setDT('real', inp(new Date())); $('#fwRealD').value = F.realD; $('#fwRealT').value = F.realT; return show(); }
  if (a === 'clear') { if (!confirm('ล้างข้อมูลในหน้านี้? (รายการที่เก็บไว้แล้วไม่หาย)')) return; Object.assign(F, { inc: '', site: '', map: '', lat: '', lng: '', srv: '', cam: '', found: '', box: null }); for (const k of Object.keys(PARTS)) setDT(k, ''); if (F.fphotoUrl) URL.revokeObjectURL(F.fphotoUrl); F.fphoto = null; F.fphotoUrl = ''; return setPhoto(null, ''); }
  const c = calc(); if (!c) return app.toast('กรอกเวลาจริงและเวลากล้องให้ครบก่อน');
  if (a === 'copyLine') return app.copyText(lineText(c), 'รายงาน LINE');
  if (a === 'para') return app.copyText(paraText(c), 'ย่อหน้ารายงาน');
  if (a === 'img' || a === 'fimg' || a === 'line') {
    const kinds = a === 'img' ? ['cmp'] : a === 'fimg' ? ['found'] : [F.photo && 'cmp', F.fphoto && 'found'].filter(Boolean);
    const files = []; for (const kd of (kinds.length ? kinds : ['cmp'])) { const blob = await stamp(c, kd); if (blob) files.push(new File([blob], fname(kd === 'found' ? evTimes(c).real : c.real, kd), { type: 'image/jpeg' })); }
    if (!files.length) return app.toast('ทำภาพไม่สำเร็จ');
    if (a === 'line' && navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files, text: lineText(c) }); return; } catch (err) { if (err && err.name === 'AbortError') return; } }
    if (a === 'line') await app.copyText(lineText(c), 'รายงาน LINE');
    for (const file of files) { const l = document.createElement('a'); l.href = URL.createObjectURL(file); l.download = file.name; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 4000); }
    return app.toast(a === 'line' ? `คัดลอกข้อความแล้ว + บันทึกภาพ ${files.length} ภาพ (แนบใน LINE เอง)` : 'บันทึกภาพแล้ว (โฟลเดอร์ดาวน์โหลด)');
  }  if (a === 'save') { const ev = evTimes(c);
    const item = { kind: 'field', label: [t(F.inc), siteLine()].filter(Boolean).join(' · '), inc: F.inc, site: F.site, srv: F.srv, cam: F.cam, map: F.map, lat: F.lat, lng: F.lng, realAt: c.real.toISOString(), camAt: c.cam.toISOString(), offsetSec: Math.round(c.diff / 1000), tolSec: c.tol, found: F.found, foundCamAt: ev.found ? ev.cam.toISOString() : '', text: lineText(c), para: paraText(c) };
    try { app.putTimecmp(item); window.TRACE_TIME.hist && window.TRACE_TIME.hist(); app.toast('เก็บเข้ารายการแล้ว (เห็นทุกเครื่อง · ภาพไม่ได้เก็บ ให้บันทึกภาพแยก)'); }
    catch { Q.push(item); queueNote(); app.toast(`ออฟไลน์อยู่ — พักไว้ ${Q.length} รายการ จะเก็บให้เองเมื่อมีเน็ต (อย่าปิดหน้านี้)`); } }
}
// พักรายการตอนออฟไลน์ (เก็บในหน่วยความจำเท่านั้น ไม่เขียนลงเครื่องแบบไม่เข้ารหัส) → มีเน็ตแล้วเก็บเข้ารายการเอง
const Q = [];
function queueNote() { const el = $('#fwQueue'); if (el) { el.hidden = !Q.length; el.textContent = `⏳ รอเก็บเข้ารายการ ${Q.length} รายการ (ออฟไลน์) — จะเก็บให้เองเมื่อมีเน็ต อย่าปิดหน้านี้`; } }
function flushQueue() {
  if (!Q.length || !A()) return; let n = 0;
  while (Q.length) { try { A().putTimecmp(Q[0]); Q.shift(); n++; } catch { break; } }
  if (n) { queueNote(); window.TRACE_TIME && window.TRACE_TIME.hist && $('#hList') && window.TRACE_TIME.hist(); A().toast(`เก็บรายการที่พักไว้แล้ว ${n} รายการ`); }
}
setInterval(flushQueue, 10000); addEventListener('online', () => setTimeout(flushQueue, 4000));
addEventListener('beforeunload', e => { if (Q.length) { e.preventDefault(); e.returnValue = ''; } });
// เปิดรายการที่เก็บไว้กลับมาแก้/ส่งใหม่ (ภาพไม่ได้เก็บ ต้องเลือกใหม่)
function load(x) {
  const d = s => { const v = s ? new Date(s) : null; return v && !isNaN(v) ? inp(v) : ''; };
  Object.assign(F, { inc: x.inc || '', site: x.site || '', srv: x.srv || '', cam: x.camName || '', map: x.map || '', lat: x.lat || '', lng: x.lng || '', tol: String(x.tolSec ?? F.tol), found: x.found || '', box: null, tag: '' });
  setDT('real', d(x.real)); setDT('camT', d(x.cam)); setDT('foundCam', d(x.foundCamAt)); setDT('want', '');
  if (F.fphotoUrl) URL.revokeObjectURL(F.fphotoUrl); F.fphoto = null; F.fphotoUrl = '';
  setPhoto(null, 'เปิดจากรายการที่เก็บไว้ — ภาพไม่ได้เก็บไว้ ถ้าต้องใช้ให้เลือกภาพใหม่');
  const c = $('#fwCard'); if (c) { c.open = true; c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}
// ส่งออกทุกจุดที่เก็บไว้เป็นไฟล์ Excel (CSV ภาษาไทย เปิดใน Excel ได้)
function exportCsv() {
  const items = A().timecmp().filter(x => x.kind === 'field').reverse(); if (!items.length) return A().toast('ยังไม่มีรายการเทียบเวลาหน้างานที่เก็บไว้');
  const D = s => { const v = s ? new Date(s) : null; return v && !isNaN(v) ? `${thShort(v)} ${hms(v)}` : ''; };
  const head = ['ลำดับ', 'เหตุ', 'จุด', 'เซิฟ', 'กล้อง', 'พิกัด', 'ลิงก์แผนที่', 'เวลาจริง (ตอนเทียบ)', 'เวลากล้อง (ตอนเทียบ)', 'ผลต่าง (วินาที, − = กล้องช้า)', 'ผล', 'เวลากล้อง (ที่พบ)', 'เวลาจริง (ที่พบ)', 'พบ', 'เครื่องที่บันทึก'];
  const rows = items.map((x, i) => { const off = +x.offsetSec || 0, fc = x.foundCamAt ? new Date(x.foundCamAt) : null;
    return [i + 1, x.inc, x.site, x.srv, x.camName, x.lat ? `${x.lat}, ${x.lng}` : '', x.map, D(x.real), D(x.cam), off, off === 0 ? 'กล้องตรงกับเวลาจริง' : `กล้อง${off < 0 ? 'ช้ากว่า' : 'เร็วกว่า'}เวลาจริง ${dur(off * 1000)}`, fc ? D(x.foundCamAt) : '', fc ? D(new Date(fc.getTime() - off * 1000).toISOString()) : '', x.found, x.from === 'mobile' ? 'มือถือ' : 'คอม']; });
  const q = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) && typeof v !== 'number' ? "'" : '') + s.replace(/"/g, '""')}"` : s; };
  const csv = '﻿' + [head, ...rows].map(r => r.map(q).join(',')).join('\r\n');
  const n = new Date(), l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  l.download = `ตารางเทียบเวลากล้อง ${n.getFullYear() + 543}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}.csv`; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 4000);
  A().toast(`ส่งออก ${items.length} จุดแล้ว (โฟลเดอร์ดาวน์โหลด)`);
}
window.TRACE_FIELD = { mount, load, exportCsv, parseTh, calc: () => calc(), _F: F, _t: { lineText, paraText, evTimes, coordsFrom, exifDate, dur, maskD, maskT, setDT } }; // _t = ให้ tests/unit-field.cjs ตรวจสูตร
})();
