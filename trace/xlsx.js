/* NEXUS TRACE — อ่านไฟล์รหัสกล้อง ตร. (Excel .xlsx / .txt) ในเบราว์เซอร์
   ตัวอ่านหลักของกล้อง ตร. (NEXUS เลิกใช้ตัวอ่านนี้แล้วตั้งแต่ R29) — รองรับเซลล์ผสาน (สถานีเดียวหลายบัญชี) · ไฟล์ไม่ถูกส่งไปไหน อ่านในเครื่องแล้วเข้ารหัสลงตู้ข้อมูล */
(() => {
'use strict';
async function inflateRaw(bytes) { const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); }
async function unzip(buf, want = /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/.+\.xml)$/) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw Error('not a zip');
  const n = v.getUint16(eocd + 10, true); let p = v.getUint32(eocd + 16, true); const out = {}; const td = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw Error('bad zip');
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
    const name = td.decode(buf.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    const lnl = v.getUint16(lo + 26, true), lxl = v.getUint16(lo + 28, true), start = lo + 30 + lnl + lxl, data = buf.subarray(start, start + csize);
    if (!want.test(name)) continue;
    out[name] = method === 0 ? data : method === 8 ? await inflateRaw(data) : null;
  }
  return out;
}
const dec = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
const textOf = x => dec((x.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g) || []).map(t => t.replace(/^<t[^>]*>|<\/t>$/g, '')).join(''));
const colNum = r => { let n = 0; for (const ch of r.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
async function readXlsx(bytes) {
  const z = await unzip(bytes), td = new TextDecoder(), S = k => z[k] ? td.decode(z[k]) : '';
  const shared = (S('xl/sharedStrings.xml').match(/<si>[\s\S]*?<\/si>/g) || []).map(textOf);
  const rels = {}; for (const m of S('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)) { const id = (m[0].match(/Id="([^"]+)"/) || [])[1], t = (m[0].match(/Target="([^"]+)"/) || [])[1]; if (id && t) rels[id] = t.replace(/^\/?xl\//, '').replace(/^\//, ''); }
  const sheets = [];
  for (const m of S('xl/workbook.xml').matchAll(/<sheet\b[^>]*>/g)) {
    const name = dec((m[0].match(/name="([^"]*)"/) || [])[1] || ''), rid = (m[0].match(/r:id="([^"]+)"/) || [])[1];
    const xml = S('xl/' + (rels[rid] || '')); const rows = [];
    for (const r of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const ri = +((r[0].match(/\br="(\d+)"/) || [])[1] || rows.length + 1) - 1; const row = [];
      for (const c of (r[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = (c[1].match(/\br="([A-Z]+\d+)"/) || [])[1]; const t = (c[1].match(/\bt="([^"]+)"/) || [])[1]; const body = c[2] || '';
        let v = ''; if (t === 's') v = shared[+((body.match(/<v>([\s\S]*?)<\/v>/) || [])[1])] || ''; else if (t === 'inlineStr') v = textOf(body); else v = dec((body.match(/<v>([\s\S]*?)<\/v>/) || [])[1] || '');
        if (ref) row[colNum(ref)] = String(v).trim();
      }
      rows[ri] = row;
    }
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    sheets.push({ name, rows });
  }
  return sheets;
}
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
function stationsFromSheet(sh) {
  const out = []; const R = sh.rows; const group = sh.name.replace(/^รหัสกล้อง\s*/, ''); const blocks = [];
  const HDR = /^(สถานีตำรวจ|สถานี|สภ\.?|สน\.?)$/;
  for (let i = 0; i < R.length; i++) for (let j = 1; j < (R[i] || []).length; j++) if (HDR.test(clean(R[i][j])) && /ลำดับ/.test(R[i][j - 1] || '')) blocks.push({ row: i, col: j });
  for (const b of blocks) {
    let g = group; for (let k = b.row - 1; k >= Math.max(0, b.row - 3); k--) { const t = [R[k][b.col - 1], R[k][b.col], R[k][b.col + 1]].filter(Boolean).join(' '); if (t && !EMAIL.test(t)) { g = clean(t); break; } }
    const hdr = R[b.row]; const cols = []; for (let j = b.col + 1; j < b.col + 6 && j < hdr.length + 4; j++) { const h = clean(hdr[j]); if ((HDR.test(h) || /ลำดับ/.test(h)) && j > b.col) break; cols.push({ j, h }); }
    let last = '', extraN = 0;
    for (let i = b.row + 1; i < R.length; i++) {
      let st = clean(R[i][b.col]);
      const vals = cols.map(c => clean(R[i][c.j])); const ev = vals.find(v => EMAIL.test(v)) || '';
      const email = ev ? ev.match(EMAIL)[0] : '', left = ev ? clean(ev.replace(email, '')) : ''; // เซลล์อีเมลที่มีคำอื่นติดมา → เอาเฉพาะอีเมล คำที่เหลือไปหมายเหตุ
      if (!st) {
        // ช่องชื่อว่างแต่มีอีเมล = เซลล์ผสาน (สถานีเดียวมีหลายบัญชี เช่น สน.ทองหล่อ) → บัญชีเพิ่มของสถานีบรรทัดก่อน
        if (email && last) { extraN++; st = `${last} (บัญชีที่ ${extraN + 1})`; }
        else { const nx = clean(R[i + 1]?.[b.col]); if (HDR.test(nx) || !nx) break; continue; }
      } else { if (HDR.test(st)) break; last = st; extraN = 0; }
      const others = vals.filter(v => v && v !== ev);
      out.push({ group: g, station: st, email, password: others[0] || '', extra: [...others.slice(1), left].filter(Boolean).join(' ') });
    }
  }
  return out;
}
const THAI = /^[฀-๿.()\-ฯ]+$/;
function stationsFromLines(lines, group) {
  const out = []; const blocks = []; let cur = [];
  for (const raw of lines) { const s = clean(raw); if (!s) { if (cur.length) blocks.push(cur); cur = []; continue; } cur.push(s); }
  if (cur.length) blocks.push(cur);
  for (const b of blocks) {
    const toks = b.join(' \n ').split(/\s+/).filter(t => t && t !== '\n');
    const email = toks.find(t => EMAIL.test(t)); if (!email) continue;
    const name = toks.filter(t => THAI.test(t) && !/^(ตร\.?|อีเมล|รหัส(ผ่าน)?|สถานีตำรวจ)$/.test(t)).join(' ').replace(/^(สภ\.|สน\.)\s+/, '$1');
    const rest = toks.filter(t => t !== email && !THAI.test(t) && !/^(e-?mail|pass(word)?|pw|user|id)[:：]?$/i.test(t) && !/^\d{1,3}[.)]$/.test(t));
    out.push({ group, station: name || group, email, password: rest[0] || '', extra: rest.slice(1).join(' ') });
  }
  return out;
}
// files: [{name, bytes(Uint8Array)}] → {files, maps, stations}
async function readCameraFiles(files) {
  const maps = [], stations = [], used = [];
  for (const f of files.filter(f => /\.xlsx$/i.test(f.name))) {
    used.push(f.name);
    for (const sh of await readXlsx(f.bytes)) {
      const urls = sh.rows.flatMap((r, i) => r.map((v, j) => /^https?:\/\//i.test(v || '') ? { i, j, v } : null).filter(Boolean));
      if (urls.length && !/รหัส/.test(sh.name)) { let area = ''; for (const u of urls) { const r = sh.rows[u.i]; const label = clean(r.slice(0, u.j).filter(Boolean).slice(-1)[0] || ''); const a = clean(r[0] && r[0] !== label ? r[0] : ''); if (a) area = a; maps.push({ area: area || '', label, url: u.v }); } continue; }
      let list = stationsFromSheet(sh);
      if (!list.length) { const lines = sh.rows.map(r => r.filter(Boolean).join(' ')); list = stationsFromLines(lines, sh.name.replace(/^รหัสกล้อง\s*/, '')); }
      for (const s of list) stations.push({ ...s, sheet: sh.name });
    }
  }
  for (const f of files.filter(f => /\.txt$/i.test(f.name))) {
    const txt = new TextDecoder().decode(f.bytes).replace(/^﻿/, ''); if (!txt.trim()) continue; used.push(f.name);
    for (const s of stationsFromLines(txt.split(/\r?\n/), f.name.replace(/\.txt$/i, ''))) stations.push({ ...s, sheet: f.name });
  }
  const key = s => String(s || '').replace(/\s+/g, '').replace(/^รหัสกล้อง/, '').replace(/^ตร\./, '');
  const mapFor = g => { const k = key(g); return maps.find(m => key(m.label) === k) || maps.find(m => k && key(m.label).includes(k)) || maps.find(m => k && k.includes(key(m.label).replace(/^ภ\.จว\./, ''))) || null; };
  stations.forEach(s => { s.station = s.station || s.group; const m = mapFor(s.group); s.mapUrl = m ? m.url : ''; s.mapLabel = m ? m.label : ''; });
  return { files: used, maps, stations };
}
window.TRACE_XLSX = { readCameraFiles, readXlsx, stationsFromLines, stationsFromSheet, unzip };
})();
