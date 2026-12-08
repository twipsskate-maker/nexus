/* NEXUS TRACE — ตู้ข้อมูลเข้ารหัส (ทำงานในเบราว์เซอร์ทั้งหมด)
   ไฟล์เดียว trace-vault.json ใน OneDrive: หัวไฟล์ (กุญแจห่อด้วยรหัสเปิดโปรแกรม + รหัสกู้คืน) + ข้อมูลเข้ารหัส AES-256-GCM
   รหัสผ่านไม่ออกจากเครื่อง Microsoft/GitHub เห็นแต่ข้อมูลที่อ่านไม่ออก
   ข้อมูลแบบรวมได้ (ไม่มีเครื่องไหนเป็นหลัก): ทุกรายการมี id + updatedAt → รวมสองฝั่งโดยเอาฉบับใหม่กว่า ลบ = ป้ายลบ (tombstone) */
(() => {
'use strict';
const FORMAT = 'NEXUS-TRACE-VAULT', ITER = 600000;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = buf => { const a = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
const ub64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const normRk = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const now = () => new Date().toISOString();

async function kek(secret, salt, iter) {
  const base = await crypto.subtle.importKey('raw', enc.encode(String(secret).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function sealRaw(key, bytes, aad) { const iv = rnd(12); const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, bytes); return { iv: b64(iv), ct: b64(ct) }; }
async function openRaw(key, box, aad) { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(box.iv), additionalData: aad }, key, ub64(box.ct))); }
const AAD_W = enc.encode('NEXUS-TRACE-wrap-v1'), AAD_D = enc.encode('NEXUS-TRACE-data-v1');
async function wrap(secret, dekRaw) { const salt = rnd(16); const k = await kek(secret, salt, ITER); return { salt: b64(salt), iter: ITER, ...(await sealRaw(k, dekRaw, AAD_W)), at: now() }; }
async function unwrap(secret, w) { try { const k = await kek(secret, ub64(w.salt), w.iter || ITER); return await openRaw(k, w, AAD_W); } catch { throw Error('wrong'); } }
const importDek = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function gz(bytes, on) {
  if (typeof CompressionStream === 'undefined') return bytes;
  const s = new Blob([bytes]).stream().pipeThrough(on ? new CompressionStream('gzip') : new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
function newRecoveryKey() { let s = ''; const r = rnd(24); for (let i = 0; i < 24; i++) s += B32[r[i] % 32]; return s.match(/.{4}/g).join('-'); }
const COLS = ['creds', 'timecmp', 'maps', 'stations', 'imports', 'cases'];
function emptyData() { const d = { v: 1, settings: { idleMin: 10, updatedAt: '1970-01-01T00:00:00.000Z' } }; for (const c of COLS) d[c] = {}; return d; }

// รวมข้อมูลสองฉบับ: เอาฉบับที่แก้ล่าสุดของแต่ละรายการ
function merge(a, b) {
  const out = emptyData();
  for (const c of COLS) {
    const A = (a && a[c]) || {}, B = (b && b[c]) || {};
    for (const id of new Set([...Object.keys(A), ...Object.keys(B)])) {
      const x = A[id], y = B[id];
      out[c][id] = !x ? y : !y ? x : (String(y.updatedAt || '') > String(x.updatedAt || '') ? y : (String(y.updatedAt || '') < String(x.updatedAt || '') ? x : (y.deleted ? y : x)));
    }
  }
  const sa = (a && a.settings) || {}, sb = (b && b.settings) || {};
  out.settings = String(sb.updatedAt || '') > String(sa.updatedAt || '') ? { ...sb } : { ...out.settings, ...sa };
  return out;
}
function mergeHeader(local, remote) { // รหัสเปิดโปรแกรม: เอาที่ตั้งล่าสุด
  const h = { ...remote };
  if (local && local.pw && String(local.pw.at || '') > String(remote.pw.at || '')) h.pw = local.pw;
  return h;
}

class Vault {
  constructor() { this.header = null; this.dek = null; this.dekRaw = null; this.data = null; this.viaRecovery = false; }
  get unlocked() { return !!this.dek; }
  static parse(text) { const h = JSON.parse(text); if (h.format !== FORMAT || h.v !== 1 || !h.pw || !h.rec || !h.data) throw Error('not_vault'); return h; }
  async create(password) {
    const dekRaw = rnd(32), rk = newRecoveryKey();
    this.header = { format: FORMAT, v: 1, pw: await wrap(password, dekRaw), rec: await wrap(normRk(rk), dekRaw), data: null, created: now() };
    this.dekRaw = dekRaw; this.dek = await importDek(dekRaw); this.data = emptyData(); this.viaRecovery = false;
    return rk;
  }
  async unlock(text, { password, recoveryKey }) {
    const h = Vault.parse(text);
    const raw = password != null ? await unwrap(password, h.pw) : await unwrap(normRk(recoveryKey), h.rec);
    const dek = await importDek(raw);
    const data = await this.decryptData(h, dek);
    this.header = h; this.dekRaw = raw; this.dek = dek; this.data = data; this.viaRecovery = password == null;
  }
  // เปิดด้วยกุญแจที่เครื่องนี้จำไว้ (Face ID / จำเครื่อง) — ถ้ากุญแจไม่ตรงตู้ จะถอดข้อมูลไม่ได้ → 'wrong'
  async unlockWithDek(text, raw) {
    const h = Vault.parse(text); const dek = await importDek(raw);
    let data; try { data = await this.decryptData(h, dek); } catch { throw Error('wrong'); }
    this.header = h; this.dekRaw = raw; this.dek = dek; this.data = data; this.viaRecovery = false;
  }
  static vid(text) { try { return Vault.parse(text).rec.salt; } catch { return ''; } } // รหัสประจำตู้ (ไม่ลับ ไม่เปลี่ยนตอนเปลี่ยนรหัส)
  get id() { return this.header && this.header.rec ? this.header.rec.salt : ''; }
  async decryptData(h, dek = this.dek) {
    const bytes = await openRaw(dek, h.data, AAD_D); const plain = h.data.gz ? await gz(bytes, false) : bytes;
    const d = JSON.parse(dec.decode(plain)); return merge(emptyData(), d);
  }
  // ไฟล์จากที่อื่นที่ใช้กุญแจข้อมูลเดียวกัน (อีกเครื่องเพิ่งบันทึก) → รวมเข้ามา
  async absorb(text) { const h = Vault.parse(text); const d = await this.decryptData(h); this.header = mergeHeader(this.header, h); this.data = merge(this.data, d); }
  async serialize() {
    const json = enc.encode(JSON.stringify(this.data)); const useGz = typeof CompressionStream !== 'undefined';
    const box = await sealRaw(this.dek, useGz ? await gz(json, true) : json, AAD_D); box.gz = useGz;
    this.header = { ...this.header, data: box, savedAt: now() };
    return JSON.stringify(this.header);
  }
  // ไฟล์ข้อมูลเสริมขนาดใหญ่ (เช่น จุดกล้อง ตร.) แยกจากตู้หลัก ใช้กุญแจข้อมูลเดียวกัน — ตู้หลักไม่โตตาม
  async sealExtra(obj, tag) {
    const json = enc.encode(JSON.stringify(obj)); const useGz = typeof CompressionStream !== 'undefined';
    const box = await sealRaw(this.dek, useGz ? await gz(json, true) : json, enc.encode('TRACE-extra-' + tag)); box.gz = useGz;
    return JSON.stringify({ format: 'TRACE-EXTRA', tag, v: 1, vid: this.id, savedAt: now(), data: box });
  }
  async openExtra(text, tag) {
    const h = JSON.parse(text); if (h.format !== 'TRACE-EXTRA' || h.tag !== tag) throw Error('not_extra');
    const bytes = await openRaw(this.dek, h.data, enc.encode('TRACE-extra-' + tag)); const plain = h.data.gz ? await gz(bytes, false) : bytes;
    return { data: JSON.parse(dec.decode(plain)), savedAt: h.savedAt };
  }
  async verify(password) { await unwrap(password, this.header.pw); }
  async setPassword(next, current) {
    if (!this.viaRecovery) await unwrap(current, this.header.pw);
    this.header = { ...this.header, pw: await wrap(next, this.dekRaw) }; this.viaRecovery = false;
  }
  static async check(text, password) { const v = new Vault(); await v.unlock(text, { password }); const n = Object.values(v.data.creds).filter(x => !x.deleted).length; v.lock(); return n; }
  lock() { if (this.dekRaw) this.dekRaw.fill(0); this.dekRaw = null; this.dek = null; this.data = null; this.viaRecovery = false; }
  // ---- แก้ข้อมูล (ทุกครั้งตั้ง updatedAt ใหม่) ----
  put(col, item) { item.updatedAt = now(); if (!item.createdAt) item.createdAt = item.updatedAt; this.data[col][item.id] = item; return item; }
  remove(col, id) { const x = this.data[col][id]; if (!x) return; this.put(col, { ...x, deleted: true, deletedAt: now() }); }
  restore(col, id) { const x = this.data[col][id]; if (!x) return; const y = { ...x }; delete y.deleted; delete y.deletedAt; this.put(col, y); }
  purge(col, id) { const x = this.data[col][id]; if (!x) return; this.data[col][id] = { id, deleted: true, purged: true, updatedAt: now() }; }
  list(col) { return Object.values(this.data[col] || {}).filter(x => !x.deleted); }
  trash(col) { return Object.values(this.data[col] || {}).filter(x => x.deleted && !x.purged); }
  setSetting(k, v) { this.data.settings = { ...this.data.settings, [k]: v, updatedAt: now() }; }
}
const newId = p => p + b64(rnd(9)).replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
window.TRACE_VAULT = { Vault, merge, newRecoveryKey, newId, normRk };
})();
