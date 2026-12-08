/* NEXUS TRACE by TOTO · เครื่องมือสืบสวน — หน้าจอหลัก (คอม/มือถือ ใช้หน้าเดียวกัน)
   ข้อมูลชุดเดียวใน OneDrive (เข้ารหัส) ทุกเครื่องเท่ากัน แก้ที่ไหนก็รวมเข้าไฟล์เดียว */
(() => {
'use strict';
const { Vault, newId } = window.TRACE_VAULT; const ST = window.TRACE_STORE;
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = (v, max = 500) => String(v == null ? '' : v).replace(/\u0000/g, '').trim().slice(0, max);
const nk = s => String(s || '').toLowerCase().replace(/\s+/g, '').replace(/สถานีตำรวจ/g, '').replace(/ตำรวจ/g, '').replace(/[.ฯ]/g, '');
const isMobile = () => matchMedia('(max-width:720px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
const S = { tab: 'home', camQ: '', camG: '', logQ: '', mapMode: 'browse', mapQ: '', mapGroup: '', shown: new Set(), remote: null, etag: null, dirty: false, saving: null, readOnly: false, lastSync: '', syncMsg: '', lastAct: Date.now(), pendingRender: false };
const V = new Vault();

// ---------- พื้นฐาน ----------
let toastTimer;
function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600); }
async function copyText(text, label) {
  try { await navigator.clipboard.writeText(text); }
  catch { const a = document.createElement('textarea'); a.value = text; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.append(a); a.select(); try { document.execCommand('copy'); } catch {} a.remove(); }
  toast(`คัดลอก${label || ''}แล้ว`);
}
function clearClipboardLater(value) { setTimeout(async () => { try { const cur = await navigator.clipboard.readText(); if (cur === value) await navigator.clipboard.writeText(''); } catch { try { await navigator.clipboard.writeText(''); } catch {} } }, 30000); }
function openUrl(u) { if (/^https?:\/\//i.test(u || '')) window.open(u, '_blank', 'noopener,noreferrer'); else toast('ลิงก์ไม่ถูกต้อง'); }
function dlg(html, onSubmit) {
  const d = $('#dlg'); $('#dlgBody').innerHTML = html;
  const f = $('#dlgForm'); f.onsubmit = async e => { if (e.submitter && e.submitter.value === 'cancel') { d.close(); return; } e.preventDefault(); try { if ((await onSubmit(new FormData(f), e.submitter)) !== false) d.close(); } catch (err) { toast(err.message === 'readonly' ? 'ไม่มีอินเทอร์เน็ต ไม่สามารถแก้ไขได้' : 'ดำเนินการไม่สำเร็จ'); } };
  d.showModal(); const first = d.querySelector('input:not([type=hidden]):not([type=checkbox]),select,textarea'); if (first) first.focus();
}
document.addEventListener('change', e => { if (e.target.matches('#dlg [data-showpw]')) { const pw = e.target.closest('form').querySelector('[name=password]'); if (pw) pw.type = e.target.checked ? 'text' : 'password'; } });
const fmtDate = iso => { try { return new Date(iso).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso; } };
const stamp = (d = new Date()) => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear() + 543}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
function syncBadge(text, cls) { S.syncMsg = text; const el = $('#sync'); if (el) { el.textContent = text; el.className = 'sync ' + (cls || ''); } }

// ---------- ซิงก์ ----------
function changed() { if (S.readOnly) throw Error('readonly'); S.dirty = true; syncBadge('กำลังบันทึก…', 'busy'); clearTimeout(S.saveTimer); S.saveTimer = setTimeout(() => flush(), 300); }
async function flush() {
  if (S.saving) { await S.saving; if (!S.dirty) return; }
  if (!V.unlocked || !S.dirty) return;
  S.saving = (async () => {
    for (let i = 0; i < 6; i++) {
      try {
        S.dirty = false; const text = await V.serialize();
        S.etag = await ST.save(text, S.etag); ST.cache.set(text, S.etag); S.lastSync = new Date().toISOString(); syncBadge('✓ บันทึกออนไลน์แล้ว', 'ok'); return;
      } catch (e) {
        if (e.conflict) { const r = await ST.load(); if (r) { await V.absorb(r.text); S.etag = r.etag; S.merged = true; } S.dirty = true; continue; } // อีกเครื่องเพิ่งบันทึก → รวมแล้วบันทึกใหม่
        S.dirty = true; syncBadge(e.message === 'login' ? '⚠ ต้องเข้าสู่ระบบ Microsoft ใหม่' : '⚠ ยังไม่ได้บันทึก (ไม่มีอินเทอร์เน็ต) ระบบจะลองใหม่', 'bad'); return;
      }
    }
    syncBadge('⚠ บันทึกไม่สำเร็จ ลองใหม่', 'bad');
  })();
  try { await S.saving; } finally { S.saving = null; if (S.merged) { S.merged = false; S.pendingRender = true; } }
}
async function pull(force) { // ดึงของเครื่องอื่นมารวม
  if (!V.unlocked || S.saving) return;
  try {
    const tag = await ST.head();
    if (S.readOnly && tag && tag === S.etag) { S.readOnly = false; syncBadge('✓ ข้อมูลล่าสุด', 'ok'); toast('เชื่อมต่ออินเทอร์เน็ตแล้ว แก้ไขได้'); } // เปิดตอนออฟไลน์ สำเนาตรงกับบนเน็ต → แก้ไขได้เลย
    if (!force && tag === S.etag) { if (S.dirty) flush(); return; }
    const r = await ST.load(); if (!r) return;
    await V.absorb(r.text); S.etag = r.etag; ST.cache.set(r.text, r.etag); S.lastSync = new Date().toISOString();
    if (S.readOnly) { S.readOnly = false; toast('กลับมาออนไลน์แล้ว'); }
    syncBadge('✓ ข้อมูลล่าสุด', 'ok');
    S.pendingRender = true;
    if (S.dirty) await flush();
    softRender();
  } catch (e) { syncBadge(e.message === 'login' ? '⚠ ต้องเข้าสู่ระบบ Microsoft ใหม่' : '⚠ ไม่มีอินเทอร์เน็ต', 'bad'); }
}
function softRender() { // ไม่วาดใหม่ตอนกำลังพิมพ์/เปิดหน้าต่างแก้ไข
  const busy = $('#dlg').open || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !document.activeElement.matches('#q,#mq'));
  if (busy) { S.pendingRender = true; return; } S.pendingRender = false;
  if (S.tab === 'time' && $('#hList') && window.TRACE_TIME && window.TRACE_TIME.hist) return window.TRACE_TIME.hist(); // หน้าเทียบเวลา: อัปเดตแค่รายการ ไม่ล้างช่องที่กรอกค้างไว้
  render();
}
setInterval(() => { if (document.visibilityState === 'visible') pull(false); }, ST.TEST ? 3000 : 20000);
setInterval(() => { if (S.pendingRender && V.unlocked) softRender(); }, 1000); // ข้อมูลจากเครื่องอื่นเข้ามาตอนกำลังพิมพ์ → วาดใหม่เมื่อว่าง
addEventListener('focus', () => pull(false));
addEventListener('online', () => pull(true));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pull(false); }); // มือถือสลับแอปกลับมา
$('#dlg').addEventListener('close', () => { if (S.pendingRender) softRender(); });

// ---------- ล็อก ----------
const idleMs = () => (+(V.data?.settings?.idleMin) || 10) * 60000;
['pointerdown', 'keydown', 'touchstart', 'wheel', 'input'].forEach(ev => addEventListener(ev, () => { S.lastAct = Date.now(); }, { passive: true }));
setInterval(() => { if (V.unlocked && Date.now() - S.lastAct > idleMs()) lockNow('ล็อกอัตโนมัติเพราะไม่ได้ใช้งาน'); }, 5000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && V.unlocked && Date.now() - S.lastAct > idleMs()) lockNow('ล็อกอัตโนมัติเพราะไม่ได้ใช้งาน'); });
async function lockNow(msg) { try { await flush(); } catch {} V.lock(); S.shown.clear(); if (window.TRACE_POINTS) window.TRACE_POINTS.clearMem(); $('#dlg').open && $('#dlg').close(); $('#view').innerHTML = ''; boot(msg); }
$('#lockBtn').onclick = () => lockNow();

