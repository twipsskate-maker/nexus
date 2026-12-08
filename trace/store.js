/* NEXUS TRACE — ที่เก็บออนไลน์ (OneDrive ของเจ้าของ ผ่าน Microsoft Graph) + ตัวซิงก์
   ล็อกอิน Microsoft แบบ PKCE (ระบบเดียวกับ NEXUS เว็บ) เก็บไฟล์ที่ OneDrive\NEXUS-TRACE\trace-vault.json
   บันทึกด้วย If-Match (eTag) → ถ้าอีกเครื่องบันทึกก่อน จะดึงมารวมแล้วบันทึกใหม่ ข้อมูลไม่ทับกัน
   โหมดทดสอบ (?test=1 บน localhost เท่านั้น) ใช้ไฟล์ปลอมบน server ทดสอบ ไม่แตะ OneDrive */
(() => {
'use strict';
const C = window.TRACE_CONFIG || {};
const SS = { get: k => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} }, del: k => { try { sessionStorage.removeItem(k); } catch {} } };
const LS = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }, del: k => { try { localStorage.removeItem(k); } catch {} } };
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const TEST = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) && new URLSearchParams(location.search).get('test') === '1';
const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, '');
const AUTH = `https://login.microsoftonline.com/${encodeURIComponent(C.authority || 'consumers')}/oauth2/v2.0`;
const SCOPE = 'Files.ReadWrite offline_access openid';
const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive/root:/';
const FILE = `${C.folder || 'NEXUS-TRACE'}/${C.file || 'trace-vault.json'}`;
const enc = s => s.split('/').map(encodeURIComponent).join('/');
const err = (m, extra) => Object.assign(Error(m), extra || {});

