/* NEXUS TRACE — จำเครื่องนี้ / เปิดด้วย Face ID-ลายนิ้วมือ (เฉพาะเครื่องที่เลือก ไม่ขึ้น OneDrive)
   หลัก: กุญแจข้อมูล (DEK) ถูกห่ออีกชั้นด้วยกุญแจที่อยู่ในเครื่องนี้เท่านั้น เก็บใน IndexedDB ของเบราว์เซอร์
   - แบบ Face ID (bio): ใช้ passkey ของเครื่อง (WebAuthn) + ส่วนขยาย PRF → ได้กุญแจจากการสแกนหน้า/นิ้วทุกครั้ง
       ไม่มี PRF (เครื่อง/เบราว์เซอร์เก่า) → ใช้กุญแจในเครื่อง แต่ต้องผ่านการสแกนก่อนทุกครั้ง (gate)
   - แบบกดเข้าเลย (quick): กุญแจในเครื่องแบบดึงออกไม่ได้ (non-extractable) กดปุ่มเดียวเปิดได้
   หมดอายุตามวันที่ตั้ง · กด "ลืมเครื่องนี้" ได้ทุกเมื่อ · ออกจาก Microsoft = ลืมให้อัตโนมัติ
   รหัสเปิดโปรแกรมไม่ถูกเก็บที่ไหนเลย */
(() => {
'use strict';
const DB = 'nexus-trace-device', ST = 'kv', KEY = 'unlock';
const AAD = new TextEncoder().encode('NEXUS-TRACE-device-v1');
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const b64 = a => { a = new Uint8Array(a); let s = ''; for (const x of a) s += String.fromCharCode(x); return btoa(s); };
const ub64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

function idb(mode, fn) {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onerror = () => no(r.error);
    r.onsuccess = () => { const db = r.result; const tx = db.transaction(ST, mode); const st = tx.objectStore(ST); const q = fn(st); tx.oncomplete = () => { db.close(); ok(q && q.result); }; tx.onerror = () => { db.close(); no(tx.error); }; };
  });
}
const getRec = () => idb('readonly', s => s.get(KEY)).catch(() => null);
const putRec = rec => idb('readwrite', s => s.put(rec, KEY));
const forget = () => idb('readwrite', s => s.delete(KEY)).catch(() => {});

async function seal(key, raw) { const iv = rnd(12); return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, key, raw)) }; }
async function open(key, box) { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(box.iv), additionalData: AAD }, key, ub64(box.ct))); }
async function prfKey(bytes, salt) {
  const base = await crypto.subtle.importKey('raw', bytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: AAD }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const newDeviceKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

async function bioAvailable() {
  try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
}
async function assert(credId, salt) {
  const res = await navigator.credentials.get({ publicKey: { challenge: rnd(32), rpId: location.hostname, allowCredentials: [{ type: 'public-key', id: ub64(credId) }], userVerification: 'required', timeout: 60000, extensions: salt ? { prf: { eval: { first: salt } } } : {} } });
  const ext = res.getClientExtensionResults ? res.getClientExtensionResults() : {};
  return ext.prf && ext.prf.results && ext.prf.results.first ? new Uint8Array(ext.prf.results.first) : null;
}

// เปิดใช้: dekRaw = กุญแจข้อมูลของตู้ (สำเนา) · mode 'bio' | 'quick' · days = อายุ · vid = รหัสประจำตู้ (กันใช้กับตู้อื่น)
async function enable(dekRaw, mode, days, vid) {
  const until = new Date(Date.now() + days * 86400000).toISOString(), base = { mode, until, vid, at: new Date().toISOString(), ua: navigator.platform || '' };
  if (mode === 'bio') {
    const salt = rnd(32);
    const cred = await navigator.credentials.create({ publicKey: {
      rp: { name: 'NEXUS TRACE', id: location.hostname }, user: { id: rnd(16), name: 'NEXUS TRACE', displayName: 'NEXUS TRACE (เครื่องนี้)' }, challenge: rnd(32),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }, timeout: 60000, attestation: 'none',
      extensions: { prf: { eval: { first: salt } } } } });
    const credId = b64(cred.rawId); const ext = cred.getClientExtensionResults ? cred.getClientExtensionResults() : {};
    let out = ext.prf && ext.prf.results && ext.prf.results.first ? new Uint8Array(ext.prf.results.first) : null;
    if (!out && ext.prf && ext.prf.enabled) out = await assert(credId, salt); // บางเครื่องให้ค่า PRF ตอนสแกนครั้งถัดไป
    if (out) { const k = await prfKey(out, salt); await putRec({ ...base, credId, salt: b64(salt), prf: true, box: await seal(k, dekRaw) }); return { prf: true }; }
    const key = await newDeviceKey(); await putRec({ ...base, credId, prf: false, key, box: await seal(key, dekRaw) }); return { prf: false };
  }
  const key = await newDeviceKey(); await putRec({ ...base, key, box: await seal(key, dekRaw) }); return { prf: false };
}
async function status() {
  const r = await getRec(); if (!r) return null;
  if (r.until && r.until < new Date().toISOString()) { await forget(); return { expired: true }; }
  return { mode: r.mode, prf: !!r.prf, until: r.until, at: r.at, vid: r.vid };
}
// ได้กุญแจข้อมูลกลับมา — ส่ง rec ที่โหลดไว้ก่อน (load) เพื่อให้ Face ID เรียกทันทีตอนกดปุ่ม (Safari ต้องอยู่ในจังหวะกดของผู้ใช้)
async function unlock(r) {
  if (!r) r = await getRec(); if (!r) throw Error('none');
  if (r.until && r.until < new Date().toISOString()) { await forget(); throw Error('expired'); }
  if (r.mode === 'bio') {
    if (r.prf) { const salt = ub64(r.salt); const out = await assert(r.credId, salt); if (!out) throw Error('noprf'); return open(await prfKey(out, salt), r.box); }
    await assert(r.credId, null);
  }
  return open(r.key, r.box);
}
window.TRACE_DEVICE = { bioAvailable, enable, status, unlock, forget, load: getRec };
})();
