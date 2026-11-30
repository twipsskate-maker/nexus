/* NEXUS เว็บออนไลน์ v2.2.2 — 🧰 เครื่องมือ
   • รหัสกล้อง ตร.: ไฟล์เข้ารหัสแยก (cams.enc) — ต้องใส่รหัสเว็บซ้ำทุกครั้งก่อนเปิด, รหัสซ่อนจนกว่าจะกด, ปิดหน้าแล้วล้างออกจากหน่วยความจำ
   • เทียบเวลากล้องด้วยภาพ: ถ่ายภาพจอกล้อง → เวลาจริงจากเวลาถ่าย → กรอกเวลาบนจอ → ข้อความรายงาน + ภาพกำกับเวลา (ทำในมือถือ ไม่ส่งไปไหน)
   • เช็กลิสต์บุคคล: ดูความคืบหน้าจากคอม */
(()=>{'use strict';
 const K=()=>window.NEXUS_WEB_K;const $=s=>document.querySelector(s);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let page='',cams=null,camQ='',camG='',shown=new Set();
 const msg=t=>{const m=$('#searchMsg');if(m)m.textContent=t;};
 async function copy(text,label){try{await navigator.clipboard.writeText(text);msg(`✓ คัดลอก${label}แล้ว`);}catch{const a=document.createElement('textarea');a.value=text;document.body.append(a);a.select();try{document.execCommand('copy');msg(`✓ คัดลอก${label}แล้ว`)}catch{msg('คัดลอกไม่สำเร็จ')}a.remove();}}
 // ---------- เวลา ----------
 const pad=n=>String(n).padStart(2,'0');const hms=d=>`${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;
 const thDate=d=>d.toLocaleDateString('th-TH',{day:'numeric',month:'long',year:'numeric'});
 const local=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
 const parse=v=>{const d=new Date(v);return isNaN(d)?null:d};
 function dur(ms){let s=Math.round(Math.abs(ms)/1000);const d=Math.floor(s/86400);s%=86400;const h=Math.floor(s/3600);s%=3600;const m=Math.floor(s/60);s%=60;return [d&&`${d} วัน`,h&&`${h} ชั่วโมง`,m&&`${m} นาที`,(s||(!d&&!h&&!m))&&`${s} วินาที`].filter(Boolean).join(' ');}
 function compareText(label,real,cam){const diff=real-cam;const same=Math.abs(diff)<1000;const camDate=real.toDateString()===cam.toDateString()?'':`วันที่ ${thDate(cam)} `;
  return `จากการตรวจสอบเทียบเวลากล้องวงจรปิด${label?` ${label}`:''} เมื่อวันที่ ${thDate(real)} เวลาจริง ${hms(real)} น. กล้องวงจรปิดแสดง${camDate}เวลา ${hms(cam)} น. `+(same?'เวลาของกล้องวงจรปิดตรงกับเวลาจริง':`เวลาของกล้องวงจรปิด${diff>0?'ช้ากว่า':'เร็วกว่า'}เวลาจริง ${dur(diff)} ดังนั้นเวลาที่ปรากฏในกล้องวงจรปิดดังกล่าวต้อง${diff>0?'บวกเพิ่ม':'หักออก'} ${dur(diff)} จึงจะเป็นเวลาจริง`);}
 function convertText(real,cam,ev){const r=new Date(ev.getTime()+(real-cam));return `เวลาตามกล้องวงจรปิด ${hms(ev)} น. ตรงกับเวลาจริง ${r.toDateString()!==ev.toDateString()?`วันที่ ${thDate(r)} `:''}${hms(r)} น.`;}
 const ts={img:null,url:''};
 const tv=k=>parse($(`[data-tt="${k}"]`)?.value);
 function tUpdate(){const real=tv('real'),cam=tv('cam'),ev=tv('ev'),label=($('[data-tt="label"]')?.value||'').trim();const res=$('#ttRes'),conv=$('#ttConv');if(!res)return;
  if(!real||!cam){res.textContent='กรอกเวลาจริงและเวลาบนจอกล้อง';conv.textContent='';return;}const diff=real-cam;
  res.innerHTML=`<b>${Math.abs(diff)<1000?'✅ ตรงกับเวลาจริง':diff>0?`⏪ กล้องช้ากว่าเวลาจริง ${esc(dur(diff))}`:`⏩ กล้องเร็วกว่าเวลาจริง ${esc(dur(diff))}`}</b><p>${esc(compareText(label,real,cam))}</p>`;conv.textContent=ev?convertText(real,cam,ev):'';}
 async function stamped(){const real=tv('real'),cam=tv('cam');if(!real||!cam)return null;const label=($('[data-tt="label"]')?.value||'').trim();const img=ts.img;
  const W=img?Math.min(1600,img.naturalWidth):1200,H=img?Math.round(img.naturalHeight*W/img.naturalWidth):0,bar=Math.round(W*0.2);const c=document.createElement('canvas');c.width=W;c.height=H+bar;const x=c.getContext('2d');
  x.fillStyle='#0b1d3a';x.fillRect(0,0,W,c.height);if(img)x.drawImage(img,0,0,W,H);const k=W/1200,F='"Sarabun","Leelawadee UI","Tahoma",sans-serif';x.fillStyle='#38bdf8';x.fillRect(0,H,W,6*k);const diff=real-cam;
  const L=[[label||'เทียบเวลากล้องวงจรปิด','#38bdf8',`700 ${30*k}px ${F}`],[`เวลาจริง ${thDate(real)} ${hms(real)} น.   |   เวลาบนจอกล้อง ${hms(cam)} น.`,'#fff',`600 ${32*k}px ${F}`],[Math.abs(diff)<1000?'เวลากล้องตรงกับเวลาจริง':`กล้อง${diff>0?'ช้ากว่า':'เร็วกว่า'}เวลาจริง ${dur(diff)}`,'#fde68a',`700 ${36*k}px ${F}`]];
  let y=H+52*k;for(const [s,col,f] of L){x.fillStyle=col;x.font=f;x.fillText(s,30*k,y,W-60*k);y+=bar/3.4;}
  const b=await new Promise(ok=>c.toBlob(ok,'image/jpeg',0.9));return b?new File([b],`เทียบเวลากล้อง ${label} ${hms(real)}.jpg`.replace(/\s+/g,' ').replace(/[\\/:*?"<>|]/g,' '),{type:'image/jpeg'}):null;}
 function timeHtml(){const now=local(new Date());return `<div class="tl-head"><button type="button" class="back" data-tl="home">← เครื่องมือ</button><b>📷 เทียบเวลากล้อง</b></div>
  <p class="muted">ถ่ายภาพจอกล้อง ระบบใช้เวลาตอนถ่ายเป็นเวลาจริง แล้วกรอกเวลาที่เห็นบนจอกล้อง</p>
  <label class="tt-shot">📷 ถ่ายภาพจอกล้อง / เลือกภาพ<input type="file" accept="image/*" capture="environment" id="ttFile" hidden></label>
  <img id="ttPrev" class="tt-prev" alt="" hidden><small id="ttInfo" class="muted"></small>
  <div class="tt-form"><label>ชื่อกล้อง / จุดติดตั้ง<input data-tt="label" placeholder="เช่น กล้องหน้าร้าน..."></label>
  <label>เวลาจริง (ตอนถ่าย)<input type="datetime-local" step="1" data-tt="real" value="${now}"></label>
  <label>เวลาที่เห็นบนจอกล้อง<input type="datetime-local" step="1" data-tt="cam" value="${now}"></label></div>
  <div id="ttRes" class="tt-res"></div>
  <div class="tt-btns"><button type="button" data-tl="tcopy">📋 คัดลอกข้อความรายงาน</button><button type="button" class="line" data-tl="timg">🖼️ แชร์/บันทึกภาพกำกับเวลา</button></div>
  <div class="tt-form"><label>แปลงเวลาเหตุการณ์ในกล้อง → เวลาจริง<input type="datetime-local" step="1" data-tt="ev" value="${now}"></label></div>
  <div id="ttConv" class="tt-res small"></div><div class="tt-btns"><button type="button" data-tl="tconv">📋 คัดลอกเวลาจริงของเหตุการณ์</button></div>`;}
 // ---------- รหัสกล้อง ----------
 const ck=s=>String(s||'').toLowerCase().replace(/\s+/g,'').replace(/สถานีตำรวจ/g,'').replace(/[.ฯ]/g,'');
 function camsHtml(){
  if(!cams)return `<div class="tl-head"><button type="button" class="back" data-tl="home">← เครื่องมือ</button><b>🔐 รหัสกล้อง ตร.</b></div>
   ${K().meta().cams?`<p class="muted">ข้อมูลนี้เป็นรหัสเข้าระบบจริง ต้องใส่รหัสเว็บอีกครั้งเพื่อเปิด</p><form id="camPwForm" class="unlock-again"><input id="camPw" type="password" autocomplete="current-password" placeholder="รหัสเว็บ" required><button type="submit">เปิดรหัสกล้อง</button></form><p id="camPwMsg" class="msg"></p>`:'<p class="msg">ยังไม่มีข้อมูลรหัสกล้องบนเว็บ — อัปเดตโปรแกรม NEXUS ในคอมแล้วกดอัปเดตเว็บ</p>'}`;
  const q=ck(camQ);const groups=[...new Set(cams.stations.map(s=>s.group))];const list=cams.stations.filter(s=>(!camG||s.group===camG)&&(!q||ck(`${s.station}${s.group}${s.mapLabel}`).includes(q)));
  return `<div class="tl-head"><button type="button" class="back" data-tl="home">← เครื่องมือ</button><b>🔐 รหัสกล้อง ตร.</b><button type="button" class="ghost" data-tl="camlock">🔒 ล็อก</button></div>
   <input type="search" id="camQ" class="cam-q" value="${esc(camQ)}" placeholder="ค้น สน. / สภ. / พื้นที่" autocomplete="off">
   <div class="chips"><button type="button" class="chip ${camG?'':'on'}" data-cg="">ทั้งหมด ${cams.stations.length}</button>${groups.map(g=>`<button type="button" class="chip ${camG===g?'on':''}" data-cg="${esc(g)}">${esc(g)}</button>`).join('')}</div>
   <p class="muted">พบ ${list.length} สถานี · กด 👁 เพื่อดูรหัส</p>
   <div class="cam-list">${list.slice(0,120).map(s=>`<article class="cam" data-cid="${esc(s.id)}"><b>${esc(s.station)}</b><small>${esc(s.group)}</small>
    <div class="cred"><span>อีเมล</span><code>${esc(s.email||'—')}</code><button type="button" data-cc="email" ${s.email?'':'disabled'}>คัดลอก</button></div>
    <div class="cred"><span>รหัส</span><code>${s.password?(shown.has(s.id)?esc(s.password):'••••••••'):'—'}</code><button type="button" class="ghost" data-cshow ${s.password?'':'disabled'}>${shown.has(s.id)?'🙈':'👁'}</button><button type="button" data-cc="password" ${s.password?'':'disabled'}>คัดลอก</button></div>
    ${s.extra&&shown.has(s.id)?`<small>หมายเหตุ: ${esc(s.extra)}</small>`:''}${s.mapUrl?`<a class="cam-map" href="${esc(s.mapUrl)}" target="_blank" rel="noopener noreferrer">🗺️ แผนที่กล้อง ${esc(s.mapLabel)}</a>`:''}</article>`).join('')||'<p class="msg">ไม่พบ</p>'}</div>`;}
 // ---------- เช็กลิสต์ ----------
 function clListHtml(){const list=K().records().filter(r=>Array.isArray(r.cl)&&r.cl.length).map(r=>({r,done:r.cl.filter(x=>x[1]!=='todo').length,n:r.cl.length})).sort((a,b)=>(a.done/a.n)-(b.done/b.n));
  return `<div class="tl-head"><button type="button" class="back" data-tl="home">← เครื่องมือ</button><b>✅ เช็กลิสต์บุคคล</b></div><p class="muted">ความคืบหน้าการตรวจสอบรายบุคคล (แก้ได้ที่ NEXUS ในคอม) — กดชื่อเพื่อเปิดแฟ้ม</p>
   <div class="cl-people">${list.map(x=>`<button type="button" data-clopen="${esc(x.r.id)}"><b>${esc(x.r.s.name)}</b><span class="cl-bar"><i data-w="${Math.round(x.done/x.n*100)}"></i></span><em>${x.done}/${x.n}</em></button>`).join('')||'<p class="msg">ยังไม่มีเช็กลิสต์ (อัปเดตโปรแกรมในคอมก่อน)</p>'}</div>`;}
 function homeHtml(){const m=K().meta();return `<div class="tl-grid">
  <button type="button" data-tl="cams"><span>🔐</span><b>รหัสกล้อง ตร.</b><small>ค้น สน./สภ. · คัดลอกอีเมล/รหัส · แผนที่กล้อง${m.cams?` · ${m.cams} สถานี`:''}</small></button>
  <button type="button" data-tl="time"><span>📷</span><b>เทียบเวลากล้อง</b><small>ถ่ายภาพจอกล้อง กรอกเวลา ได้ข้อความรายงาน + ภาพกำกับเวลา</small></button>
  <button type="button" data-tl="cl"><span>✅</span><b>เช็กลิสต์บุคคล</b><small>ดูความคืบหน้าการตรวจสอบ 14 ข้อ</small></button></div>`;}
 function render(host){host=host||$('#results');if(!host)return;const h=page==='cams'?camsHtml():page==='time'?timeHtml():page==='cl'?clListHtml():homeHtml();host.innerHTML=`<li class="tools-li">${h}</li>`;try{K().bars(host)}catch{}if(page==='time')tUpdate();}
 function go(p){page=p;if(p!=='cams'){cams=null;shown.clear();}render();window.scrollTo(0,0);}
 document.addEventListener('click',async e=>{
  if(!e.target.closest('.tools-li'))return;
  const b=e.target.closest('[data-tl]');
  if(b){e.preventDefault();const k=b.dataset.tl;
   if(['home','cams','time','cl'].includes(k))return go(k);
   if(k==='camlock'){cams=null;shown.clear();return render();}
   const real=tv('real'),cam=tv('cam'),ev=tv('ev'),label=($('[data-tt="label"]')?.value||'').trim();
   if(!real||!cam)return msg('กรอกเวลาจริงและเวลาบนจอกล้องก่อน');
   if(k==='tcopy')return copy(compareText(label,real,cam),'ข้อความรายงาน');
   if(k==='tconv'&&ev)return copy(convertText(real,cam,ev),'เวลาจริง');
   if(k==='timg'){const f=await stamped();if(!f)return;if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f],title:f.name});return;}catch(err){if(err&&err.name==='AbortError')return;}}
    const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;document.body.append(a);a.click();a.remove();msg('✓ บันทึกภาพแล้ว');return;}
   return;}
  const g=e.target.closest('[data-cg]');if(g){e.preventDefault();camG=g.dataset.cg;return render();}
  const o=e.target.closest('[data-clopen]');if(o){e.preventDefault();return K().open(o.dataset.clopen);}
  const card=e.target.closest('[data-cid]');if(card&&cams){const s=cams.stations.find(x=>x.id===card.dataset.cid);if(!s)return;
   const c=e.target.closest('[data-cc]');if(c){e.preventDefault();return copy(s[c.dataset.cc],c.dataset.cc==='email'?'อีเมล':'รหัส');}
   if(e.target.closest('[data-cshow]')){e.preventDefault();shown.has(s.id)?shown.delete(s.id):shown.add(s.id);return render();}}
 });
 document.addEventListener('submit',async e=>{if(e.target.id!=='camPwForm')return;e.preventDefault();const pw=$('#camPw').value;const m=$('#camPwMsg');m.textContent='กำลังตรวจรหัส…';
  if(!await K().verifyPw(pw)){m.textContent='รหัสเว็บไม่ถูกต้อง';return;}
  try{const d=await K().openEnc('cams.enc');cams={stations:Array.isArray(d.stations)?d.stations:[],maps:d.maps||[]};render();}catch{m.textContent='เปิดไฟล์รหัสกล้องไม่สำเร็จ (อาจยังซิงก์ไม่เสร็จ)';}});
 document.addEventListener('input',e=>{if(e.target.id==='camQ'){camQ=e.target.value;const pos=e.target.selectionStart;render();const n=$('#camQ');if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch{}}return;}if(e.target.closest('[data-tt]'))tUpdate();});
 document.addEventListener('change',async e=>{if(e.target.id!=='ttFile')return;const f=e.target.files&&e.target.files[0];if(!f)return;
  if(ts.url)URL.revokeObjectURL(ts.url);ts.url=URL.createObjectURL(f);const img=new Image();img.src=ts.url;try{await img.decode()}catch{}ts.img=img;const p=$('#ttPrev');p.src=ts.url;p.hidden=false;
  const when=new Date(Math.abs(Date.now()-f.lastModified)<5*60*1000?Date.now():f.lastModified||Date.now());for(const k of ['real','cam','ev'])$(`[data-tt="${k}"]`).value=local(when);
  $('#ttInfo').textContent=`เวลาจริงจากเวลาถ่ายภาพ: ${thDate(when)} ${hms(when)} น. — แก้ได้ถ้าไม่ตรง`;$('[data-tt="cam"]').focus();tUpdate();});
 // ออกจากหน้าเครื่องมือ = ล้างรหัสกล้องออกจากหน่วยความจำ
 document.addEventListener('click',e=>{const k=e.target.closest('[data-kind]');if(k&&k.dataset.kind!=='tools'){cams=null;shown.clear();page='';}},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&cams){cams=null;shown.clear();if(page==='cams')render();}});
 window.NEXUS_TOOLS={render,go,compareText,convertText,state:()=>({page,camsOpen:!!cams,cams:cams?cams.stations.length:0})};
})();