// ---------- Microsoft login ----------
async function login() {
  const ver = b64u(crypto.getRandomValues(new Uint8Array(48))), st = b64u(crypto.getRandomValues(new Uint8Array(16)));
  const ch = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver))); SS.set('tr-pkce', ver); SS.set('tr-state', st);
  location.assign(`${AUTH}/authorize?` + new URLSearchParams({ client_id: C.clientId, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPE, code_challenge: ch, code_challenge_method: 'S256', state: st, prompt: 'select_account' }));
}
async function tokenRequest(params) {
  const r = await fetch(`${AUTH}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: C.clientId, scope: SCOPE, ...params }) });
  const d = await r.json().catch(() => ({})); if (!r.ok || !d.access_token) throw err(d.error_description || d.error || 'token');
  SS.set('tr-at', d.access_token); SS.set('tr-exp', String(Date.now() + (d.expires_in - 120) * 1000)); if (d.refresh_token) LS.set('tr-rt', d.refresh_token);
  return d.access_token;
}
async function handleRedirect() {
  const p = new URLSearchParams(location.search); if (!p.get('code') && !p.get('error')) return { done: false };
  history.replaceState(null, '', REDIRECT);
  if (p.get('error')) return { done: false, error: p.get('error_description') || p.get('error') };
  if (p.get('state') !== SS.get('tr-state')) return { done: false, error: 'state ไม่ตรง' };
  await tokenRequest({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: REDIRECT, code_verifier: SS.get('tr-pkce') || '' }); SS.del('tr-pkce'); SS.del('tr-state');
  return { done: true };
}
async function accessToken() {
  const at = SS.get('tr-at'), exp = +(SS.get('tr-exp') || 0); if (at && exp > Date.now()) return at;
  const rt = LS.get('tr-rt'); if (rt) { try { return await tokenRequest({ grant_type: 'refresh_token', refresh_token: rt }); } catch (e) { if (navigator.onLine !== false) LS.del('tr-rt'); throw err('login'); } }
  throw err('login');
}
function signOut() { SS.del('tr-at'); SS.del('tr-exp'); LS.del('tr-rt'); LS.del('tr-cache'); }
const signedIn = () => TEST || !!LS.get('tr-rt') || !!SS.get('tr-at');

// ---------- ไฟล์ ----------
async function gfetch(url, opt = {}) {
  const at = await accessToken();
  const r = await fetch(url, { ...opt, cache: 'no-store', headers: { ...(opt.headers || {}), authorization: 'Bearer ' + at } });
  if (r.status === 401) { SS.del('tr-at'); throw err('login'); }
  return r;
}
// อ่านเฉพาะ eTag (เช็กว่ามีเครื่องอื่นแก้ไหม)
async function head() {
  if (TEST) { const r = await fetch('/_test/vault?meta=1', { cache: 'no-store' }); if (r.status === 404) return null; if (!r.ok) throw err('net ' + r.status); return (await r.json()).etag; }
  const r = await gfetch(GRAPH + enc(FILE) + '?$select=eTag,size'); if (r.status === 404) return null; if (!r.ok) throw err('net ' + r.status); return (await r.json()).eTag;
}
async function load() {
  if (TEST) { const r = await fetch('/_test/vault', { cache: 'no-store' }); if (r.status === 404) return null; if (!r.ok) throw err('net ' + r.status); return { text: await r.text(), etag: r.headers.get('etag') }; }
  let meta; try { meta = await gfetch(GRAPH + enc(FILE)); } catch (e) { if (e.message === 'login') throw e; throw err('ขั้นอ่านข้อมูลไฟล์: ' + e.message); }
  if (meta.status === 404) return null; if (!meta.ok) throw err(`Graph ${meta.status} ` + ((await meta.json().catch(() => ({}))).error?.code || ''));
  const j = await meta.json(); const url = j['@microsoft.graph.downloadUrl'] || j['@content.downloadUrl'];
  let r; try { r = url ? await fetch(url, { cache: 'no-store' }) : await gfetch(GRAPH + enc(FILE) + ':/content'); } catch (e) { if (e.message === 'login') throw e; throw err(`ขั้นดาวน์โหลด (${url ? new URL(url).hostname : 'graph'}): ` + e.message); }
  if (!r.ok) throw err('ดาวน์โหลด ' + r.status);
  return { text: await r.text(), etag: j.eTag };
}
// บันทึก: etag=null คือสร้างใหม่ (ห้ามทับไฟล์ที่มีอยู่) / มี etag = ต้องตรงกับฉบับล่าสุด ไม่งั้น conflict
async function save(text, etag) {
  if (TEST) {
    const r = await fetch('/_test/vault', { method: 'PUT', headers: { 'content-type': 'application/json', 'if-match': etag || '', 'x-create': etag ? '' : '1' }, body: text });
    if (r.status === 412 || r.status === 409) throw err('conflict', { conflict: true }); if (!r.ok) throw err('net ' + r.status); return (await r.json()).etag;
  }
  const url = GRAPH + enc(FILE) + ':/content' + (etag ? '' : '?@microsoft.graph.conflictBehavior=fail');
  const r = await gfetch(url, { method: 'PUT', headers: { 'content-type': 'application/json', ...(etag ? { 'if-match': etag } : {}) }, body: text });
  if (r.status === 412 || r.status === 409) throw err('conflict', { conflict: true });
  if (!r.ok) throw err('net ' + r.status);
  return (await r.json()).eTag;
}
// ไฟล์เสริม (เข้ารหัสแล้ว) ในโฟลเดอร์เดียวกัน เช่น trace-points.json — บันทึกทับทั้งไฟล์ (นำเข้าใหม่ = แทนชุดเดิม)
const fileOf = name => `${C.folder || 'NEXUS-TRACE'}/${name}`;
async function headExtra(name) {
  if (TEST) { const r = await fetch('/_test/file?meta=1&n=' + encodeURIComponent(name), { cache: 'no-store' }); if (r.status === 404) return null; if (!r.ok) throw err('net ' + r.status); return (await r.json()).etag; }
  const r = await gfetch(GRAPH + enc(fileOf(name)) + '?$select=eTag,size'); if (r.status === 404) return null; if (!r.ok) throw err('net ' + r.status); return (await r.json()).eTag;
}
async function loadExtra(name) {
  if (TEST) { const r = await fetch('/_test/file?n=' + encodeURIComponent(name), { cache: 'no-store' }); if (r.status === 404) return null; if (!r.ok) throw err('net ' + r.status); return { text: await r.text(), etag: r.headers.get('etag') }; }
  const meta = await gfetch(GRAPH + enc(fileOf(name))); if (meta.status === 404) return null; if (!meta.ok) throw err('net ' + meta.status);
  const j = await meta.json(); const url = j['@microsoft.graph.downloadUrl'] || j['@content.downloadUrl'];
  const r = url ? await fetch(url, { cache: 'no-store' }) : await gfetch(GRAPH + enc(fileOf(name)) + ':/content'); if (!r.ok) throw err('net ' + r.status);
  return { text: await r.text(), etag: j.eTag };
}
async function saveExtra(name, text) {
  if (TEST) { const r = await fetch('/_test/file?n=' + encodeURIComponent(name), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: text }); if (!r.ok) throw err('net ' + r.status); return (await r.json()).etag; }
  const r = await gfetch(GRAPH + enc(fileOf(name)) + ':/content', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: text });
  if (!r.ok) throw err('net ' + r.status); return (await r.json()).eTag;
}
// สำเนาเข้ารหัสในเครื่อง (ใช้ดูตอนไม่มีเน็ต — อ่านอย่างเดียว)
const cache = { get: () => { try { return JSON.parse(LS.get('tr-cache') || 'null'); } catch { return null; } }, set: (text, etag) => LS.set('tr-cache', JSON.stringify({ text, etag, at: new Date().toISOString() })) };

window.TRACE_STORE = { TEST, login, handleRedirect, signOut, signedIn, head, load, save, cache, headExtra, loadExtra, saveExtra, configured: TEST || !!C.clientId, file: FILE };
})();