function lockScreen(html) { const l = $('#lock'); l.hidden = false; $('#lockBody').innerHTML = html; }
async function boot(msg) {
  if (!ST.configured) return lockScreen('<div class="warn" style="margin-top:14px">ยังไม่ได้ตั้งค่า Microsoft (config.js)</div>');
  let red = { done: false }; try { red = await ST.handleRedirect(); } catch (e) { red = { error: e.message }; }
  if (!ST.signedIn()) {
    lockScreen(`<p>เข้าสู่ระบบด้วยบัญชี Microsoft เพื่อเชื่อมต่อข้อมูลใน OneDrive</p><div class="msg">${esc(red.error ? 'เข้าสู่ระบบไม่สำเร็จ: ' + red.error : '')}</div><button class="gold" id="msLogin" style="width:100%">เข้าสู่ระบบ Microsoft</button>`);
    $('#msLogin').onclick = () => ST.login(); return;
  }
  lockScreen('<p class="muted">กำลังโหลดข้อมูล…</p>');
  let r = null; S.readOnly = false;
  try { r = await ST.load(); }
  catch (e) {
    if (e.message === 'login') { ST.signOut(); return boot('การเข้าสู่ระบบหมดอายุ กรุณาเข้าสู่ระบบใหม่'); }
    const c = ST.cache.get(); if (!c) {
      const why = String(e && e.message || e || '').slice(0, 160), net = /fetch|load failed|network/i.test(why);
      lockScreen(`<div class="warn" style="margin-top:14px">${net ? 'เชื่อมต่อ OneDrive ไม่ได้ (อินเทอร์เน็ต/สัญญาณ)' : 'โหลดข้อมูลจาก OneDrive ไม่สำเร็จ'} และเครื่องนี้ยังไม่มีสำเนา<br><small>สาเหตุ: ${esc(why || 'ไม่ทราบ')}</small></div>
        <div class="row" style="justify-content:center;margin-top:10px"><button id="retry">ลองใหม่</button><button id="relogin">เข้าสู่ระบบ Microsoft ใหม่</button></div>`);
      $('#retry').onclick = () => boot(); $('#relogin').onclick = () => { ST.signOut(); boot(); }; return; }
    r = { text: c.text, etag: c.etag }; S.readOnly = true;
  }
  S.remote = r; S.restoreUp = false;
  if (!r) { // ไม่มีไฟล์บน OneDrive — ถ้าเครื่องนี้มีสำเนาเข้ารหัส ห้ามพาไปตั้งรหัสใหม่ (จะได้ข้อมูลว่าง) ให้กู้จากสำเนาขึ้นไปแทน
    const c = ST.cache.get();
    if (c && c.text) { S.remote = { text: c.text, etag: null }; S.restoreUp = true; return unlockScreen(msg); }
    return setupScreen();
  }
  unlockScreen(msg);
}
function setupScreen() {
  lockScreen(`<form id="setupForm"><b>ตั้งรหัสผ่านเข้าโปรแกรม (ครั้งแรก)</b>
    <label>รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)<input type="password" name="p1" autocomplete="new-password" minlength="8" required></label>
    <label>ยืนยันรหัสผ่านอีกครั้ง<input type="password" name="p2" autocomplete="new-password" minlength="8" required></label>
    <div class="msg" id="lockMsg"></div><button class="gold" type="submit">ตั้งรหัสผ่าน</button>
    <small class="muted">ใช้รหัสผ่านนี้ทุกเครื่อง (คอมพิวเตอร์/โทรศัพท์มือถือ) · ตรวจสอบแป้นพิมพ์ภาษาไทย/อังกฤษก่อนพิมพ์</small></form>`);
  $('#setupForm').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target); const m = $('#lockMsg');
    if (f.get('p1') !== f.get('p2')) { m.textContent = 'รหัสผ่านทั้ง 2 ช่องไม่ตรงกัน'; return; }
    m.textContent = 'กำลังสร้าง…';
    const rk = await V.create(f.get('p1'));
    try { const text = await V.serialize(); S.etag = await ST.save(text, null); ST.cache.set(text, S.etag); }
    catch (err) { V.lock(); m.textContent = err.conflict ? 'มีเครื่องอื่นตั้งรหัสผ่านไว้แล้ว — โหลดหน้าใหม่แล้วใช้รหัสผ่านนั้น' : 'บันทึกขึ้น OneDrive ไม่สำเร็จ'; return; }
    $('#lockBody').innerHTML = `<div style="text-align:left;display:grid;gap:10px;margin-top:14px"><b>รหัสกู้คืน (ใช้เมื่อลืมรหัสผ่าน)</b><div class="rk">${esc(rk)}</div>
      <div class="warn">จดรหัสนี้ลงกระดาษและเก็บไว้ในที่ปลอดภัย <b>แสดงเพียงครั้งเดียว</b> หากลืมทั้งรหัสผ่านและรหัสกู้คืน จะไม่สามารถเปิดข้อมูลได้อีก (ห้ามถ่ายภาพเก็บในโทรศัพท์มือถือหรือ LINE)</div>
      <label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="rkOk" style="width:auto"> จดเก็บรหัสกู้คืนเรียบร้อยแล้ว</label><button class="gold" id="rkGo" disabled>เข้าใช้งาน</button></div>`;
    $('#rkOk').onchange = ev => { $('#rkGo').disabled = !ev.target.checked; };
    $('#rkGo').onclick = () => startApp();
  };
}
function unlockScreen(msg) {
  lockScreen(`<form id="unlockForm"><div id="devUnlock"></div><label><span id="pwLabel">รหัสผ่าน</span><input type="password" name="pw" autocomplete="current-password" required></label>
    <div class="msg" id="lockMsg">${esc(msg || '')}</div><button class="gold" type="submit">เปิดโปรแกรม</button>
    ${S.readOnly ? '<div class="warn">ไม่มีอินเทอร์เน็ต — เปิดดูสำเนาล่าสุดในเครื่องได้ (แก้ไขไม่ได้)</div>' : ''}
    ${S.restoreUp ? `<div class="warn">ไม่พบไฟล์ข้อมูลบน OneDrive (อาจถูกย้ายหรือลบ) แต่เครื่องนี้มีสำเนาเข้ารหัสล่าสุด${ST.cache.get()?.at ? ` (${esc(new Date(ST.cache.get().at).toLocaleString('th-TH'))})` : ''} — ใส่รหัสผ่านเพื่อเปิด แล้วระบบจะส่งสำเนานี้กลับขึ้น OneDrive ให้</div><button type="button" class="linkbtn" id="freshSetup">ไม่ใช้สำเนา — ตั้งรหัสผ่านใหม่ เริ่มต้นข้อมูลว่าง</button>` : ''}
    <div class="row" style="justify-content:space-between"><button type="button" class="linkbtn" id="useRk">ลืมรหัสผ่าน? ใช้รหัสกู้คืน</button><button type="button" class="linkbtn" id="msOut">ออกจาก Microsoft</button></div></form>`);
  const form = $('#unlockForm'); let useRk = false; let fails = +(sessionStorage.getItem('tr-fails') || 0);
  $('#useRk').onclick = () => { useRk = !useRk; $('#pwLabel').textContent = useRk ? 'รหัสกู้คืน (ตัวอักษร 24 ตัว)' : 'รหัสผ่าน'; const i = form.pw; i.type = useRk ? 'text' : 'password'; i.value = ''; i.focus(); $('#lockMsg').textContent = ''; $('#useRk').textContent = useRk ? 'กลับไปใช้รหัสผ่าน' : 'ลืมรหัสผ่าน? ใช้รหัสกู้คืน'; };
  if ($('#freshSetup')) $('#freshSetup').onclick = () => { if (confirm('เริ่มข้อมูลว่างใหม่ทั้งหมด? สำเนาในเครื่องนี้จะไม่ถูกใช้ (ยังไม่ถูกลบจนกว่าจะบันทึกครั้งแรก)')) { S.restoreUp = false; S.remote = null; setupScreen(); } };
  $('#msOut').onclick = async () => { if (confirm('ออกจากบัญชี Microsoft ในเครื่องนี้ และลบสำเนาในเครื่อง? (ยกเลิกการจดจำเครื่องนี้ด้วย)')) { ST.signOut(); if (DEV()) await DEV().forget(); if (window.TRACE_POINTS) await window.TRACE_POINTS.forgetLocal(); boot(); } };
  form.onsubmit = async e => {
    e.preventDefault(); const m = $('#lockMsg');
    const wait = +(sessionStorage.getItem('tr-wait') || 0) - Date.now(); if (wait > 0) { m.textContent = `ใส่รหัสผิดหลายครั้ง โปรดรอ ${Math.ceil(wait / 1000)} วินาที`; return; }
    const v = form.pw.value; if (!v) { m.textContent = 'ใส่รหัสผ่าน หรือกดปุ่มด้านบน'; form.pw.focus(); return; }
    m.textContent = 'กำลังตรวจสอบ…';
    try { await V.unlock(S.remote.text, useRk ? { recoveryKey: v } : { password: v }); }
    catch (err) {
      fails++; sessionStorage.setItem('tr-fails', fails); if (fails >= 5) sessionStorage.setItem('tr-wait', Date.now() + Math.min(300000, 30000 * 2 ** (fails - 5)));
      m.textContent = err.message === 'wrong' ? 'รหัสผ่านไม่ถูกต้อง (ตรวจสอบแป้นพิมพ์ภาษาไทย/อังกฤษ)' : 'ไม่สามารถเปิดไฟล์ข้อมูลได้'; form.pw.select(); return;
    }
    sessionStorage.removeItem('tr-fails'); sessionStorage.removeItem('tr-wait');
    afterUnlock(); if (V.viaRecovery) forcePassword(); else offerDevice();
  };
  devButton(form);
}
function afterUnlock() {
  S.etag = S.remote.etag; S.remote = null; startApp();
  if (S.restoreUp) { S.restoreUp = false; S.dirty = true; flush().then(() => { if (!S.dirty) toast('ส่งสำเนาในเครื่องกลับขึ้น OneDrive แล้ว'); }); }
}
// ---------- จำเครื่องนี้ / Face ID ----------
const DEV = () => window.TRACE_DEVICE;
async function devButton(form) {
  let st = null; try { st = DEV() && await DEV().status(); } catch {}
  const box = $('#devUnlock'); if (!box) return;
  if (!st || st.expired || !S.remote || (st.vid && st.vid !== Vault.vid(S.remote.text))) {
    if (st && st.expired) $('#lockMsg').textContent = 'การจดจำเครื่องนี้หมดอายุแล้ว โปรดใส่รหัสผ่าน';
    setTimeout(() => form.pw.focus(), 50); return;
  }
  const bio = st.mode === 'bio'; const rec = await DEV().load();
  box.innerHTML = `<button type="button" class="gold devgo" id="devGo">${bio ? '🙂 เปิดด้วย Face ID / ลายนิ้วมือ' : '🔓 เข้าใช้งานทันที (เครื่องที่จดจำไว้)'}</button><div class="or">หรือใส่รหัสผ่าน</div>`;
  form.pw.required = false;
  $('#devGo').onclick = async () => {
    const m = $('#lockMsg'); m.textContent = bio ? 'กำลังสแกนใบหน้า/ลายนิ้วมือ…' : 'กำลังเปิด…';
    let raw;
    try { raw = await DEV().unlock(rec); }
    catch (e) { m.textContent = e.name === 'NotAllowedError' ? 'ยกเลิกหรือสแกนไม่ผ่าน — ลองอีกครั้ง หรือใส่รหัสผ่าน' : e.message === 'expired' ? 'การจดจำเครื่องนี้หมดอายุแล้ว โปรดใส่รหัสผ่าน' : 'เปิดด้วยวิธีนี้ไม่ได้ — โปรดใส่รหัสผ่าน'; if (e.message === 'expired' || e.message === 'none') box.innerHTML = ''; return; }
    try { await V.unlockWithDek(S.remote.text, raw); }
    catch { await DEV().forget(); box.innerHTML = ''; m.textContent = 'ข้อมูลที่จดจำไว้ใช้กับไฟล์ข้อมูลนี้ไม่ได้แล้ว — โปรดใส่รหัสผ่าน แล้วตั้งค่าจดจำเครื่องใหม่'; form.pw.required = true; return; }
    sessionStorage.removeItem('tr-fails'); sessionStorage.removeItem('tr-wait'); afterUnlock();
  };
  if (!bio) setTimeout(() => $('#devGo') && $('#devGo').focus(), 50);
}
async function setupDevice(mode, days) {
  if (!V.unlocked) return;
  try {
    const r = await DEV().enable(new Uint8Array(V.dekRaw), mode, days, V.id);
    toast(mode === 'bio' ? (r.prf ? 'ตั้งค่า Face ID/ลายนิ้วมือแล้ว — ครั้งถัดไปสแกนเพื่อเข้าใช้งานได้ทันที' : 'ตั้งค่าแล้ว — ครั้งถัดไปสแกนเพื่อเข้าใช้งานได้ทันที') : 'จดจำเครื่องนี้แล้ว — ครั้งถัดไปกดเข้าใช้งานได้ทันที');
    return true;
  } catch (e) { toast(e.name === 'NotAllowedError' ? 'ยกเลิกการสแกน' : e.name === 'InvalidStateError' ? 'เครื่องนี้มีกุญแจเดิมอยู่ โปรดลองใหม่อีกครั้ง' : 'ตั้งค่าไม่สำเร็จ: ' + (e.message || e.name)); return false; }
}
function deviceForm(bio) {
  return `<label>ระยะเวลาจดจำ<select name="days">${[[7, '7 วัน'], [30, '30 วัน'], [90, '90 วัน'], [365, '1 ปี']].map(([d, l]) => `<option value="${d}"${d === 30 ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
   <div class="dlg-acts" style="flex-wrap:wrap">${bio ? '<button class="gold" value="bio">🙂 ใช้ Face ID / ลายนิ้วมือ</button>' : ''}<button ${bio ? '' : 'class="gold" '}value="quick">🔓 กดเข้าใช้งานได้ทันที (ไม่ต้องสแกน)</button><button value="skip" formnovalidate>ไม่ใช้</button></div>
   <small class="muted">ใช้เฉพาะเครื่องส่วนตัวเท่านั้น · การล็อกอัตโนมัติยังทำงานตามปกติ · ยกเลิกได้ที่ ⚙️ ตั้งค่า → เครื่องนี้</small>`;
}
async function devCard() {
  const el = $('#devCard'); if (!el || !DEV()) return;
  let st = null, bio = false; try { st = await DEV().status(); bio = await DEV().bioAvailable(); } catch {}
  if (!$('#devCard')) return;
  const on = st && !st.expired;
  el.innerHTML = on ? `<p>✅ จดจำเครื่องนี้แล้ว — ${st.mode === 'bio' ? `เปิดด้วย Face ID / ลายนิ้วมือ${st.prf ? '' : ' (แบบสแกนก่อนเปิด)'}` : 'กดเข้าใช้งานได้ทันที ไม่ต้องสแกน'}<br><small class="muted">ใช้ได้ถึง ${esc(fmtDate(st.until))}</small></p>
     <div class="row"><button type="button" data-dev="change">เปลี่ยนวิธี / ต่ออายุ</button><button type="button" class="danger" data-dev="forget">ยกเลิกการจดจำเครื่องนี้</button></div>`
    : `<p class="muted">${bio ? 'เครื่องนี้รองรับการสแกนใบหน้า/ลายนิ้วมือ — ' : ''}ตั้งค่าไว้แล้วครั้งถัดไปไม่ต้องพิมพ์รหัสผ่าน${st && st.expired ? ' (ของเดิมหมดอายุแล้ว)' : ''}</p><button type="button" class="gold" data-dev="change">ตั้งค่าจดจำเครื่องนี้</button>`;
  el.onclick = async e => {
    const b = e.target.closest('[data-dev]'); if (!b) return;
    if (b.dataset.dev === 'forget') { if (!confirm('ยกเลิกการจดจำเครื่องนี้? ครั้งถัดไปต้องพิมพ์รหัสผ่าน')) return; await DEV().forget(); toast('ยกเลิกการจดจำเครื่องนี้แล้ว'); return devCard(); }
    dlg(`<h3>จดจำเครื่องนี้</h3><p class="muted">เลือกวิธีเข้าใช้งานครั้งถัดไป (มีผลเฉพาะเครื่องนี้ ไม่มีผลกับเครื่องอื่น)</p>${deviceForm(bio)}`, async (f, sub) => {
      if (!sub || sub.value === 'skip') return; if (await setupDevice(sub.value, +f.get('days') || 30)) localStorage.removeItem('tr-dev-ask'); devCard();
    });
  };
}
async function offerDevice() {
  if (!DEV() || localStorage.getItem('tr-dev-ask') === 'no') return;
  let st = null; try { st = await DEV().status(); } catch {} if (st && !st.expired) return;
  const bio = await DEV().bioAvailable();
  dlg(`<h3>ต้องการจดจำเครื่องนี้หรือไม่?</h3><p class="muted">ครั้งถัดไปไม่ต้องพิมพ์รหัสผ่าน${bio ? ' — สแกนใบหน้า/ลายนิ้วมือเพื่อเข้าใช้งาน' : ' — กดปุ่มเดียวเพื่อเข้าใช้งาน'}</p>${deviceForm(bio)}
   <label style="display:flex;gap:6px;align-items:center;font-size:13px;margin-top:6px"><input type="checkbox" name="never" style="width:auto"> ไม่ต้องถามอีกในเครื่องนี้</label>`, async (f, sub) => {
    if (f.get('never')) localStorage.setItem('tr-dev-ask', 'no');
    if (!sub || sub.value === 'skip') return;
    await setupDevice(sub.value, +f.get('days') || 30);
  });
}
function forcePassword() {
  dlg(`<h3>ตั้งรหัสผ่านใหม่</h3><p class="muted">เข้าใช้งานด้วยรหัสกู้คืนแล้ว โปรดตั้งรหัสผ่านใหม่ (รหัสกู้คืนเดิมยังใช้ได้)</p>
    <label>รหัสผ่านใหม่<input type="password" name="n1" minlength="8" required autocomplete="new-password"></label><label>ยืนยันรหัสผ่าน<input type="password" name="n2" minlength="8" required autocomplete="new-password"></label>
    <div class="dlg-acts"><button class="gold" value="ok">บันทึก</button></div>`, async f => {
    if (f.get('n1') !== f.get('n2')) { toast('รหัสผ่านทั้ง 2 ช่องไม่ตรงกัน'); return false; }
    await V.setPassword(f.get('n1')); changed(); toast('ตั้งรหัสผ่านใหม่แล้ว');
  });
}
function startApp() {
  $('#lock').hidden = true; S.lastAct = Date.now();
  $('#devBadge').textContent = isMobile() ? '📱 โทรศัพท์' : '💻 คอมพิวเตอร์';
  syncBadge(S.readOnly ? '⚠ ไม่มีอินเทอร์เน็ต (ดูได้อย่างเดียว)' : '✓ ข้อมูลล่าสุด', S.readOnly ? 'bad' : 'ok');
  render();
}

// ---------- ข้อมูลให้เครื่องมืออื่น (time.js) ----------
window.TRACE_APP = {
  esc, toast, copyText,
  timecmp: () => V.list('timecmp').sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
  addTimecmp(it) { if (S.readOnly) throw Error('readonly'); V.put('timecmp', { id: newId('T'), label: str(it.label, 300), real: str(it.real, 40), cam: str(it.cam, 40), text: str(it.text, 3000), from: isMobile() ? 'mobile' : 'desktop' }); changed(); },
  delTimecmp(id) { if (S.readOnly) throw Error('readonly'); V.remove('timecmp', id); changed(); },
  putTimecmp(it) { // เทียบเวลาหน้างาน (field.js) — เก็บครบทุกช่อง รายการเดิมยังอ่านได้ (label/real/cam/text)
    if (S.readOnly) throw Error('readonly'); // เช็กก่อนใส่ ไม่งั้นรายการค้างในหน่วยความจำแล้วซ้ำตอนส่งใหม่
    const s = (k, n) => str(it[k], n), num = k => (Number.isFinite(+it[k]) ? +it[k] : 0);
    V.put('timecmp', { id: newId('T'), kind: 'field', label: s('label', 300), real: s('realAt', 40), cam: s('camAt', 40), text: s('text', 3000), para: s('para', 3000),
      inc: s('inc', 300), site: s('site', 200), srv: s('srv', 120), camName: s('cam', 120), map: s('map', 600), lat: s('lat', 20), lng: s('lng', 20),
      offsetSec: num('offsetSec'), tolSec: num('tolSec'), found: s('found', 1500), foundCamAt: s('foundCamAt', 40), from: isMobile() ? 'mobile' : 'desktop' });
    changed();
  }
};

// ---------- แท็บ ----------
const TOOLS = [
  { tab: 'cams', ic: '🔐', name: 'กล้อง ตร. (รหัสเข้าระบบและแผนที่)', desc: 'เลือกหน่วย → สน./สภ. คัดลอกอีเมลและรหัสผ่านเข้าระบบกล้อง แล้วเปิดแผนที่กล้องของหน่วยนั้น' },
  { tab: 'time', ic: '⏱️', name: 'เทียบเวลากล้อง', desc: 'เทียบเวลาหน้างาน ถ่ายภาพหน้าจอ DVR/NVR ได้รายงาน LINE และภาพกำกับเวลา · แปลงเวลา · ลำดับเวลา (Timeline)' },
  { tab: 'speed', ic: '🚗', name: 'ระยะทาง-ความเร็ว', desc: 'คำนวณระยะทาง ความเร็ว และเวลาเดินทาง · กล้อง 2 จุด → ความเร็วเฉลี่ย' }
];
function setTab(tab) { S.tab = tab; document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab)); render(); scrollTo(0, 0); }
$('#tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b && V.unlocked) setTab(b.dataset.tab); };
function render() {
  if (!V.unlocked) return; const v = $('#view');
  try {
    if (S.tab === 'home') return renderHome(v);
    if (S.tab === 'cams') return renderCreds(v, 'camera');
    if (S.tab === 'logins') return renderCreds(v, 'login');
    if (S.tab === 'maps') return renderMaps(v);
    if (S.tab === 'time') return window.TRACE_TIME ? window.TRACE_TIME.render(v) : (v.innerHTML = '');
    if (S.tab === 'speed') return window.TRACE_SPEED ? window.TRACE_SPEED.render(v) : (v.innerHTML = '');
    if (S.tab === 'settings') return renderSettings(v);
  } catch (e) { v.innerHTML = '<div class="warn">ไม่สามารถแสดงหน้านี้ได้</div>'; console.error(e); }
}
function renderHome(v) {
  const creds = V.list('creds'); const cams = creds.filter(x => x.kind === 'camera').length, logs = creds.length - cams;
  v.innerHTML = `<h2>เครื่องมือสืบสวน</h2>
   <div class="tools">${TOOLS.map(x => `<button type="button" class="tool${x.soon ? ' soon' : ''}" ${x.tab ? `data-go="${x.tab}"` : 'disabled'}><span class="ic">${x.ic}</span><b>${esc(x.name)}</b><small class="muted">${esc(x.desc)}</small>${x.soon ? '<span class="tag">เร็ว ๆ นี้</span>' : ''}${x.tab === 'cams' ? `<span class="tag">${cams} สถานี</span>` : ''}</button>`).join('')}</div>
   ${logs ? `<p class="muted" style="margin-top:10px">มีรหัสเข้าระบบอื่น (ชุดเดิม) ${logs} รายการ (ซ่อนเมนูแล้ว ข้อมูลยังอยู่ครบ) <button type="button" class="ghost" data-go="logins">เปิดดู</button></p>` : ''}
   ${!cams ? `<div class="card" style="margin-top:14px"><b>ยังไม่มีรหัสกล้อง</b><p class="muted">ไปที่ ⚙️ ตั้งค่า → นำเข้า แล้วเลือกไฟล์ Excel รหัสกล้อง ตร. (และไฟล์ข้อมูลพื้นที่กล้อง ถ้ามี)</p><button class="gold" data-go="settings">ไปหน้านำเข้า</button></div>` : ''}
   <p class="muted" style="margin-top:16px">ข้อมูลชุดเดียวเข้ารหัสอยู่ใน OneDrive — เปิดจากคอมพิวเตอร์หรือโทรศัพท์มือถือเป็นข้อมูลชุดเดียวกัน แก้ไขที่เครื่องใด เครื่องอื่นจะเห็นภายในไม่กี่วินาที · ล็อกอัตโนมัติเมื่อไม่ได้ใช้งาน ${esc(V.data.settings.idleMin || 10)} นาที</p>`;
  v.onclick = e => { const g = e.target.closest('[data-go]'); if (g) setTab(g.dataset.go); };
}

// ---------- รหัสกล้อง / รหัสอื่น ----------
function itemCard(x) {
  const camera = x.kind === 'camera'; const shown = S.shown.has(x.id);
  return `<article class="item" data-id="${esc(x.id)}">
   <div class="item-h"><div><b>${esc(x.name)}</b><br><small class="muted">${esc(x.group || '')}${x.source && /\.txt$/i.test(x.source) ? ' · ' + esc(x.source) : ''}</small></div>
    <div class="acts"><button type="button" data-a="edit" title="แก้ไข">✏️</button><button type="button" class="danger" data-a="del" title="ลบ">🗑</button></div></div>
   <div class="kv"><span class="k">${camera ? 'อีเมล' : 'ผู้ใช้'}</span><code>${x.user ? esc(x.user) : '—'}</code><span></span><button type="button" data-a="cuser" ${x.user ? '' : 'disabled'}>คัดลอก</button></div>
   <div class="kv"><span class="k">รหัสผ่าน</span><code data-pw>${x.password ? (shown ? esc(x.password) : '••••••••') : '—'}</code><button type="button" class="ghost" data-a="show" ${x.password ? '' : 'disabled'}>${shown ? '🙈' : '👁'}</button><button type="button" data-a="cpw" ${x.password ? '' : 'disabled'}>คัดลอก</button></div>
   ${x.note ? `<div class="kv"><span class="k">หมายเหตุ</span><code data-note>••••</code><button type="button" class="ghost" data-a="note">👁</button><span></span></div>` : ''}
   <div class="acts">${x.url ? `<button type="button" data-a="url">🌐 เปิดเว็บ</button>` : ''}${x.mapUrl ? `<button type="button" data-a="map">🗺️ แผนที่กล้อง ${esc(x.mapLabel || '')}</button>` : ''}</div>
  </article>`;
}
// กล้อง ตร.: ภาค → หน่วย (บก.น./ภ.จว.) → สถานี — รหัสเข้าระบบ + แผนที่ของหน่วยอยู่ที่เดียวกัน (ไฟล์ Excel แผนที่กล้องเป็นหลัก)
const unitOf = x => x.mapLabel || x.group || 'ไม่ระบุหน่วย';
const AREA_ORDER = ['นครบาล', 'ภ.1'];
function camUnits() {
  const maps = V.list('maps'), creds = V.list('creds').filter(x => x.kind === 'camera'), units = new Map();
  const mapBy = l => maps.find(m => m.label === l);
  for (const m of maps) units.set(m.label, { name: m.label, area: m.area || '', url: m.url, items: [] });
  for (const x of creds) { const u = unitOf(x); if (!units.has(u)) { const m = mapBy(u); units.set(u, { name: u, area: m ? m.area : '', url: x.mapUrl || (m && m.url) || '', items: [] }); } const U = units.get(u); U.items.push(x); if (!U.url && x.mapUrl) U.url = x.mapUrl; }
  const byOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name, 'th');
  for (const U of units.values()) U.items.sort(byOrder);
  const num = s => { const d = String(s).match(/\d+/); if (d) return +d[0]; const i = ['นนทบุรี', 'ปทุมธานี', 'สมุทรปราการ', 'ชลบุรี'].findIndex(p => String(s).includes(p)); return i < 0 ? 99 : 50 + i; }; // ลำดับเดียวกับไฟล์ Excel
  return [...units.values()].sort((a, b) => { const ai = AREA_ORDER.indexOf(a.area), bi = AREA_ORDER.indexOf(b.area); return (ai < 0 ? 9 : ai) - (bi < 0 ? 9 : bi) || num(a.name) - num(b.name) || a.name.localeCompare(b.name, 'th'); });
}
function contactFor(x) { // ข้อมูลติดต่อจากชุดพื้นที่กล้อง (ถ้านำเข้าไว้) — จับคู่ด้วยชื่อสถานี
  const k = nk(x.name).replace(/^(สน|สภ)/, ''); if (!k) return null;
  return V.list('stations').find(s => nk(s.stationName || s.stationDisplay).replace(/^(สน|สภ)/, '') === k) || null;
}
// ---------- หากล้อง ตร. ใกล้จุด (ข้อมูลจุดติดตั้งจากไฟล์แผนที่ .kmz) ----------
const PT = () => window.TRACE_POINTS;
const stKey = s => nk(String(s || '').replace(/\s*\(บัญชีที่ \d+\)$/, '')).replace(/^(สน|สภ)/, '');
function ptCounts() { const m = new Map(); const P = PT(); if (P && P.S.state === 'ready') for (const p of P.S.all) { const k = stKey(p.station); if (k) m.set(k, (m.get(k) || 0) + 1); } return m; }
const fmtM = m => m < 1000 ? `${Math.round(m)} ม.` : `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} กม.`;
const gq = p => `${p.lat},${p.lng}`;
function ptHtml() {
  if (!PT()) return '';
  const R = S.ptR || 500;
  return `<details class="card pt-card" id="ptCard"${S.ptOpen === false ? '' : ' open'}><summary><b>📍 หากล้อง ตร. ใกล้จุดเกิดเหตุ</b></summary>
   <div class="search" style="margin-top:8px"><input type="search" id="ptQ" value="${esc(S.ptQ || '')}" placeholder="วางลิงก์ Google Maps / พิกัด หรือพิมพ์ชื่อจุด รหัสกล้อง สน." autocomplete="off" enterkeyhint="search"><button type="button" class="pri" data-pt="go">ค้นหา</button></div>
   <div class="row" style="align-items:center"><button type="button" data-pt="gps">📡 ตำแหน่งปัจจุบัน</button><span class="muted">รัศมี</span><span class="chips" style="margin:0">${[200, 500, 1000, 2000].map(r => `<button type="button" class="${R === r ? 'on' : ''}" data-pr="${r}">${r >= 1000 ? r / 1000 + ' กม.' : r + ' ม.'}</button>`).join('')}</span></div>
   <div id="ptRes" role="status" style="margin-top:8px"></div></details>`;
}
function ptBind() {
  const i = $('#ptQ'); if (!i) return;
  i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); S.ptQ = i.value; S.ptAt = null; ptRun(); } };
  i.oninput = () => { S.ptQ = i.value; S.ptAt = null; };
  $('#ptCard').ontoggle = e => { S.ptOpen = e.target.open; };
  ptRun();
}
async function ptRun() {
  const box = $('#ptRes'), P = PT(); if (!box || !P) return;
  if (P.S.state !== 'ready' && P.S.state !== 'error') { box.innerHTML = '<p class="muted">กำลังโหลดข้อมูลจุดติดตั้งกล้อง…</p>'; await P.ensure(V); const v = $('#view'); if (S.tab === 'cams' && v && $('#ptRes')) return renderCams(v); return; }
  if (P.S.state === 'error') { box.innerHTML = `<div class="warn">โหลดข้อมูลจุดกล้องไม่สำเร็จ <button type="button" data-pt="reload">ลองใหม่</button><br><small>${esc(P.S.err)}</small></div>`; return; }
  if (!P.S.all.length) { box.innerHTML = '<p class="muted">ยังไม่มีข้อมูลจุดติดตั้งกล้อง — ไปที่ ⚙️ ตั้งค่า → นำเข้า แล้วเลือกไฟล์แผนที่กล้อง (.kmz) จากโฟลเดอร์ 73_แผนที่กล้องวงจรปิด</p>'; return; }
  const q = String(S.ptQ || '').trim(), R = S.ptR || 500;
  const at = S.ptAt || P.coords(q);
  const info = `<small class="muted">ข้อมูล ${P.S.all.length.toLocaleString('th-TH')} จุด จาก ${P.S.layers.length} แผนที่${P.S.offline ? ' · ไม่มีอินเทอร์เน็ต (ใช้สำเนาในเครื่อง)' : ''}</small>`;
  if (!q && !at) { box.innerHTML = `<p class="muted">วางลิงก์หรือพิกัดจุดเกิดเหตุ หรือกด 📡 ตำแหน่งปัจจุบัน เพื่อดูกล้อง ตร. รอบจุด · พิมพ์ชื่อถนน/ซอย รหัสกล้อง หรือชื่อ สน. เพื่อค้นหา</p>${info}`; return; }
  if (!at && /goo\.gl|maps\.app/i.test(q)) { box.innerHTML = '<div class="warn">ลิงก์แบบย่ออ่านพิกัดไม่ได้ — เปิดลิงก์ใน Google Maps แล้วกดค้างที่หมุดเพื่อคัดลอกพิกัด (เช่น 13.7563, 100.5018) แล้ววางที่ช่องนี้</div>'; return; }
  const list = at ? P.nearest(P.S.all, at, R) : P.search(P.S.all, q);
  S.ptList = list; S.ptLast = at ? { at, R } : { q };
  const head = at ? `<div class="ok">พบกล้อง ตร. <b>${list.length}${list.length >= 60 ? '+' : ''} จุด</b> ในรัศมี ${fmtM(R)} จากจุด ${esc(gq(at))}${list.length ? ` · ใกล้สุด ${fmtM(list[0].m)}` : ''}</div>
     <div class="row" style="margin-top:6px"><button type="button" data-pt="incident">🗺️ จุดเกิดเหตุใน Google Maps</button>${list.length ? '<button type="button" data-pt="copyall">📋 คัดลอกรายการ (รายงาน)</button>' : ''}</div>`
    : `<div class="ok">ผลค้นหา "${esc(q)}" ${list.length}${list.length >= 80 ? '+' : ''} จุด</div>`;
  const credSt = new Set(V.list('creds').filter(x => x.kind === 'camera').map(x => stKey(x.name)));
  box.innerHTML = head + `<div class="list" style="margin-top:8px">${list.map((p, i) => `<article class="item pt-item${p.bad ? ' pt-bad' : ''}">
     <div class="item-h"><div><b>${esc(p.place || '(ไม่มีชื่อจุด)')}</b><br><small class="muted">${esc([p.station, p.unit, p.source].filter(Boolean).join(' · '))}</small></div>${p.m != null ? `<span class="tag">${fmtM(p.m)}</span>` : ''}</div>
     <small>${p.n > 1 ? `${p.n} กล้อง · ` : ''}${esc(p.type || '')}${p.st ? ` <span class="${p.bad ? 'pt-st-bad' : 'pt-st-ok'}">${p.bad ? '⚠ ' : '✓ '}${esc(p.st)}</span>` : ''}</small>
     ${p.ids.length ? `<div class="kv"><span class="k">รหัสกล้อง</span><code>${esc(p.ids.join(', '))}</code><span></span><button type="button" data-pc="${i}">คัดลอก</button></div>` : ''}
     ${p.officer || p.tel || p.where ? `<small class="muted">${esc([p.where, p.officer && 'ผู้รับผิดชอบ: ' + p.officer, p.tel && 'โทร ' + p.tel].filter(Boolean).join(' · '))}</small>` : ''}
     <div class="acts"><button type="button" data-pm="${i}">🗺️ ดูจุดนี้</button><button type="button" data-pn="${i}">🧭 นำทาง</button>${credSt.has(stKey(p.station)) ? `<button type="button" data-pk="${i}">🔐 รหัสเข้าระบบ ${esc(p.station)}</button>` : ''}</div></article>`).join('') || '<div class="empty">ไม่พบจุดกล้อง — ลองขยายรัศมี หรือพิมพ์คำค้นให้สั้นลง</div>'}</div>${info}`;
}
function ptText() {
  const L = S.ptList || [], x = S.ptLast || {}; if (!x.at) return '';
  return [`กล้อง ตร. ใกล้จุด ${gq(x.at)} รัศมี ${fmtM(x.R)} พบ ${L.length} จุด`, ...L.map((p, i) => `${i + 1}) ${p.place} (${[p.station, p.unit].filter(Boolean).join(' ')}) ระยะ ${fmtM(p.m)}${p.ids.length ? ` รหัส ${p.ids.join(', ')}` : ''}${p.st ? ` [${p.st}]` : ''}\n   https://maps.google.com/?q=${gq(p)}`)].join('\n');
}
async function ptClick(e, v) {
  const P = PT(); const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.pr) { S.ptR = +b.dataset.pr; b.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); return ptRun(); }
  const p = (S.ptList || [])[+(b.dataset.pc ?? b.dataset.pm ?? b.dataset.pn ?? b.dataset.pk)];
  if (b.dataset.pc != null && p) return copyText(p.ids.join(', '), 'รหัสกล้อง');
  if (b.dataset.pm != null && p) return openUrl(`https://www.google.com/maps/search/?api=1&query=${gq(p)}`);
  if (b.dataset.pn != null && p) return openUrl(`https://www.google.com/maps/dir/?api=1&destination=${gq(p)}`);
  if (b.dataset.pk != null && p) { S.camQ = p.station.replace(/^(สน|สภ)\./, ''); S.camG = ''; renderCams(v); const el = $('#q'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const a = b.dataset.pt;
  if (a === 'go') { S.ptQ = $('#ptQ').value; S.ptAt = null; return ptRun(); }
  if (a === 'reload') { await P.ensure(V, true); return renderCams(v); }
  if (a === 'incident' && S.ptLast && S.ptLast.at) return openUrl(`https://www.google.com/maps/search/?api=1&query=${gq(S.ptLast.at)}`);
  if (a === 'copyall') return copyText(ptText(), 'รายการกล้อง');
  if (a === 'gps') {
    if (!navigator.geolocation) return toast('อุปกรณ์นี้ไม่รองรับการระบุตำแหน่ง');
    toast('กำลังระบุตำแหน่ง…');
    navigator.geolocation.getCurrentPosition(pos => { S.ptAt = { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6) }; S.ptQ = gq(S.ptAt); const i = $('#ptQ'); if (i) i.value = S.ptQ; ptRun(); },
      () => toast('ไม่สามารถระบุตำแหน่งได้ — โปรดอนุญาตการเข้าถึงตำแหน่ง'), { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }
}
function renderCams(v) {
  const units = camUnits(), total = units.reduce((n, u) => n + u.items.length, 0), q = nk(S.camQ);
  const U = units.find(u => u.name === S.camG);
  const pc = ptCounts();
  const card = x => { const c = contactFor(x), n = pc.get(stKey(x.name)) || 0; return itemCard(x).replace('</article>', (c && c.lineId ? `<div class="kv"><span class="k">ติดต่อ</span><code>${esc(c.lineId)}</code><span></span><button type="button" data-ce="${esc(c.lineId)}">คัดลอก</button></div>` : '') + (n ? `<div class="acts"><button type="button" data-pst="${esc(x.name.replace(/\s*\(บัญชีที่ \d+\)$/, ''))}">📍 จุดติดตั้งกล้องของสถานีนี้ (${n} จุด)</button></div>` : '') + '</article>'); };
  const unitHead = u => `<div class="card cam-unit"><div class="item-h"><div><span class="kicker">${esc(u.area || 'พื้นที่')}</span><h3 style="margin:2px 0">${esc(u.name)}</h3><small class="muted">${u.items.length} สถานี</small></div>${u.url ? `<button type="button" class="pri" data-mu="${esc(u.url)}">🗺️ เปิดแผนที่กล้อง</button>` : '<small class="muted">ยังไม่มีลิงก์แผนที่</small>'}</div></div>`;
  let body;
  if (q) {
    const hits = units.map(u => ({ ...u, items: u.items.filter(x => nk(`${x.name} ${x.group} ${u.name} ${u.area} ${x.user}`).includes(q)) })).filter(u => u.items.length || nk(u.name).includes(q));
    body = `<p class="muted">พบ ${hits.reduce((n, u) => n + u.items.length, 0)} สถานี ใน ${hits.length} หน่วย</p>` + (hits.map(u => unitHead(u) + `<div class="list">${u.items.map(card).join('')}</div>`).join('') || '<div class="empty">ไม่พบข้อมูล — ลองพิมพ์เฉพาะชื่อ เช่น คูคต, หัวหมาก, น.4</div>');
  } else if (U) {
    body = `<div class="row" style="margin-bottom:10px"><button type="button" data-unit="">← ทุกหน่วย</button></div>${unitHead(U)}<div class="list">${U.items.map(card).join('') || '<div class="empty">หน่วยนี้ยังไม่มีรหัสผ่านของสถานี</div>'}</div>`;
  } else {
    const areas = [...new Set(units.map(u => u.area || 'อื่น ๆ'))];
    body = areas.map(a => `<h3 class="cam-area">${esc(a === 'นครบาล' ? 'นครบาล (บช.น.)' : a)}</h3><div class="areas">${units.filter(u => (u.area || 'อื่น ๆ') === a).map(u => `<div class="area"><button type="button" class="main" data-unit="${esc(u.name)}"><b>${esc(u.name)}</b><small class="muted">${u.items.length} สถานี · ดูรหัสผ่าน</small></button>${u.url ? `<button type="button" data-mu="${esc(u.url)}">🗺️ แผนที่</button>` : ''}</div>`).join('')}</div>`).join('')
      || '<div class="empty">ยังไม่มีข้อมูลกล้อง — ไปที่ ⚙️ ตั้งค่า → นำเข้า → เลือกไฟล์ "แผนที่กล้อง ตร. ….xlsx" (และไฟล์ .txt ถ้ามี)</div>';
  }
  v.innerHTML = `<h2>🔐 กล้อง ตร. — รหัสเข้าระบบและแผนที่</h2>
   ${ptHtml()}
   <h3 class="cam-area" style="margin-top:16px">🔐 รหัสเข้าระบบกล้องรายสถานี</h3>
   <div class="search"><input type="search" id="q" value="${esc(S.camQ)}" placeholder="ค้นหา สน./สภ./หน่วย เช่น คูคต, หัวหมาก, น.4" autocomplete="off"><button type="button" class="gold" data-a="add">＋ เพิ่ม</button></div>
   <p class="muted">${total} สถานี · ${units.length} หน่วย · เลือกหน่วยเพื่อดูรหัสผ่านของแต่ละสถานี กดคัดลอกแล้วเปิดแผนที่ได้ทันที (รหัสผ่านซ่อนไว้ กด 👁 เพื่อดู · คลิปบอร์ดจะล้างอัตโนมัติใน 30 วินาที)</p>${body}
   ${V.list('stations').length ? '<p style="margin-top:14px"><button type="button" class="ghost" data-go-maps>📇 ข้อมูลติดต่อพื้นที่กล้อง (ชุดเดิม)</button></p>' : ''}`;
  const qi = $('#q'); qi.oninput = () => { S.camQ = qi.value; const pos = qi.selectionStart; renderCams(v); const n = $('#q'); n.focus(); try { n.setSelectionRange(pos, pos); } catch {} };
  ptBind(v);
  v.onclick = async e => {
    if (e.target.closest('#ptCard')) return ptClick(e, v);
    const ps = e.target.closest('[data-pst]'); if (ps) { S.ptQ = ps.dataset.pst; S.ptAt = null; S.ptOpen = true; scrollTo(0, 0); return renderCams(v); }
    const un = e.target.closest('[data-unit]'); if (un) { S.camG = un.dataset.unit; scrollTo(0, 0); return renderCams(v); }
    if (e.target.closest('[data-go-maps]')) return setTab('maps');
    const ce = e.target.closest('[data-ce]'); if (ce) return copyText(ce.dataset.ce, '');
    return credClick(e, v, 'camera');
  };
}
function renderCreds(v, kind) {
  if (kind === 'camera') return renderCams(v);
  const camera = kind === 'camera'; const all = V.list('creds').filter(x => x.kind === kind);
  const q = nk(camera ? S.camQ : S.logQ); const groups = [...new Set(all.map(x => x.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th'));
  const list = all.filter(x => (!camera || !S.camG || x.group === S.camG) && (!q || nk(`${x.name} ${x.group} ${x.mapLabel} ${x.user} ${x.url}`).includes(q)))
    .sort((a, b) => (a.group || '').localeCompare(b.group || '', 'th') || a.name.localeCompare(b.name, 'th'));
  const maps = camera ? V.list('maps') : [];
  v.innerHTML = `<h2>${camera ? '🔐 รหัสเข้าระบบกล้อง ตร.' : '🗝️ รหัสเข้าระบบอื่น'}</h2>
   <div class="search"><input type="search" id="q" value="${esc(camera ? S.camQ : S.logQ)}" placeholder="${camera ? 'ค้นหาชื่อ สน. / สภ. / พื้นที่ เช่น คูคต, หัวหมาก, บก.น.4' : 'ค้นหาชื่อระบบ / ชื่อผู้ใช้ / ลิงก์'}" autocomplete="off"><button type="button" class="gold" data-a="add">＋ เพิ่ม</button></div>
   ${camera && groups.length ? `<div class="chips"><button type="button" class="${S.camG ? '' : 'on'}" data-g="">ทั้งหมด ${all.length}</button>${groups.map(g => `<button type="button" class="${S.camG === g ? 'on' : ''}" data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>` : ''}
   ${maps.length ? `<div class="mapbtns" style="margin-bottom:10px">${maps.map(m => `<button type="button" data-mu="${esc(m.url)}">🗺️ ${esc(m.label)}</button>`).join('')}</div>` : ''}
   <p class="muted">พบ ${list.length} รายการ · รหัสผ่านซ่อนไว้ กด 👁 เพื่อดู หรือกดคัดลอก (คลิปบอร์ดจะล้างอัตโนมัติใน 30 วินาที)</p>
   <div class="list">${list.slice(0, 300).map(itemCard).join('') || `<div class="empty">${all.length ? 'ไม่พบรายการที่ตรงคำค้น' : camera ? 'ยังไม่มีรหัสกล้อง — นำเข้าได้ที่ ⚙️ ตั้งค่า หรือกด ＋ เพิ่ม' : 'ยังไม่มีรายการ — กด ＋ เพิ่ม'}</div>`}</div>`;
  const qi = $('#q'); qi.oninput = () => { if (camera) S.camQ = qi.value; else S.logQ = qi.value; const pos = qi.selectionStart; renderCreds(v, kind); const n = $('#q'); n.focus(); try { n.setSelectionRange(pos, pos); } catch {} };
  v.onclick = e => { const g = e.target.closest('[data-g]'); if (g) { S.camG = g.dataset.g; return renderCreds(v, kind); } return credClick(e, v, kind); };
}
async function credClick(e, v, kind) {
    const camera = kind === 'camera';
    const mu = e.target.closest('[data-mu]'); if (mu) return openUrl(mu.dataset.mu);
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'add') return editItem(null, kind);
    const card = b.closest('[data-id]'); const x = card && V.data.creds[card.dataset.id]; if (!x) return;
    try {
      if (a === 'cuser') return copyText(x.user, camera ? 'อีเมล' : 'ชื่อผู้ใช้');
      if (a === 'cpw') { await copyText(x.password, 'รหัสผ่าน (ล้างใน 30 วินาที)'); clearClipboardLater(x.password); return; }
      if (a === 'show') { const el = card.querySelector('[data-pw]'); if (S.shown.has(x.id)) { S.shown.delete(x.id); el.textContent = '••••••••'; b.textContent = '👁'; } else { S.shown.add(x.id); el.textContent = x.password; b.textContent = '🙈'; setTimeout(() => { if (S.shown.has(x.id) && el.isConnected) { S.shown.delete(x.id); el.textContent = '••••••••'; b.textContent = '👁'; } }, 60000); } return; }
      if (a === 'note') { const el = card.querySelector('[data-note]'); el.textContent = el.textContent === '••••' ? x.note : '••••'; return; }
      if (a === 'url') return openUrl(x.url);
      if (a === 'map') return openUrl(x.mapUrl);
      if (a === 'edit') return editItem(x.id, kind);
      if (a === 'del') { if (!confirm(`ลบ "${x.name}" ? (ย้ายไปถังขยะ สามารถกู้คืนได้ที่ ⚙️ ตั้งค่า)`)) return; if (S.readOnly) throw Error('readonly'); V.remove('creds', x.id); changed(); toast('ย้ายไปถังขยะแล้ว'); return renderCreds(v, kind); }
    } catch (err) { toast(err.message === 'readonly' ? 'ไม่มีอินเทอร์เน็ต ไม่สามารถแก้ไขได้' : 'ดำเนินการไม่สำเร็จ'); }
}
function editItem(id, kind) {
  const x = id ? { ...V.data.creds[id] } : { kind, group: kind === 'camera' ? S.camG : '', name: '', url: '', user: '', password: '', note: '', mapUrl: '', mapLabel: '' };
  const camera = x.kind === 'camera';
  dlg(`<h3>${id ? 'แก้ไข' : 'เพิ่ม'}${camera ? 'รหัสเข้าระบบกล้อง' : 'รหัสเข้าระบบ'}</h3>
   <label>${camera ? 'ชื่อ สน./สภ.' : 'ชื่อระบบ'} *<input name="name" value="${esc(x.name)}" required></label>
   <label>${camera ? 'กลุ่ม/พื้นที่ (เช่น บก.น.4, ภ.จว.ปทุมธานี)' : 'กลุ่ม (ไม่บังคับ)'}<input name="group" value="${esc(x.group)}" list="grpList"></label>
   <datalist id="grpList">${[...new Set(V.list('creds').filter(i => i.kind === x.kind).map(i => i.group).filter(Boolean))].map(g => `<option value="${esc(g)}">`).join('')}</datalist>
   ${camera ? '' : `<label>ลิงก์เว็บ<input name="url" type="url" value="${esc(x.url)}" placeholder="https://…"></label>`}
   <label>${camera ? 'อีเมล' : 'ชื่อผู้ใช้'}<input name="user" value="${esc(x.user)}" autocomplete="off"></label>
   <label>รหัสผ่าน<input name="password" type="password" value="${esc(x.password)}" autocomplete="new-password"></label>
   <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-showpw style="width:auto"> แสดงรหัสผ่าน</label>
   <label>หมายเหตุ<textarea name="note" rows="2">${esc(x.note)}</textarea></label>
   ${camera ? `<label>ลิงก์แผนที่กล้อง (My Maps)<input name="mapUrl" type="url" value="${esc(x.mapUrl)}"></label><label>ชื่อแผนที่<input name="mapLabel" value="${esc(x.mapLabel)}"></label>` : ''}
   <div class="dlg-acts"><button value="cancel" formnovalidate>ยกเลิก</button><button class="gold" value="ok">บันทึก</button></div>`, f => {
    const item = { ...x, id: id || newId(camera ? 'C' : 'L') };
    for (const [k, max] of [['name', 200], ['group', 120], ['url', 1000], ['user', 300], ['password', 500], ['note', 2000], ['mapUrl', 1000], ['mapLabel', 120]]) if (f.has(k)) item[k] = str(f.get(k), max);
    if (!item.name) { toast('โปรดระบุชื่อก่อน'); return false; }
    if (S.readOnly) throw Error('readonly');
    V.put('creds', item); changed(); toast('บันทึกแล้ว'); render();
  });
}

// ---------- แผนที่กล้อง ตร. ----------
function mapGroups(records) {
  const groups = [], idx = new Map();
  for (const r of records) {
    const key = `${r.mapLabel || r.division || r.cameraArea || 'ไม่ระบุพื้นที่'}|${r.mapUrl}`;
    if (!idx.has(key)) { idx.set(key, groups.length); groups.push({ key, label: r.mapLabel || r.division || r.cameraArea || 'ไม่ระบุพื้นที่', areaGroup: r.areaGroup || 'ไม่ระบุพื้นที่', cameraArea: r.cameraArea || '', division: r.division || '', mapUrl: r.mapUrl, records: [] }); }
    groups[idx.get(key)].records.push(r);
  }
  return groups;
}
const recCard = r => `<article class="item"><span class="kicker">${esc(r.areaGroup)} · ${esc(r.cameraArea)}</span><b>${esc(r.stationDisplay)}</b><small class="muted">${esc(r.division)} · รหัสพื้นที่ ${esc(String(r.cameraArea || '').replace('กล้อง ', ''))}</small>
  <div class="kv"><span class="k">อีเมล</span><code>${r.email ? esc(r.email) : 'ยังไม่มีข้อมูล'}</code><span></span><button type="button" data-ce="${esc(r.email)}" ${r.email ? '' : 'disabled'}>คัดลอก</button></div>
  <div class="kv"><span class="k">LINE/ติดต่อ</span><code>${r.lineId ? esc(r.lineId) : 'ยังไม่มีข้อมูล'}</code><span></span><button type="button" data-ce="${esc(r.lineId)}" ${r.lineId ? '' : 'disabled'}>คัดลอก</button></div></article>`;
function renderMaps(v) {
  const stations = V.list('stations').sort((a, b) => (a.order || 0) - (b.order || 0)); const links = V.list('maps');
  if (!stations.length && !links.length) { v.innerHTML = `<h2>🗺️ แผนที่กล้อง ตร.</h2><div class="empty">ยังไม่มีข้อมูลพื้นที่กล้อง — ไปที่ ⚙️ ตั้งค่า → นำเข้า → เลือกไฟล์ "ข้อมูลพื้นที่กล้อง (นำเข้า TRACE).json"</div>`; return; }
  const all = mapGroups(stations); const q = S.mapQ.trim().toLowerCase();
  const head = `<h2>🗺️ แผนที่กล้อง ตร.</h2><div class="mapbtns" style="margin-bottom:10px">${links.map(l => `<button type="button" data-mu="${esc(l.url)}">🗺️ ${esc(l.label)}</button>`).join('')}</div>
   <div class="chips"><button type="button" class="${S.mapMode === 'browse' ? 'on' : ''}" data-mode="browse">พื้นที่ทั้งหมด</button><button type="button" class="${S.mapMode === 'search' ? 'on' : ''}" data-mode="search">ค้นหา</button></div>`;
  let body = '';
  if (S.mapMode === 'search') {
    const recs = q ? stations.filter(r => [r.areaGroup, r.cameraArea, r.division, r.stationType, r.stationName, r.stationDisplay, r.email, r.lineId, r.mapLabel].join(' ').toLowerCase().includes(q) || nk([r.stationDisplay, r.stationName, r.division].join(' ')).includes(nk(q))) : [];
    const gs = mapGroups(recs);
    body = `<div class="search"><input type="search" id="mq" value="${esc(S.mapQ)}" placeholder="เช่น สน.หัวหมาก, คูคต, น.4, ภ.จว.ปทุมธานี" autocomplete="off"></div><p class="muted">${q ? `ผลค้นหา ${recs.length} สถานี ใน ${gs.length} พื้นที่` : 'พิมพ์ชื่อ สน./สภ. หรือพื้นที่ที่ต้องการค้นหา'}</p>
     ${gs.map(g => `<div class="card"><div class="item-h"><div><span class="kicker">${esc(g.areaGroup)} · ${esc(g.cameraArea || g.label)}</span><h3>${esc(g.label)}</h3><small class="muted">${g.records.length} สถานี</small></div>${g.mapUrl ? `<button type="button" class="pri" data-mu="${esc(g.mapUrl)}">เปิดแผนที่</button>` : ''}</div><div class="list">${g.records.map(recCard).join('')}</div></div>`).join('') || (q ? '<div class="empty">ไม่พบพื้นที่ที่ตรงคำค้น</div>' : '')}`;
  } else {
    const g = all.find(x => x.key === S.mapGroup);
    body = g ? `<div class="row" style="margin-bottom:10px"><button type="button" data-back>← กลับพื้นที่ทั้งหมด</button>${g.mapUrl ? `<button type="button" class="pri" data-mu="${esc(g.mapUrl)}">เปิดแผนที่รวม</button>` : ''}</div>
      <div class="card"><span class="kicker">${esc(g.areaGroup)} · ${esc(g.cameraArea || g.label)}</span><h3>${esc(g.label)}</h3><small class="muted">${g.records.length} สถานี · ${esc(g.division || g.label)}</small></div><div class="list">${g.records.map(recCard).join('')}</div>`
      : `<p class="muted">เลือกพื้นที่เพื่อดู สน./สภ. ภายใน หรือเปิดแผนที่รวมของหน่วยนั้น</p><div class="areas">${all.map(x => `<div class="area"><button type="button" class="main" data-gk="${esc(x.key)}"><span class="kicker">${esc(x.areaGroup)}</span><b>${esc(x.label)}</b><small class="muted">${x.records.length} สถานี</small></button>${x.mapUrl ? `<button type="button" data-mu="${esc(x.mapUrl)}">เปิดแผนที่</button>` : ''}</div>`).join('')}</div>`;
  }
  v.innerHTML = head + body;
  const mq = $('#mq'); if (mq) mq.oninput = () => { S.mapQ = mq.value; const pos = mq.selectionStart; renderMaps(v); const n = $('#mq'); n.focus(); try { n.setSelectionRange(pos, pos); } catch {} };
  v.onclick = e => {
    const m = e.target.closest('[data-mode]'); if (m) { S.mapMode = m.dataset.mode; S.mapGroup = ''; renderMaps(v); if (S.mapMode === 'search') $('#mq').focus(); return; }
    const gk = e.target.closest('[data-gk]'); if (gk) { S.mapGroup = gk.dataset.gk; scrollTo(0, 0); return renderMaps(v); }
    if (e.target.closest('[data-back]')) { S.mapGroup = ''; return renderMaps(v); }
    const mu = e.target.closest('[data-mu]'); if (mu) return openUrl(mu.dataset.mu);
    const ce = e.target.closest('[data-ce]'); if (ce) return copyText(ce.dataset.ce, '');
  };
}

// ---------- นำเข้า ----------
async function readPicked(fileList) { return Promise.all([...fileList].map(async f => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))); }
function planCams(d) {
  const cur = new Map(V.list('creds').filter(c => c.kind === 'camera').map(c => [nk(c.group) + '|' + nk(c.name), c]));
  const seen = new Map(), plan = [];
  for (const [i, s] of d.stations.entries()) {
    let k = nk(s.group) + '|' + nk(s.station); const n = (seen.get(k) || 0) + 1; seen.set(k, n); if (n > 1) k += '#' + n;
    const inc = { kind: 'camera', group: str(s.group, 120), name: str(s.station, 200), user: str(s.email, 300), password: str(s.password, 500), note: str(s.extra, 2000), mapUrl: str(s.mapUrl, 1000), mapLabel: str(s.mapLabel, 120), source: str(s.sheet, 200), order: i };
    const old = cur.get(k);
    plan.push({ inc, old, status: !old ? 'new' : (old.user !== inc.user || old.password !== inc.password || old.note !== inc.note || (!old.mapUrl && inc.mapUrl)) ? 'changed' : 'same' });
  }
  return plan;
}
async function analyzeImport(files) {
  const out = { cams: null, seed: null, history: null, backup: null, points: null, errors: [] };
  const kFiles = files.filter(f => /\.km[lz]$/i.test(f.name));
  if (kFiles.length && window.TRACE_POINTS) { try { out.points = await window.TRACE_POINTS.readFiles(kFiles); if (!out.points.length) out.errors.push('ไม่พบจุดกล้องในไฟล์แผนที่ (.kmz/.kml)'); } catch { out.errors.push('ไม่สามารถอ่านไฟล์แผนที่ (.kmz/.kml) ได้'); } }
  const camFiles = files.filter(f => /\.(xlsx|txt)$/i.test(f.name));
  if (camFiles.length) { try { out.cams = await window.TRACE_XLSX.readCameraFiles(camFiles); out.camPlan = planCams(out.cams); } catch { out.errors.push('ไม่สามารถอ่านไฟล์ Excel/ข้อความได้'); } }
  for (const f of files.filter(f => /\.json$/i.test(f.name))) {
    try {
      const j = JSON.parse(new TextDecoder().decode(f.bytes).replace(/^\uFEFF/, ''));
      if (j.format === 'NEXUS-TRACE-SEED') out.seed = j;
      else if (j.format === 'NEXUS-TIMECMP-EXPORT') out.history = j;
      else if (j.format === 'NEXUS-TRACE-VAULT') out.errors.push(`${f.name} เป็นไฟล์สำรอง — โปรดใช้ปุ่ม "กู้คืนจากไฟล์สำรอง"`);
      else out.errors.push(`${f.name} ไม่ใช่ไฟล์ที่ระบบรองรับ`);
    } catch { out.errors.push(`${f.name} ไม่สามารถอ่านได้`); }
  }
  return out;
}
function applyImport(a) {
  if (S.readOnly) throw Error('readonly');
  let n = 0;
  if (a.camPlan) {
    for (const x of a.camPlan) {
      if (x.status === 'same') { if (x.old.order !== x.inc.order || (!x.old.mapLabel && x.inc.mapLabel)) V.put('creds', { ...x.old, order: x.inc.order, mapLabel: x.old.mapLabel || x.inc.mapLabel, mapUrl: x.old.mapUrl || x.inc.mapUrl }); continue; } // จัดลำดับตามไฟล์ (ไม่นับเป็นการแก้)
      if (x.old) V.put('creds', { ...x.old, user: x.inc.user, password: x.inc.password, note: x.inc.note, mapUrl: x.inc.mapUrl || x.old.mapUrl, mapLabel: x.inc.mapLabel || x.old.mapLabel, source: x.inc.source, order: x.inc.order });
      else V.put('creds', { id: newId('C'), ...x.inc, url: '' }); n++;
    }
    const known = new Set(V.list('maps').map(m => m.url));
    for (const m of a.cams.maps) if (m.url && !known.has(m.url)) { known.add(m.url); V.put('maps', { id: newId('M'), area: str(m.area, 120), label: str(m.label, 200), url: str(m.url, 1000) }); }
  }
  if (a.seed) {
    const have = new Map(V.list('stations').map(s => [s.key, s]));
    (a.seed.stations || []).forEach((r, i) => { const key = String(r.id || r.stationDisplay); const old = have.get(key); V.put('stations', { ...(old || {}), id: old ? old.id : newId('S'), key, order: i, areaGroup: str(r.areaGroup, 80), cameraArea: str(r.cameraArea, 80), division: str(r.division, 120), stationType: str(r.stationType, 40), stationName: str(r.stationName, 120), stationDisplay: str(r.stationDisplay, 160), email: str(r.email, 200), lineId: str(r.lineId, 200), mapLabel: str(r.mapLabel, 120), mapUrl: str(r.mapUrl, 1000) }); });
    const known = new Set(V.list('maps').map(m => m.url));
    for (const l of a.seed.links || []) if (l.url && !known.has(l.url)) { known.add(l.url); V.put('maps', { id: newId('M'), area: str(l.area, 80), label: str(l.label, 120), url: str(l.url, 1000) }); }
  }
  if (a.history) {
    const have = new Set(V.list('timecmp').map(x => x.at + '|' + x.text));
    for (const h of a.history.items || []) { if (!h || !h.text || have.has(h.at + '|' + h.text)) continue; V.put('timecmp', { id: newId('T'), at: str(h.at, 40), label: str(h.label, 300), real: str(h.real, 40), cam: str(h.cam, 40), text: str(h.text, 3000), from: 'nexus' }); }
  }
  V.put('imports', { id: newId('I'), at: new Date().toISOString(), files: a.names, new: a.camPlan ? a.camPlan.filter(p => p.status === 'new').length : 0, changed: a.camPlan ? a.camPlan.filter(p => p.status === 'changed').length : 0, stations: a.seed ? (a.seed.stations || []).length : 0, history: a.history ? (a.history.items || []).length : 0 });
  changed(); return n;
}

// ---------- สำรอง / กู้คืน ----------
async function downloadBackup() {
  await flush(); const text = await V.serialize();
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = `TRACE-สำรอง-${stamp()}.json`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('ดาวน์โหลดไฟล์สำรอง (เข้ารหัส) แล้ว — โปรดย้ายไปเก็บใน USB');
}
async function restoreFrom(text, password) {
  const B = new Vault(); await B.unlock(text, { password });
  for (const c of ['creds', 'maps', 'stations', 'timecmp']) {
    const keep = new Set(Object.keys(B.data[c]).filter(id => !B.data[c][id].deleted));
    for (const x of V.list(c)) if (!keep.has(x.id)) V.remove(c, x.id);
    for (const id of keep) { const y = { ...B.data[c][id] }; V.put(c, y); }
  }
  B.lock(); changed();
}

async function ptSettings() {
  const el = $('#ptSet'), P = PT(); if (!el || !P) return;
  await P.ensure(V); if (!$('#ptSet')) return;
  if (P.S.state === 'error') { el.innerHTML = `<div class="warn">โหลดข้อมูลไม่สำเร็จ: ${esc(P.S.err)}</div>`; return; }
  const L = P.S.layers;
  el.innerHTML = L.length ? `<p class="muted">รวม ${P.S.all.length.toLocaleString('th-TH')} จุด · เก็บเข้ารหัสที่ <code>OneDrive\\NEXUS-TRACE\\trace-points.json</code>${P.S.savedAt ? ` · ปรับปรุง ${esc(fmtDate(P.S.savedAt))}` : ''}</p>
    <table class="t"><tr><th>แผนที่</th><th>หน่วย</th><th>จุด</th><th>กล้องมีปัญหา</th><th></th></tr>${L.map((l, i) => `<tr><td>${esc(l.layer)}<br><small class="muted">${esc(l.source)}${l.at ? ' · ' + esc(fmtDate(l.at)) : ''}</small></td><td>${esc(l.unit)}</td><td>${l.points.length.toLocaleString('th-TH')}</td><td>${l.points.filter(p => p.bad).length.toLocaleString('th-TH')}</td><td><button type="button" class="danger" data-pdel="${i}">ลบ</button></td></tr>`).join('')}</table>
    <small class="muted">นำเข้าไฟล์ใหม่ได้ที่ 📥 นำเข้า (แผนที่ชื่อเดียวกันจะแทนชุดเดิม) · ดาวน์โหลดฉบับล่าสุดจาก My Maps: เปิดแผนที่ → ⋮ → ส่งออกเป็น KML/KMZ</small>`
    : '<p class="muted">ยังไม่มีข้อมูล — นำเข้าไฟล์แผนที่กล้อง (.kmz) ที่ 📥 นำเข้า เพื่อใช้ "หากล้อง ตร. ใกล้จุดเกิดเหตุ"</p>';
  el.onclick = async e => {
    const b = e.target.closest('[data-pdel]'); if (!b) return; const l = L[+b.dataset.pdel]; if (!l) return;
    if (!confirm(`ลบแผนที่ "${l.layer}" (${l.points.length} จุด) ออกจากโปรแกรม? นำเข้าใหม่ได้ภายหลัง`)) return;
    try { if (S.readOnly) throw Error('readonly'); await P.removeLayer(V, l.layer); toast('ลบแล้ว'); ptSettings(); } catch (err) { toast(err.message === 'readonly' ? 'ไม่มีอินเทอร์เน็ต ไม่สามารถแก้ไขได้' : 'ดำเนินการไม่สำเร็จ'); }
  };
}
// ---------- ตั้งค่า ----------
function renderSettings(v) {
  const imports = V.list('imports').sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 10);
  const trash = V.trash('creds');
  v.innerHTML = `<h2>⚙️ ตั้งค่า</h2>
   <div class="grid2">
    <div class="card"><h3>🔑 รหัสผ่านเข้าโปรแกรม</h3><button type="button" data-s="pw">เปลี่ยนรหัสผ่าน</button>
     <label style="margin-top:10px">ล็อกอัตโนมัติเมื่อไม่ได้ใช้งาน<select id="idle">${[5, 10, 15, 30, 60].map(m => `<option value="${m}" ${m === (+V.data.settings.idleMin || 10) ? 'selected' : ''}>${m} นาที</option>`).join('')}</select></label>
     <small class="muted">ใช้กับทุกเครื่อง โดยแต่ละเครื่องล็อกแยกกัน</small></div>
    <div class="card"><h3>📱 เครื่องนี้ (Face ID / จดจำเครื่อง)</h3><div id="devCard"><p class="muted">กำลังตรวจสอบ…</p></div></div>
    <div class="card"><h3>🔗 การเชื่อมต่อข้อมูล</h3><p>ไฟล์ข้อมูล: <code>OneDrive\\${esc(ST.file.replace(/\//g, '\\'))}</code> (เข้ารหัส)</p>
     <p>สถานะ: <span class="sync ${S.readOnly ? 'bad' : 'ok'}">${esc(S.syncMsg)}</span>${S.lastSync ? `<br><small class="muted">ซิงก์ข้อมูลล่าสุด ${esc(fmtDate(S.lastSync))}</small>` : ''}</p>
     <div class="row"><button type="button" data-s="sync">🔄 ดึงข้อมูลล่าสุด</button><button type="button" class="ghost" data-s="msout">ออกจาก Microsoft ในเครื่องนี้</button></div>
     <small class="muted">เปิดได้จากทุกเครื่อง: คอมพิวเตอร์ (ไอคอน NEXUS TRACE) หรือโทรศัพท์มือถือ (ลิงก์เว็บ → "เพิ่มไปยังหน้าจอหลัก")</small></div>
   </div>
   <div class="card"><h3>📥 นำเข้า</h3><p class="muted">เลือกได้หลายไฟล์พร้อมกัน: Excel/.txt รหัสกล้อง · แผนที่จุดกล้อง (.kmz/.kml) · "ข้อมูลพื้นที่กล้อง (นำเข้า TRACE).json" · ไฟล์ประวัติเทียบเวลา (.json) — แสดงตัวอย่างก่อนยืนยันทุกครั้ง และไม่ลบรายการเดิม</p>
    <label class="shot">📄 เลือกไฟล์<input type="file" id="impFiles" accept=".xlsx,.txt,.json,.kmz,.kml" multiple hidden></label><div id="impRes"></div>
    ${imports.length ? `<details style="margin-top:8px"><summary>ประวัติการนำเข้า</summary><table class="t">${imports.map(i => `<tr><td>${esc(fmtDate(i.at))}</td><td>${esc((i.files || []).join(', '))}</td><td>${i.new || i.changed ? `รหัสใหม่ ${i.new} · อัปเดต ${i.changed}` : ''}${i.stations ? ` พื้นที่ ${i.stations}` : ''}${i.history ? ` ประวัติ ${i.history}` : ''}</td></tr>`).join('')}</table></details>` : ''}</div>
   <div class="card"><h3>📍 ข้อมูลจุดติดตั้งกล้อง ตร.</h3><div id="ptSet"><p class="muted">กำลังตรวจสอบ…</p></div></div>
   <div class="card"><h3>💾 สำรองข้อมูล</h3>
    <p>• คอมพิวเตอร์: เมื่อเปิด TRACE จากไอคอน ระบบจะสำรองไฟล์ลง <code>C:\\NEXUS-TRACE-สำรอง</code> วันละครั้ง (เก็บ 14 ชุด ไม่อัปโหลดขึ้น OneDrive)<br>• OneDrive เก็บประวัติไฟล์ย้อนหลังไว้อีกชั้นหนึ่ง<br>• ดาวน์โหลดไปเก็บใน USB ได้เอง</p>
    <div class="row"><button type="button" class="pri" data-s="bkDl">⬇ ดาวน์โหลดไฟล์สำรอง</button><label class="shot" style="padding:8px 14px;border-width:1px">♻ กู้คืนจากไฟล์สำรอง<input type="file" id="rsFile" accept=".json" hidden></label></div>
    <small class="muted">ไฟล์สำรองเข้ารหัสไว้ เปิดได้ด้วยรหัสผ่าน ณ วันที่สำรองเท่านั้น</small></div>
   <div class="card"><h3>🗑 ถังขยะ (${trash.length})</h3>${trash.length ? `<table class="t">${trash.map(x => `<tr data-id="${esc(x.id)}"><td><b>${esc(x.name)}</b><br><small class="muted">${esc(x.group || '')} · ลบเมื่อ ${esc(fmtDate(x.deletedAt))}</small></td><td style="white-space:nowrap"><button type="button" data-s="tRestore">กู้คืน</button> <button type="button" class="danger" data-s="tPurge">ลบถาวร</button></td></tr>`).join('')}</table>` : '<p class="muted">ไม่มีรายการ</p>'}</div>`;
  devCard(); ptSettings();
  $('#idle').onchange = e => { try { V.setSetting('idleMin', +e.target.value); changed(); toast('บันทึกแล้ว'); } catch { toast('ไม่มีอินเทอร์เน็ต ไม่สามารถแก้ไขได้'); } };
  $('#impFiles').onchange = async ev => {
    const files = await readPicked(ev.target.files); ev.target.value = ''; const out = $('#impRes'); out.innerHTML = '<p class="muted">กำลังอ่านไฟล์…</p>';
    const a = await analyzeImport(files); a.names = files.map(f => f.name);
    const cp = a.camPlan || []; const cnt = s => cp.filter(p => p.status === s).length;
    const groups = {}; for (const p of cp) { const g = groups[p.inc.group] || (groups[p.inc.group] = { new: 0, changed: 0, same: 0 }); g[p.status]++; }
    const pts = (a.points || []).filter(l => l.points.length);
    const todo = cnt('new') + cnt('changed') + (a.seed ? 1 : 0) + (a.history ? 1 : 0) + pts.length;
    out.innerHTML = `${a.errors.map(x => `<div class="warn" style="margin-top:8px">${esc(x)}</div>`).join('')}
     ${a.cams ? `<div class="ok" style="margin-top:10px">รหัสกล้องจาก ${esc(a.cams.files.join(', '))}: พบ ${cp.length} สถานี — <b>ใหม่ ${cnt('new')}</b> · อัปเดต ${cnt('changed')} · เหมือนเดิม ${cnt('same')} · ลิงก์แผนที่ ${a.cams.maps.length}</div>
       <table class="t"><tr><th>กลุ่ม</th><th>ใหม่</th><th>อัปเดต</th><th>เหมือนเดิม</th></tr>${Object.entries(groups).map(([g, x]) => `<tr><td>${esc(g)}</td><td>${x.new}</td><td>${x.changed}</td><td>${x.same}</td></tr>`).join('')}</table>` : ''}
     ${a.seed ? `<div class="ok" style="margin-top:8px">ข้อมูลพื้นที่กล้อง ${(a.seed.stations || []).length} สถานี · แผนที่รวม ${(a.seed.links || []).length} ลิงก์</div>` : ''}
     ${pts.length ? `<div class="ok" style="margin-top:8px">แผนที่จุดกล้อง ${pts.length} แผนที่ รวม ${pts.reduce((n, l) => n + l.points.length, 0).toLocaleString('th-TH')} จุด (แผนที่ชื่อเดียวกับที่มีอยู่จะแทนชุดเดิม)</div><table class="t"><tr><th>แผนที่</th><th>หน่วย</th><th>จุด</th></tr>${pts.map(l => `<tr><td>${esc(l.layer)}</td><td>${esc(l.unit)}</td><td>${l.points.length}</td></tr>`).join('')}</table>` : ''}
     ${a.history ? `<div class="ok" style="margin-top:8px">ประวัติเทียบเวลา ${(a.history.items || []).length} รายการ</div>` : ''}
     ${todo ? `<button type="button" class="gold" id="impGo" style="margin-top:8px">ยืนยันนำเข้า</button>` : '<p class="muted">ไม่มีรายการที่ต้องนำเข้า</p>'}`;
    const go = $('#impGo'); if (go) go.onclick = async () => {
      go.disabled = true; go.textContent = 'กำลังนำเข้า…';
      try {
        if (S.readOnly) throw Error('readonly');
        if (a.cams || a.seed || a.history) applyImport(a);
        if (pts.length) await window.TRACE_POINTS.importLayers(V, pts);
        toast('นำเข้าข้อมูลแล้ว'); renderSettings(v);
      } catch (e) { go.disabled = false; go.textContent = 'ยืนยันนำเข้า'; toast(e.message === 'readonly' ? 'ไม่มีอินเทอร์เน็ต ไม่สามารถแก้ไขได้' : 'นำเข้าไม่สำเร็จ — ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'); }
    };
  };
  $('#rsFile').onchange = async ev => {
    const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; const text = await f.text();
    try { Vault.parse(text); } catch { toast('ไฟล์นี้ไม่ใช่ไฟล์สำรอง TRACE'); return; }
    dlg(`<h3>กู้คืนจากไฟล์สำรอง</h3><p>${esc(f.name)}</p><div class="warn">ข้อมูลปัจจุบัน (รหัสกล้อง/รหัสอื่น/แผนที่/ประวัติเทียบเวลา) จะถูกแทนที่ด้วยชุดนี้ในทุกเครื่อง — รายการที่ไม่มีในไฟล์สำรองจะย้ายไปถังขยะ (กู้คืนได้)</div>
      <label>รหัสผ่าน ณ วันที่สำรองไฟล์นี้<input type="password" name="pw" required></label><div class="dlg-acts"><button value="cancel" formnovalidate>ยกเลิก</button><button class="gold" value="ok">กู้คืน</button></div>`, async fd => {
      if (S.readOnly) throw Error('readonly');
      try { await restoreFrom(text, fd.get('pw')); } catch (e) { if (e.message === 'readonly') throw e; toast('รหัสผ่านไม่ถูกต้องสำหรับไฟล์นี้'); return false; }
      toast('กู้คืนข้อมูลแล้ว'); render();
    });
  };
  v.onclick = async e => {
    const b = e.target.closest('[data-s]'); if (!b) return; const k = b.dataset.s;
    try {
      if (k === 'pw') return dlg(`<h3>เปลี่ยนรหัสผ่าน</h3><label>รหัสผ่านเดิม<input type="password" name="cur" required autocomplete="current-password"></label>
        <label>รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)<input type="password" name="n1" minlength="8" required autocomplete="new-password"></label><label>ยืนยันรหัสผ่าน<input type="password" name="n2" minlength="8" required autocomplete="new-password"></label>
        <small class="muted">ใช้รหัสผ่านใหม่ในทุกเครื่องตั้งแต่ครั้งถัดไป · รหัสกู้คืนเดิมยังใช้ได้</small><div class="dlg-acts"><button value="cancel" formnovalidate>ยกเลิก</button><button class="gold" value="ok">บันทึก</button></div>`, async f => {
        if (S.readOnly) throw Error('readonly');
        if (f.get('n1') !== f.get('n2')) { toast('รหัสผ่านใหม่ทั้ง 2 ช่องไม่ตรงกัน'); return false; }
        try { await V.setPassword(f.get('n1'), f.get('cur')); } catch { toast('รหัสผ่านเดิมไม่ถูกต้อง'); return false; }
        changed(); toast('เปลี่ยนรหัสผ่านแล้ว');
      });
      if (k === 'sync') { await pull(true); toast('ดึงข้อมูลล่าสุดแล้ว'); return renderSettings(v); }
      if (k === 'msout') { if (confirm('ออกจากบัญชี Microsoft ในเครื่องนี้ และลบสำเนาในเครื่อง? (ข้อมูลใน OneDrive ยังอยู่)')) { await flush(); V.lock(); ST.signOut(); if (DEV()) await DEV().forget(); if (window.TRACE_POINTS) await window.TRACE_POINTS.forgetLocal(); boot(); } return; }
      if (k === 'bkDl') return downloadBackup();
      if (k === 'tRestore' || k === 'tPurge') {
        const id = b.closest('[data-id]').dataset.id;
        if (k === 'tPurge' && !confirm('ลบถาวรและไม่สามารถกู้คืนได้ ยืนยันหรือไม่?')) return;
        if (S.readOnly) throw Error('readonly');
        if (k === 'tRestore') V.restore('creds', id); else V.purge('creds', id);
        changed(); toast(k === 'tRestore' ? 'กู้คืนแล้ว' : 'ลบถาวรแล้ว'); return renderSettings(v);
      }
    } catch (err) { toast(err.message === 'readonly' ? 'ไม่มีอินเทอร์เน็ต ไม่สามารถแก้ไขได้' : 'ดำเนินการไม่สำเร็จ'); }
  };
}

addEventListener('beforeunload', e => { if (S.dirty || S.saving) { flush(); e.preventDefault(); e.returnValue = ''; } });
boot();
// เปิดหน้าโปรแกรมได้ตอนไม่มีเน็ต (sw.js ดึงจากเน็ตก่อนเสมอ ใช้สำเนาเมื่อเน็ตไม่มา)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(127\.0\.0\.1|localhost)$/.test(location.hostname))) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
