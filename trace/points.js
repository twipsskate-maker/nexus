/* TRACE — จุดติดตั้งกล้อง ตร. (จากไฟล์แผนที่ .kmz / .kml ของ My Maps)
   อ่านไฟล์ในเครื่อง → เก็บเข้ารหัสเป็นไฟล์แยก OneDrive\NEXUS-TRACE\trace-points.json (ตู้หลักไม่โตตาม)
   + สำเนาเข้ารหัสในเครื่อง (IndexedDB) ใช้ได้ตอนไม่มีอินเทอร์เน็ต
   ใช้: หากล้องใกล้จุดเกิดเหตุ (รัศมี) / ค้นจากชื่อจุด รหัสกล้อง สน. */
(() => {
'use strict';
const FILE = 'trace-points.json', TAG = 'points';
// ---------- อ่าน KML ----------
const dec = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&').trim();
const clean = s => dec(s).replace(/\s+/g, ' ').trim();
const fixNum = v => { const s = clean(v); if (/^\d(\.\d+)?E\d+$/i.test(s)) return Number(s).toFixed(0); if (/^\d+\.0$/.test(s)) return s.slice(0, -2); return s; };
const isNum = s => /^[\d.]+$/.test(String(s || '').trim());
const unitOf = doc => { const d = String(doc); let m = d.match(/บก\.น\.\s*(\d+)/); if (m) return 'บก.น.' + m[1]; m = d.match(/ภ\.จว\.\s*([ก-๙]+)/); if (m) return 'ภ.จว.' + m[1]; if (/LPR/i.test(d)) return 'LPR'; if (/SMPK/i.test(d)) return 'SMPK สมุทรปราการ'; return d.replace(/^กล้อง\s*ตร\.\s*/, '').trim() || 'ไม่ระบุหน่วย'; };
const sourceOf = doc => /โครงการ/.test(doc) ? 'โครงการ 1-2' : /LPR/i.test(doc) ? 'LPR' : /SMPK/i.test(doc) ? 'SMPK' : 'กล้อง ตร.';
function stationOf(d, folder, unit) {
  const fix = s => { s = clean(s); if (!s) return ''; if (/^(สน|สภ)\./.test(s)) return s; if (/^ภ\.จว\./.test(unit)) return 'สภ.' + s; return s; };
  const note = clean(d['หมายเหตุ']); if (/^(สน|สภ)\./.test(note)) return note;
  if (d['สภ.']) return fix(d['สภ.']);
  if (d.station) return fix(d.station);
  if (/^(สน|สภ)\./.test(folder)) return folder;
  if (d.Area) return clean(d.Area);
  return '';
}
function statusOf(d) {
  const has = k => { const v = clean(d[k]); return v && v !== '-' && v !== '0' && v !== '0.0'; };
  const s = [];
  for (const n of [1, 2]) { if (has(`กล้องตัวที่${n}ดูไม่ได้`)) s.push(`ตัวที่ ${n} ดูไม่ได้`); }
  if (has('สูญหาย')) s.push('สูญหาย'); if (has('เสีย(แจ้งซ่อม)')) s.push('เสีย (แจ้งซ่อม)'); if (has('ถูกทุบทำลาย') || has('ถูกทุบทำล้าย')) s.push('ถูกทุบทำลาย'); if (has('ยังไม่ติดตั้ง')) s.push('ยังไม่ติดตั้ง');
  if (s.length) return { st: s.join(', '), bad: true };
  if (has('ปกติ') || has('กล้องตัวที่1ดูได้')) return { st: 'ใช้งานได้', bad: false };
  return { st: '', bad: false };
}
function parseKml(xml, fileName) {
  const doc = clean((xml.match(/<Document[^>]*>\s*<name>([\s\S]*?)<\/name>/) || [])[1] || String(fileName || '').replace(/\.km[lz]$/i, ''));
  const unit = unitOf(doc), source = sourceOf(doc), layer = doc.replace(/^สำเนาของ\s*/, '').replace(/\s+Full$/i, '').replace(/^กล้อง\s*ตร\.\s*/, 'กล้อง ตร. ').trim(); // ชื่อชั้นเดียวกันแม้ชื่อไฟล์ต่างกัน → นำเข้าซ้ำไม่ซ้อน
  const marks = []; // ไล่ตำแหน่ง Folder เพื่อรู้ว่าจุดอยู่ในโฟลเดอร์ (สน.) ไหน
  const folders = [...xml.matchAll(/<Folder[^>]*>\s*<name>([\s\S]*?)<\/name>/g)].map(m => ({ at: m.index, name: clean(m[1]) }));
  for (const m of xml.matchAll(/<Placemark[^>]*>([\s\S]*?)<\/Placemark>/g)) {
    const body = m[1]; const c = (body.match(/<coordinates>\s*([-\d.]+)\s*,\s*([-\d.]+)/) || []); const lng = +c[1], lat = +c[2];
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !lat || !lng) continue;
    let folder = ''; for (const f of folders) { if (f.at < m.index) folder = f.name; else break; }
    const d = {}; for (const x of body.matchAll(/<Data name="([^"]*)">\s*<value>([\s\S]*?)<\/value>/g)) d[dec(x[1])] = dec(x[2]);
    if (!Object.keys(d).length) { const desc = dec((body.match(/<description>([\s\S]*?)<\/description>/) || [])[1]); for (const line of desc.split(/<br\s*\/?>|\n/)) { const i = line.indexOf(':'); if (i > 0) d[line.slice(0, i).trim()] = line.slice(i + 1).trim(); } }
    const name = clean((body.match(/<name>([\s\S]*?)<\/name>/) || [])[1]);
    const placeKey = ['ชื่อจุดติดตั้ง', 'จุดติดตั้ง', 'ชื่อจุด', 'checkpoint'].find(k => d[k] && !isNum(d[k]));
    const place = placeKey ? clean(d[placeKey]) : name;
    const ids = [];
    for (const [k, v] of Object.entries(d)) if (/^(ID กล้อง|QR|ชื่อกล้องตัวที่|ID Site)/i.test(k) && clean(v) && clean(v) !== '-') ids.push(fixNum(v));
    if (/^[A-Z]{1,4}\d{3,}$/.test(name)) ids.unshift(name); // รหัสจุด เช่น CB0001
    if (source === 'LPR' && name && name !== place) ids.push(name);
    const type = clean(d['(PTZ / Bullt)']).replace(/^bul+e?t?$/i, 'Bullet').replace(/^ptz$/i, 'PTZ') || (source === 'LPR' ? 'LPR' : [d['FIX Camera'] && 'FIX', d['LPR Camera'] && 'LPR'].filter(Boolean).join(' + '));
    const { st, bad } = statusOf(d);
    const p = { lat: +lat.toFixed(6), lng: +lng.toFixed(6), place, station: stationOf(d, folder, unit), unit, source, layer, ids: [...new Set(ids)].slice(0, 6) };
    if (type) p.type = type; if (st) p.st = st; if (bad) p.bad = 1;
    const tel = clean(d['เบอร์'] || d['เบอร์โทร']); if (tel && tel !== '-') p.tel = fixNum(tel);
    const off = clean(d['ชื่อเจ้าหน้าที่รับผิดชอบ']); if (off) p.officer = off;
    const where = [d.sub_district, d.district, d.province].map(clean).filter(Boolean).join(' '); if (where) p.where = where;
    const proj = clean(d['(1 หรือ2 )']); if (proj) p.proj = proj;
    marks.push(p);
  }
  return { layer, unit, source, points: marks };
}
// files: [{name, bytes}] → [{layer, unit, source, points, file}]
async function readFiles(files) {
  const out = [];
  for (const f of files) {
    if (/\.kml$/i.test(f.name)) out.push({ ...parseKml(new TextDecoder().decode(f.bytes), f.name), file: f.name });
    else if (/\.kmz$/i.test(f.name)) {
      const z = await window.TRACE_XLSX.unzip(f.bytes, /\.kml$/i); const k = Object.keys(z).find(n => z[n]);
      if (k) out.push({ ...parseKml(new TextDecoder().decode(z[k]), f.name), file: f.name });
    }
  }
  const by = new Map(); for (const l of out) if (l.points.length) by.set(l.layer, l); // แผนที่ชื่อซ้ำในชุดที่เลือก → ใช้ไฟล์หลังสุด
  return [...by.values()];
}
// ---------- ระยะ / ค้น ----------
const R = 6371008.8, rad = d => d * Math.PI / 180;
function dist(a, b) { const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng); const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.min(1, Math.sqrt(h))); }
function coords(s) {
  s = String(s || '').trim(); try { s = decodeURIComponent(s); } catch {}
  const m = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || s.match(/[?&](?:q|query|ll|destination|center)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || s.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  return m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180 && (+m[1] || +m[2]) ? { lat: +m[1], lng: +m[2] } : null;
}
// จุดซ้ำพิกัดเดียวกันในชั้นเดียวกัน (โครงการ 1-2 แยก 1 กล้อง = 1 หมุด) → รวมเป็นจุดเดียว
function groupSame(list) {
  const g = new Map();
  for (const p of list) { const k = p.layer + '|' + p.lat.toFixed(5) + ',' + p.lng.toFixed(5); const x = g.get(k); if (!x) g.set(k, { ...p, ids: [...p.ids], n: 1 }); else { x.n++; for (const i of p.ids) if (!x.ids.includes(i)) x.ids.push(i); if (p.bad) { x.bad = 1; x.st = [x.st, p.st].filter(Boolean).join(', '); } } }
  return [...g.values()];
}
function nearest(all, at, radius, limit = 60) {
  const box = radius / 111000 * 1.5, out = [];
  for (const p of all) { if (Math.abs(p.lat - at.lat) > box || Math.abs(p.lng - at.lng) > box * 1.1) continue; const m = dist(at, p); if (m <= radius) out.push({ ...p, m }); }
  return groupSame(out).sort((a, b) => a.m - b.m).slice(0, limit);
}
const nk = s => String(s || '').toLowerCase().replace(/[\s.\-_/]/g, '');
function search(all, q, limit = 80) {
  const k = nk(q); if (k.length < 2) return [];
  const out = []; for (const p of all) { if (nk(`${p.place} ${p.station} ${p.unit} ${p.ids.join(' ')} ${p.where || ''}`).includes(k)) { out.push(p); if (out.length > limit * 3) break; } }
  return groupSame(out).slice(0, limit);
}
// ---------- เก็บ / โหลด ----------
const IDB = { db: null,
  open() { return this.db || (this.db = new Promise((ok, no) => { const r = indexedDB.open('trace-points', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
  async get(k) { const db = await this.open(); return new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  async set(k, v) { const db = await this.open(); return new Promise((ok, no) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); },
  async del(k) { const db = await this.open(); return new Promise(ok => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = () => ok(); t.onerror = () => ok(); }); } };
const S = { layers: [], all: [], state: 'idle', err: '', savedAt: '', loading: null };
function setLayers(layers) { S.layers = layers || []; S.all = S.layers.flatMap(l => l.points); }
// โหลด: ใช้สำเนาในเครื่องถ้าตรงกับบน OneDrive ไม่งั้นดาวน์โหลดใหม่ · ไม่มีอินเทอร์เน็ต → ใช้สำเนาในเครื่อง
async function ensure(V, force) {
  if (S.loading) return S.loading;
  if (S.state === 'ready' && !force) return;
  S.loading = (async () => {
    S.state = 'loading'; const ST = window.TRACE_STORE;
    let cached = null; try { cached = await IDB.get('blob'); } catch {}
    if (cached && cached.vid !== V.id) cached = null;
    let remoteTag; try { remoteTag = await ST.headExtra(FILE); } catch { remoteTag = undefined; }
    try {
      let text, etag;
      if (remoteTag === null) { setLayers([]); S.state = 'ready'; S.savedAt = ''; if (cached) await IDB.del('blob'); return; }
      if (cached && (remoteTag === undefined || remoteTag === cached.etag)) { text = cached.text; etag = cached.etag; }
      else { const r = await ST.loadExtra(FILE); if (!r) { setLayers([]); S.state = 'ready'; return; } text = r.text; etag = r.etag; try { await IDB.set('blob', { text, etag, vid: V.id }); } catch {} }
      const o = await V.openExtra(text, TAG); setLayers(o.data.layers); S.savedAt = o.savedAt || ''; S.state = 'ready'; S.offline = remoteTag === undefined;
    } catch (e) { S.state = 'error'; S.err = e.message || String(e); }
  })();
  try { await S.loading; } finally { S.loading = null; }
}
async function persist(V) {
  const text = await V.sealExtra({ v: 1, layers: S.layers }, TAG);
  const etag = await window.TRACE_STORE.saveExtra(FILE, text);
  try { await IDB.set('blob', { text, etag, vid: V.id }); } catch {}
  S.savedAt = new Date().toISOString();
}
// นำเข้า: ชั้นที่ชื่อเดียวกัน แทนของเดิม (ไฟล์ใหม่กว่า) ชั้นอื่นคงไว้
async function importLayers(V, layers) {
  await ensure(V); if (S.state !== 'ready') throw Error('load');
  const keep = S.layers.filter(l => !layers.some(n => n.layer === l.layer));
  setLayers([...keep, ...layers.map(l => ({ layer: l.layer, unit: l.unit, source: l.source, file: l.file, at: new Date().toISOString(), points: l.points }))]);
  await persist(V);
}
async function removeLayer(V, layer) { await ensure(V); setLayers(S.layers.filter(l => l.layer !== layer)); await persist(V); }
function clearMem() { setLayers([]); S.state = 'idle'; } // ล็อกโปรแกรม → ล้างข้อมูลที่ถอดรหัสแล้วออกจากหน่วยความจำ
function forgetLocal() { clearMem(); return IDB.del('blob').catch(() => {}); }
window.TRACE_POINTS = { S, parseKml, readFiles, nearest, search, coords, dist, ensure, importLayers, removeLayer, forgetLocal, clearMem, groupSame, unitOf };
})();
