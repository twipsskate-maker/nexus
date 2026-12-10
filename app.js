/* NEXUS ออนไลน์ — ข้อมูลเข้ารหัสใน OneDrive ของเจ้าของ
   ล็อกอิน Microsoft (OAuth2 PKCE, สิทธิ์ Files.ReadWrite) → ดาวน์โหลด key.json/index.enc → ถอดรหัสในเครื่องด้วยรหัสเว็บ (PBKDF2 + AES-GCM)
   v2.1.8: แสดงเฉพาะ เป้าหมาย/กำลังติดตาม/สิ้นสุด • รูปบุคคล • แก้สถานะ/เช็กหมาย/การติดตาม (เข้ารหัสแล้ววางไว้ที่ NEXUS-web/inbox ให้คอมรับไปบันทึก)
   • ส่งต่อ LINE เลือกได้ ข้อความ หรือ ภาพเป้า
   ไม่มีสคริปต์ภายนอก ไม่ส่งข้อมูลไปที่อื่นนอกจาก Microsoft login/Graph/OneDrive */
(()=>{'use strict';
 const C=window.NEXUS_WEB_CONFIG||{};
 const $=s=>document.querySelector(s);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const SEC=['setup','signin','unlock','search','detail','viewer'];
 const show=id=>{for(const s of SEC)$('#'+s).hidden=s!==id;if(id!=='viewer'){$('#viewerBody').innerHTML='';repClear();}$('#lock').hidden=!['search','detail','viewer'].includes(id);if(id==='unlock')pkUi();closeSheet();};
 const REDIRECT=location.origin+location.pathname;
 const local=(()=>{const p=new URLSearchParams(location.search).get('local');return p&&/^(127\.0\.0\.1|localhost)$/.test(location.hostname)?p.replace(/\/?$/,'/'):'';})(); // โหมดทดสอบในเครื่องเท่านั้น
 const SS={get:k=>{try{return sessionStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{sessionStorage.setItem(k,v)}catch{}},del:k=>{try{sessionStorage.removeItem(k)}catch{}}};
 const LS={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}},del:k=>{try{localStorage.removeItem(k)}catch{}}};
 const b64u=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const b64d=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 const AUTH=`https://login.microsoftonline.com/${encodeURIComponent(C.authority||'consumers')}/oauth2/v2.0`;
 const SCOPE='Files.ReadWrite offline_access openid';
 const GRAPH='https://graph.microsoft.com/v1.0/me/drive/root:/';
 const DEFAULT_SHOW=['เป้าหมาย','กำลังติดตาม','สิ้นสุด'];
 const CARD_FILE='nexus-card-v218';
 const REPORT_FILE='nexus-report-v237'; // R37: สรุปแฟ้ม A4 / แบบนำเสนอ (สร้างในคอมด้วยโค้ดเดียวกับหน้าสรุปเต็ม)

 // ---------- Microsoft login (PKCE) ----------
 async function login(){
  const ver=b64u(crypto.getRandomValues(new Uint8Array(48)));const st=b64u(crypto.getRandomValues(new Uint8Array(16)));
  const ch=b64u(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ver)));SS.set('nx-pkce',ver);SS.set('nx-state',st);
  location.assign(`${AUTH}/authorize?`+new URLSearchParams({client_id:C.clientId,response_type:'code',redirect_uri:REDIRECT,scope:SCOPE,code_challenge:ch,code_challenge_method:'S256',state:st,prompt:'select_account'}));
 }
 async function tokenRequest(params){
  const r=await fetch(`${AUTH}/token`,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:C.clientId,scope:SCOPE,...params})});
  const d=await r.json().catch(()=>({}));if(!r.ok||!d.access_token)throw Error(d.error_description||d.error||'token');
  SS.set('nx-at',d.access_token);SS.set('nx-exp',String(Date.now()+(d.expires_in-120)*1000));LS.set('nx-scope',SCOPE);if(d.refresh_token){LS.set('nx-rt',d.refresh_token);LS.set('nx-rt-at',String(Date.now()));}
  return d.access_token;
 }
 async function handleRedirect(){
  const p=new URLSearchParams(location.search);if(!p.get('code')&&!p.get('error'))return false;
  history.replaceState(null,'',REDIRECT);
  if(p.get('error')){$('#signinMsg').textContent='เข้าสู่ระบบไม่สำเร็จ: '+(p.get('error_description')||p.get('error'));return false;}
  if(p.get('state')!==SS.get('nx-state')){$('#signinMsg').textContent='เข้าสู่ระบบไม่สำเร็จ (state)';return false;}
  await tokenRequest({grant_type:'authorization_code',code:p.get('code'),redirect_uri:REDIRECT,code_verifier:SS.get('nx-pkce')||''});SS.del('nx-pkce');SS.del('nx-state');return true;
 }
 async function accessToken(){
  // รุ่นก่อนขอสิทธิ์อ่านอย่างเดียว — ต้องล็อกอินใหม่ 1 ครั้งเพื่อให้แก้ข้อมูลได้
  if(LS.get('nx-scope')!==SCOPE){SS.del('nx-at');LS.del('nx-rt');return null;}
  const at=SS.get('nx-at'),exp=+(SS.get('nx-exp')||0);if(at&&exp>Date.now())return at;
  const rt=LS.get('nx-rt');if(rt){try{return await tokenRequest({grant_type:'refresh_token',refresh_token:rt})}catch{LS.del('nx-rt');}}
  return null;
 }
 const graphPath=rel=>`${C.folder||'NEXUS-web'}/${rel}`.split('/').map(encodeURIComponent).join('/');
 // ---------- อ่าน/เขียนไฟล์ OneDrive ----------
 async function getFile(rel){
  if(local){const r=await fetch(local+rel,{cache:'no-store'});if(!r.ok)throw Object.assign(Error('missing'),{status:r.status});return new Uint8Array(await r.arrayBuffer());}
  const at=await accessToken();if(!at)throw Object.assign(Error('login'),{status:401});
  const path=graphPath(rel);
  // OneDrive ส่วนตัว: ถ้าใส่ $select จะไม่ส่ง downloadUrl มา จึงขอแบบเต็ม
  const meta=await fetch(GRAPH+path,{headers:{authorization:'Bearer '+at}});
  if(meta.status===401){SS.del('nx-at');throw Object.assign(Error('login'),{status:401});}
  if(!meta.ok)throw Object.assign(Error('missing'),{status:meta.status});
  const j=await meta.json();const url=j['@microsoft.graph.downloadUrl']||j['@content.downloadUrl'];
  const r=url?await fetch(url,{cache:'no-store'}):await fetch(GRAPH+path+':/content',{headers:{authorization:'Bearer '+at}});
  if(!r.ok)throw Object.assign(Error('download '+r.status),{status:r.status===404?404:0});return new Uint8Array(await r.arrayBuffer());
 }
 const localInbox=[]; // โหมดทดสอบ: เก็บไฟล์ที่จะส่งไว้ในหน่วยความจำ
 async function putInbox(name,bytes){
  if(local){let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+16384));localInbox.push({name,b64:btoa(s)});return;}
  const at=await accessToken();if(!at)throw Object.assign(Error('login'),{status:401});
  const r=await fetch(GRAPH+graphPath('inbox/'+name)+':/content',{method:'PUT',headers:{authorization:'Bearer '+at,'content-type':'application/octet-stream'},body:bytes});
  if(r.status===401||r.status===403){throw Object.assign(Error('write'),{status:401});}
  if(!r.ok)throw Error('upload '+r.status);
 }
 async function listInbox(){
  if(local)return localInbox.map(x=>({name:x.name,bytes:b64d(x.b64)}));
  const at=await accessToken();if(!at)return [];
  const r=await fetch(GRAPH+graphPath('inbox')+':/children?$top=200',{headers:{authorization:'Bearer '+at}});if(!r.ok)return [];
  const out=[];for(const it of ((await r.json()).value||[]).filter(x=>x.file&&/\.enc$/.test(x.name)).slice(0,100)){
   try{const u=it['@microsoft.graph.downloadUrl'];const d=u?await fetch(u,{cache:'no-store'}):await fetch(GRAPH+graphPath('inbox/'+it.name)+':/content',{headers:{authorization:'Bearer '+at}});if(d.ok)out.push({name:it.name,bytes:new Uint8Array(await d.arrayBuffer())});}catch{}
  }
  return out;
 }
 // ---------- ถอด/เข้ารหัส ----------
 let dek=null,index=null;
 const importDek=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
 async function aesOpen(key,blob){return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:blob.slice(0,12)},key,blob.slice(12)));}
 async function aesSeal(key,plain){const iv=crypto.getRandomValues(new Uint8Array(12));const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain));const out=new Uint8Array(12+ct.length);out.set(iv);out.set(ct,12);return out;}
 async function gunzip(bytes){const ds=new DecompressionStream('gzip');return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer());}
 async function unlock(pw){
  const k=JSON.parse(new TextDecoder().decode(await getFile('key.json')));
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  const kek=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:b64d(k.salt),iterations:k.iter},base,{name:'AES-GCM',length:256},false,['decrypt']);
  const raw=await aesOpen(kek,b64d(k.blob));dek=await importDek(raw);
  SS.set('nx-dek',btoa(String.fromCharCode(...raw)));
 }
 const showList=()=>(index&&index.meta&&Array.isArray(index.meta.show)&&index.meta.show.length?index.meta.show:DEFAULT_SHOW);
 async function loadIndex(){const blob=await getFile('index.enc');index=JSON.parse(new TextDecoder().decode(await gunzip(await aesOpen(dek,blob))));
  index.meta=index.meta||{};const sh=showList();index.records=(index.records||[]).filter(r=>sh.includes(r.s&&r.s.status));
  $('#stamp').textContent='ข้อมูล ณ '+new Date(index.at).toLocaleString('th-TH',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'});
  try{await loadPending();}catch{}}
 async function restoreDek(){if(SS.get('nx-dek-k')&&pkGet()&&pkGet().mode==='key'){try{const k=await pkIdb('get');if(k){dek=k;return true;}}catch{}}const s=SS.get('nx-dek');if(!s)return false;try{dek=await importDek(b64d(s));return true}catch{return false}}
 const fileCache=new Map();
 async function fileBlob(f){const bytes=await aesOpen(dek,await getFile('f/'+f.fid+'.enc'));return new Blob([bytes],{type:f.type||'application/octet-stream'});}
 async function fileUrl(f){if(fileCache.has(f.fid))return fileCache.get(f.fid);const u=URL.createObjectURL(await fileBlob(f));fileCache.set(f.fid,u);return u;}

 // ---------- การแก้ที่รอคอมรับ (overlay) ----------
 const FIELDS=['work','wanted','end','latestActionDate','latestAction','expectedProvince','expectedAddress'];
 function overlay(r,set,pending,extra){
  r.e=r.e||{};for(const k of FIELDS)if(k in set)r.e[k]=set[k];
  if(Array.isArray(r.cl))for(const x of r.cl)if(Array.isArray(x)&&x[3]&&('cl:'+x[3]) in set)x[1]=set['cl:'+x[3]];
  if('work' in set&&set.work)r.s.status=set.work;if('wanted' in set&&set.wanted)r.s.wanted=set.wanted;
  if('expectedProvince' in set)r.s.province=set.expectedProvince||r.s.province;
  if('latestAction' in set)r.s.tracking=set.latestAction;if('latestActionDate' in set)r.s.trackingDate=set.latestActionDate;
  if(pending)r.pend=(r.pend||0)+1;
 }
 // R38: เป้าหมายค้น — ค่าที่มือถือส่งไปแล้ว แสดงทันที (ติดป้ายรอเข้าคอม)
 const TG_FIELDS=['status','latestNote','watch'];
 const tgMode=s=>s==='ค้นแล้ว'?'หมายค้นที่ทำเสร็จแล้ว':s==='ยุติเป้า'?'สิ้นสุด':'เป้าหมายสืบสวน';
 function overlayT(r,set,extra){
  r.e={...(r.e||{})};for(const k of TG_FIELDS)if(k in set)r.e[k]=set[k];
  if(set.status){r.status=set.status;r.mode=tgMode(set.status);}if('latestNote' in set)r.latest=set.latestNote;
  if('watch' in set){const n=+r.wn>=0?+r.wn:(r.watch||[]).length;r.watch=(r.watch||[]).slice(0,n).concat(String(set.watch||'').split(/\n+/).map(x=>x.trim()).filter(Boolean));}
  const a=extra&&extra.addEvidence;if(a&&a.text)r.ev=[{d:a.date||'',ty:a.type||'',s:[a.source,'(มือถือ)'].filter(Boolean).join(' '),x:a.text,pend:true},...(r.ev||[])];
  r.pend=(r.pend||0)+1;}
 async function loadPending(){
  if(!index||!dek)return;const items=await listInbox();const list=[];
  for(const it of items){try{const e=JSON.parse(new TextDecoder().decode(await aesOpen(dek,it.bytes)));if(e&&e.v===1&&e.id&&e.set)list.push(e);}catch{}}
  list.sort((a,b)=>String(a.at).localeCompare(String(b.at)));
  for(const e of list){if(String(e.at)<=String(index.at))continue;
   if(e.tg){const t=targets().find(x=>String(x.id)===String(e.id));if(t)overlayT(t,e.set,e);continue;}
   const r=index.records.find(x=>String(x.id)===String(e.id));if(r)overlay(r,e.set,true,e);}
 }

 // ---------- UI ----------
 let statusFilter=SS.get('nx-filter')||'เป้าหมาย';
 // v2.2.1: สลับ หมายจับ / เป้าหมายค้น
 let kind=['targets'].includes(SS.get('nx-kind'))?SS.get('nx-kind'):'warrants',typeFilter=SS.get('nx-tfilter')||'';
 const targets=()=>(index&&Array.isArray(index.targets)?index.targets:[]);
 // R32: ตัดแท็บ 🧰 เครื่องมือ (โต้สั่ง 9 ธ.ค. 69) → ปุ่ม TRACE ↗ เปิดเว็บ TRACE แท็บใหม่ (เช็กลิสต์ดูในแฟ้มแต่ละคน)
 function renderKinds(){const box=$('#kinds');if(!box)return;const n=targets().length;box.hidden=false;if(!n&&kind==='targets')kind='warrants';
  box.classList.toggle('three',!!n);
  box.innerHTML=`<button type="button" class="${kind==='warrants'?'on':''}" data-kind="warrants">👤 หมายจับ <b>${index.records.length}</b></button>${n?`<button type="button" class="${kind==='targets'?'on':''}" data-kind="targets">🎯 เป้าหมายค้น <b>${n}</b></button>`:''}<a class="kind-trace" href="https://twipsskate-maker.github.io/trace/" target="_blank" rel="noopener noreferrer">🔍 TRACE ↗</a>`;
  $('#searchForm').hidden=false;
  $('#q').placeholder=kind==='targets'?'ค้นชื่อเป้า / ที่อยู่ / บุคคล / ร้าน':'ค้นชื่อ / เลขบัตร / เลขหมาย / เบอร์';}
 function renderFilters(){renderKinds();if(kind==='targets'){const counts={};for(const r of targets())counts[r.type]=(counts[r.type]||0)+1;const types=Object.keys(counts);if(typeFilter&&!types.includes(typeFilter))typeFilter='';
   $('#filters').innerHTML=['',...types].map(x=>`<button type="button" class="chip ${x===typeFilter?'on':''}" data-tfilter="${esc(x)}">${x?esc((targets().find(r=>r.type===x)||{}).icon||'')+' '+esc(x)+' '+counts[x]:'ทุกประเภท '+targets().length}</button>`).join('');return;}
  const counts={};for(const r of index.records)counts[r.s.status]=(counts[r.s.status]||0)+1;const sh=showList();if(statusFilter!=='ทั้งหมด'&&!sh.includes(statusFilter))statusFilter=sh[0];
  $('#filters').innerHTML=[...sh,'ทั้งหมด'].map(s=>`<button type="button" class="chip ${s===statusFilter?'on':''}" data-filter="${esc(s)}">${esc(s)} ${s==='ทั้งหมด'?index.records.length:(counts[s]||0)}</button>`).join('');}
 function searchTargets(){
  const q=$('#q').value.trim().toLowerCase();SS.set('nx-q',$('#q').value);
  let list=targets();if(typeFilter&&!q)list=list.filter(r=>r.type===typeFilter);if(q)list=list.filter(r=>String(r.k||'').includes(q));
  list=list.slice().sort((a,b)=>String(a.mode).localeCompare(String(b.mode))||String(b.updated).localeCompare(String(a.updated)));
  $('#searchMsg').textContent=list.length?`พบ ${list.length} เป้า`:'ไม่พบ';
  $('#results').innerHTML=list.slice(0,120).map(r=>`<li><button type="button" data-tid="${esc(r.id)}">${r.p?`<img class="thumb" src="${esc(r.p)}" alt="">`:`<span class="thumb none">${esc(r.icon||'🎯')}</span>`}<span class="r-body"><span class="r-top"><b>${esc(r.title)}</b></span>
   <span class="chips"><span class="chip st">${esc(r.icon||'')} ${esc(r.type||'ยังไม่ระบุประเภท')}</span><span class="chip ${r.mode==='หมายค้นที่ทำเสร็จแล้ว'?'yes':''}">${esc(r.status||r.mode)}</span>${r.hasProduct?'<span class="chip">📦 มีภาพสินค้า</span>':''}${r.pend?'<span class="chip pend">⏳ รอเข้าคอม</span>':''}</span>
   <span class="r-lines">${r.address?`<span>🏠 ${esc(r.address)}</span>`:''}${r.person?`<span>👤 ${esc(r.person)}</span>`:''}</span></span></button></li>`).join('');
 }
 function search(){
  if(kind==='targets')return searchTargets();
  const q=$('#q').value.trim().toLowerCase(),qd=q.replace(/\D/g,'');SS.set('nx-q',$('#q').value);
  let list=index.records;if(statusFilter!=='ทั้งหมด'&&!q)list=list.filter(r=>r.s.status===statusFilter);
  if(q)list=list.filter(r=>r.k.includes(q)||(qd.length>=4&&r.k.includes(qd)));
  list=list.slice().sort((a,b)=>String(b.s.updated).localeCompare(String(a.s.updated)));
  $('#searchMsg').textContent=list.length?`พบ ${list.length} รายการ`+(list.length>80?' (แสดง 80 แรก)':''):'ไม่พบ';
  const shown=list.slice(0,80);
  $('#results').innerHTML=shown.map(r=>{const x=r.s;const files=(r.files||[]).filter(f=>f.fileId!==CARD_FILE);
   const hasW=files.some(f=>/^ไฟล์หมายจับ/.test(f.label)),has14=files.some(f=>/^ทร\.14/.test(f.label));
   const yn=(l,ok)=>`<span class="chip ${ok?'yes':'no'}">${ok?'✓':'✗'} ${l}${ok?'มี':'ไม่มี'}</span>`;
   const where=[x.sso&&['🏢','ประกันสังคม',x.sso],x.parcel&&['📦','พัสดุล่าสุด',x.parcel],x.health&&['🏥','สิทธิรักษา',x.health]].filter(Boolean);
   if(!where.length&&x.area)where.push(['📍','คาดว่าอยู่',x.area]);
   return `<li><button type="button" data-id="${esc(r.id)}">${r.p?`<img class="thumb" src="${esc(r.p)}" alt="">`:`<span class="thumb none" data-thumb="${esc(r.id)}">👤</span>`}<span class="r-body"><span class="r-top"><b>${esc(x.name)}</b>${x.age?` <small>อายุ ${esc(x.age)}</small>`:''}</span>
   <span class="chips">${x.status?`<span class="chip st">${esc(x.status)}</span>`:''}${x.wanted?`<span class="chip">${esc(x.wanted)}</span>`:''}${yn('ไฟล์หมายจับ ',hasW)}${yn('ทร.14 ',has14)}${r.pend?'<span class="chip pend">⏳ รอเข้าคอม</span>':''}</span>
   <span class="r-lines">${x.warrant?`<span><b>หมายจับเลขที่</b> ${esc(x.warrant)}</span>`:''}${x.charge?`<span><b>ข้อหา</b> ${esc(x.charge)}</span>`:''}${x.owner?`<span>🏛️ ${esc(x.owner)}</span>`:''}</span>
   ${where.length?`<span class="where">${where.map(([i,l,v])=>`<span>${i} <b>${l}</b> ${esc(v)}</span>`).join('')}</span>`:''}</span></button></li>`;}).join('');
  lazyThumbs(shown);
 }
 // รูปในรายการ: ถ้าคอมยังไม่ได้ส่งรูปย่อ ให้ดึงรูปบุคคลจากไฟล์ในแฟ้มแทน
 let thumbRun=0;const thumbUrl=new Map();
 async function lazyThumbs(list){const run=++thumbRun;for(const r of list){if(run!==thumbRun)return;const el=document.querySelector(`[data-thumb="${CSS.escape(String(r.id))}"]`);if(!el)continue;
  try{let u=thumbUrl.get(r.id);if(!u){const f=(r.files||[]).find(f=>/^รูปบุคคล/.test(f.label)&&/^image\//.test(f.type||''));if(!f)continue;u=await fileUrl(f);thumbUrl.set(r.id,u);}
   if(run!==thumbRun)return;const img=new Image();img.className='thumb';img.alt='';img.src=u;el.replaceWith(img);}catch{}}}
 let current=null;
 const opt=(list,val)=>{const l=list.slice();if(val&&!l.includes(val))l.unshift(val);return l.map(x=>`<option ${x===val?'selected':''}>${esc(x)}</option>`).join('');};
 const CL_OPT=[['found','✅ ตรวจแล้วพบ'],['none','⛔ ตรวจแล้วไม่พบ'],['todo','⏳ ยังไม่ตรวจ']];
 // R38: ฟอร์มอัปเดตเป้าหมายค้น — สถานะ • ผลล่าสุด • เพิ่ม Timeline • จุดระวัง • เพิ่มรูป
 function renderTargetEdit(box){const M=index.meta||{};const e=current.e||{};
  const st=(M.tStatus&&M.tStatus.length?M.tStatus:[e.status||'ข้อมูลเบื้องต้น']);const evt=(M.evTypes&&M.evTypes.length?M.evTypes:['ลงพื้นที่','อื่น ๆ']);
  const roles=(current.roles&&current.roles.length?current.roles:[['target','🎯 ภาพเป้าหมาย / สถานที่'],['other','🗂️ ภาพ / เอกสารอื่น ๆ']]);
  box.innerHTML=`<div class="edit"><div class="edit-head"><b>✏️ อัปเดตความคืบหน้าเป้า</b><button type="button" class="ghost" data-edit-close>ปิด</button></div>
   <form id="editForm" class="edit-grid" data-tg>
    <label>สถานะเป้า<select name="status">${opt(st,e.status)}</select></label>
    <label class="wide">ผล / ข้อมูลล่าสุด<textarea name="latestNote" rows="3" placeholder="เช่น ตรวจสถานที่แล้ว พบรถขนส่งเข้าออก">${esc(e.latestNote||'')}</textarea></label>
    <fieldset class="wide edit-sub"><legend>🧾 เพิ่ม Timeline การสืบสวน</legend><div class="edit-row"><input name="evDate" placeholder="วันที่ (เว้นว่าง = วันนี้)" inputmode="numeric"><select name="evType">${evt.map(x=>`<option ${x==='ลงพื้นที่'?'selected':''}>${esc(x)}</option>`).join('')}</select></div><input name="evSource" maxlength="200" placeholder="แหล่งที่มา (เช่น ลงพื้นที่เอง / สายข่าว)"><textarea name="evText" rows="2" maxlength="2000" placeholder="รายละเอียด / ผลตรวจ"></textarea></fieldset>
    <label class="wide">จุดระวังเพิ่มเติมของเป้านี้<textarea name="watch" rows="2" placeholder="เช่น สุนัข ทางหนี กล้องหน้าบ้าน">${esc(e.watch||'')}</textarea></label>
    <fieldset class="wide edit-sub"><legend>📷 เพิ่มรูป</legend><input type="file" name="photo" accept="image/*"><img data-photo-prev hidden alt="ตัวอย่างรูป"><div class="edit-row"><select name="photoRole">${roles.map(([k,l])=>`<option value="${esc(k)}" ${k==='target'?'selected':''}>${esc(l)}</option>`).join('')}</select><input name="photoNote" maxlength="200" placeholder="คำอธิบายรูป"></div></fieldset>
    <div class="wide edit-actions"><button type="submit">💾 บันทึก</button><span id="editMsg" class="msg" aria-live="polite"></span></div>
    <p class="wide hint">Timeline และรูปเพิ่มเข้าแฟ้มเป้าอย่างเดียว ไม่ลบของเดิม • ถ้าในคอมแก้ช่องเดียวกันไปก่อน คอมจะไม่ทับ แต่จดค่าจากมือถือไว้ใน Timeline • คอมรับเข้าแฟ้มเองภายในไม่กี่นาที (ตอนคอมเปิดอยู่)</p>
   </form></div>`;}
 const todayTh=()=>{const d=new Date();return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${String((d.getFullYear()+543)%100).padStart(2,'0')}`;};
 async function sendEdit(edit){const name=`${Date.now()}-${b64u(crypto.getRandomValues(new Uint8Array(6))).replace(/[^\w]/g,'x')}.enc`;await putInbox(name,await aesSeal(dek,new TextEncoder().encode(JSON.stringify(edit))));}
 async function saveTargetEdit(form){
  const msg=$('#editMsg');const fd=new FormData(form);const e=current.e||{};const set={};
  for(const k of TG_FIELDS){if(!fd.has(k))continue;const v=String(fd.get(k)||'').trim();if(v!==String(e[k]||''))set[k]=v;}
  const extra={};const evText=String(fd.get('evText')||'').trim();
  if(evText)extra.addEvidence={date:String(fd.get('evDate')||'').trim()||todayTh(),type:String(fd.get('evType')||'อื่น ๆ'),source:String(fd.get('evSource')||'').trim(),text:evText};
  else if(String(fd.get('evSource')||'').trim()||String(fd.get('evDate')||'').trim()){msg.textContent='ใส่รายละเอียด Timeline ก่อน';return;}
  const btn=form.querySelector('button[type=submit]');const file=form.querySelector('input[name=photo]')?.files?.[0];
  if(file){btn.disabled=true;msg.textContent='กำลังย่อรูป…';try{extra.addPhoto={...await shrink(file),role:String(fd.get('photoRole')||'target'),note:String(fd.get('photoNote')||'').trim()};}catch{btn.disabled=false;msg.textContent='อ่านรูปไม่ได้ ลองรูปอื่น';return;}}
  if(!Object.keys(set).length&&!extra.addEvidence&&!extra.addPhoto){btn.disabled=false;msg.textContent='ไม่มีอะไรเปลี่ยน';return;}
  btn.disabled=true;msg.textContent='กำลังบันทึก…';
  try{const old={};for(const k of Object.keys(set))old[k]=String(e[k]||'');
   await sendEdit({v:1,tg:1,id:current.id,at:new Date().toISOString(),base:current.updated||'',set,old,...extra});
   const r=targets().find(x=>x.id===current.id);if(r)overlayT(r,set,extra);overlayT(current,set,extra);setEditOpen(false);renderTarget();
   const adds=[extra.addEvidence?'Timeline':'',extra.addPhoto?'รูป':''].filter(Boolean).join(' + ');
   $('#pendNote').textContent='✓ บันทึกการอัปเดตเป้าแล้ว'+(adds?` (เพิ่ม${adds})`:'')+' • ⏳ รอ NEXUS ในคอมรับเข้าแฟ้ม';
  }catch(err){msg.textContent=err.status===401?'ต้องเข้าสู่ระบบ Microsoft ใหม่เพื่ออนุญาตการแก้ไข':'บันทึกไม่สำเร็จ: '+err.message;if(err.status===401){LS.del('nx-scope');setTimeout(()=>{if(confirm('ต้องเข้าสู่ระบบ Microsoft ใหม่ 1 ครั้งเพื่ออนุญาตการแก้ไข — ไปเลยไหม?'))login();},50);}}
  finally{btn.disabled=false;}}
 function renderEdit(){
  const box=$('#edit');if(!current){box.innerHTML='';return;}
  if(current.isTarget)return renderTargetEdit(box);
  const M=index.meta||{};if(!M.edit){box.innerHTML='<p class="msg">แก้จากเว็บได้หลังอัปเดตโปรแกรม NEXUS ในคอมเป็นรุ่นล่าสุด</p>';return;}
  const e=current.e||{};const isEnd=e.work==='สิ้นสุด';const v2=(+M.edit||0)>=2;
  const cl=v2&&Array.isArray(current.cl)?current.cl.filter(x=>Array.isArray(x)&&x[3]):[];
  const net=(M.net&&M.net.length?M.net:['AIS','TRUE','dtac','NT','ไม่ทราบ']);const cats=(M.photoCats&&M.photoCats.length?M.photoCats:['ภาพบุคคล','สถานที่ / แผนที่','อื่น ๆ']);
  box.innerHTML=`<div class="edit"><div class="edit-head"><b>✏️ แก้ไข / เพิ่มข้อมูล</b><button type="button" class="ghost" data-edit-close>ปิด</button></div>
   <form id="editForm" class="edit-grid">
    <label>สถานะงาน<select name="work">${opt(M.work||DEFAULT_SHOW,e.work)}</select></label>
    <label data-end ${isEnd?'':'hidden'}>ผลเมื่อสิ้นสุด<select name="end">${opt(M.end||[],e.end||'')}</select></label>
    <label>เช็กหมาย<select name="wanted">${opt(M.wanted||[],e.wanted)}</select></label>
    <label class="wide">การติดตามล่าสุด<textarea name="latestAction" rows="2" placeholder="เช่น ลงพื้นที่ตรวจสอบ ไม่พบตัว">${esc(e.latestAction||'')}</textarea></label>
    <label>วันที่<input name="latestActionDate" value="${esc(e.latestActionDate||'')}" placeholder="เว้นว่าง = วันนี้" inputmode="numeric"></label>
    <label class="wide">จุดที่คาดว่าอยู่<textarea name="expectedAddress" rows="2" placeholder="เช่น บ้านเช่า ซอย… / ที่ทำงาน">${esc(e.expectedAddress||'')}</textarea></label>
    <label>จังหวัดที่คาดว่าอยู่<input name="expectedProvince" value="${esc(e.expectedProvince||'')}" placeholder="เช่น ชลบุรี"></label>
    ${v2?`<fieldset class="wide edit-sub"><legend>📞 เพิ่มเบอร์โทร</legend><div class="edit-row"><input name="phNumber" inputmode="tel" maxlength="14" placeholder="08XXXXXXXX" autocomplete="off"><select name="phNet">${net.map(x=>`<option ${x==='ไม่ทราบ'?'selected':''}>${esc(x)}</option>`).join('')}</select></div><input name="phNote" maxlength="200" placeholder="หมายเหตุเบอร์ (เช่น ได้จากเพื่อนบ้าน)"></fieldset>
    <fieldset class="wide edit-sub"><legend>📷 เพิ่มรูป</legend><input type="file" name="photo" accept="image/*"><img data-photo-prev hidden alt="ตัวอย่างรูป"><div class="edit-row"><select name="photoCat">${cats.map(x=>`<option>${esc(x)}</option>`).join('')}</select><input name="photoNote" maxlength="200" placeholder="คำอธิบายรูป"></div></fieldset>
    ${cl.length?`<details class="wide edit-sub"><summary>✅ เช็กลิสต์ตรวจสอบ (${cl.filter(x=>x[1]!=='todo').length}/${cl.length})</summary><div class="edit-cl">${cl.map(([l,s,,k])=>`<label>${esc(l)}<select name="cl:${esc(k)}">${CL_OPT.map(([v,tx])=>`<option value="${v}" ${s===v?'selected':''}>${tx}</option>`).join('')}</select></label>`).join('')}</div></details>`:''}`:''}
    <div class="wide edit-actions"><button type="submit">💾 บันทึก</button><span id="editMsg" class="msg" aria-live="polite"></span></div>
    <p class="wide hint">${v2?'เบอร์และรูปเพิ่มเข้าแฟ้มอย่างเดียว ไม่ลบของเดิม • ':''}แก้อย่างอื่นที่ NEXUS ในคอม • คอมรับเข้าแฟ้มเองภายในไม่กี่นาที (ตอนคอมเปิดอยู่)</p>
   </form></div>`;
 }
 function setEditOpen(on){const box=$('#edit');if(on){renderEdit();box.hidden=false;box.scrollIntoView({block:'start',behavior:'smooth'});}else{box.hidden=true;box.innerHTML='';}$('#editBtn').hidden=!!on;}
 function renderPend(){const b=$('#pendNote');if(b)b.hidden=!(current&&current.pend);}
 // R36: ย่อรูปก่อนส่ง (ด้านยาว ≤1600px, JPEG) — ส่งเร็ว ไม่กิน OneDrive
 const b64e=bytes=>{let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+16384));return btoa(s);};
 async function shrink(file){
  const bmp=await createImageBitmap(file,{imageOrientation:'from-image'}).catch(()=>createImageBitmap(file));const k=Math.min(1,1600/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas');c.width=Math.max(1,Math.round(bmp.width*k));c.height=Math.max(1,Math.round(bmp.height*k));const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(bmp,0,0,c.width,c.height);bmp.close&&bmp.close();
  let q=0.82,blob=null;for(let i=0;i<4;i++){blob=await new Promise(r=>c.toBlob(r,'image/jpeg',q));if(blob&&blob.size<=1.2*1024*1024)break;q-=0.15;}
  if(!blob)throw Error('encode');return {name:String(file.name||'รูป').replace(/\.[^.]+$/,'').slice(0,60)+'.jpg',type:'image/jpeg',b64:b64e(new Uint8Array(await blob.arrayBuffer()))};}
 async function saveEdit(form){
  if(current&&current.isTarget)return saveTargetEdit(form);
  const msg=$('#editMsg');const fd=new FormData(form);const e=current.e||{};const set={};
  for(const k of FIELDS){if(!fd.has(k))continue;const v=String(fd.get(k)||'').trim();if(k==='end'&&fd.get('work')!=='สิ้นสุด')continue;if(v!==String(e[k]||''))set[k]=v;}
  // R31: เขียนการติดตามแต่ไม่ใส่วันที่ → ใส่วันนี้ (วว/ดด/ปป พ.ศ.)
  if('latestAction' in set&&set.latestAction&&!String(fd.get('latestActionDate')||'').trim()){const d=new Date();set.latestActionDate=`${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${String((d.getFullYear()+543)%100).padStart(2,'0')}`;}
  // R36: เช็กลิสต์ / เบอร์ / รูป
  const clPrev={};for(const x of (current.cl||[]))if(Array.isArray(x)&&x[3])clPrev['cl:'+x[3]]=x[1];
  for(const [k,v] of fd.entries())if(/^cl:\w+$/.test(k)&&typeof v==='string'&&v!==(clPrev[k]||''))set[k]=v;
  const extra={};const ph=String(fd.get('phNumber')||'').replace(/\D/g,'');
  if(ph){if(ph.length<9||ph.length>10){msg.textContent='เบอร์โทรต้องมี 9–10 หลัก';return;}extra.addPhones=[{number:ph,network:String(fd.get('phNet')||'ไม่ทราบ'),note:String(fd.get('phNote')||'').trim()}];}
  const btn=form.querySelector('button[type=submit]');
  const file=form.querySelector('input[name=photo]')?.files?.[0];
  if(file){btn.disabled=true;msg.textContent='กำลังย่อรูป…';try{extra.addPhoto={...await shrink(file),category:String(fd.get('photoCat')||'อื่น ๆ'),note:String(fd.get('photoNote')||'').trim()};}catch{btn.disabled=false;msg.textContent='อ่านรูปไม่ได้ ลองรูปอื่น';return;}}
  if(!Object.keys(set).length&&!extra.addPhones&&!extra.addPhoto){btn.disabled=false;msg.textContent='ไม่มีอะไรเปลี่ยน';return;}
  btn.disabled=true;msg.textContent='กำลังบันทึก…';
  try{const old={};for(const k of Object.keys(set))old[k]=k.startsWith('cl:')?String(clPrev[k]||''):String(e[k]||''); // R34: ค่าที่เห็นตอนกดแก้ — คอมใช้กันแก้ทับกัน
   const edit={v:1,id:current.id,at:new Date().toISOString(),base:current.s.updated||'',set,old,...extra};
   const name=`${Date.now()}-${b64u(crypto.getRandomValues(new Uint8Array(6))).replace(/[^\w]/g,'x')}.enc`;
   await putInbox(name,await aesSeal(dek,new TextEncoder().encode(JSON.stringify(edit))));
   overlay(current,set,true,extra);setEditOpen(false);renderPend();
   const adds=[extra.addPhones?'เบอร์':'',extra.addPhoto?'รูป':''].filter(Boolean).join(' + ');
   $('#pendNote').textContent='✓ บันทึกการแก้ไขแล้ว'+(adds?` (เพิ่ม${adds})`:'')+' • ⏳ รอ NEXUS ในคอมรับเข้าแฟ้ม';
  }catch(err){msg.textContent=err.status===401?'ต้องเข้าสู่ระบบ Microsoft ใหม่เพื่ออนุญาตการแก้ไข':'บันทึกไม่สำเร็จ: '+err.message;if(err.status===401){LS.del('nx-scope');setTimeout(()=>{if(confirm('ต้องเข้าสู่ระบบ Microsoft ใหม่ 1 ครั้งเพื่ออนุญาตการแก้ไข — ไปเลยไหม?'))login();},50);}}
  finally{btn.disabled=false;}
 }
 // v2.2.2: เช็กลิสต์บุคคล (จากคอม) — ดูอย่างเดียว
 const CL_ST={found:['✅','ตรวจแล้วพบ'],none:['⛔','ตรวจแล้วไม่พบ'],todo:['⏳','ยังไม่ตรวจ']};
 function clHtml(cl){if(!Array.isArray(cl)||!cl.length)return '';const done=cl.filter(x=>x[1]!=='todo').length;
  return `<details class="cl-web"><summary>✅ เช็กลิสต์ตรวจสอบ <b>${done}/${cl.length}</b><span class="cl-bar"><i data-w="${Math.round(done/cl.length*100)}"></i></span></summary><ol>${cl.map(([l,s,n])=>`<li class="st-${esc(s)}"><span>${esc(l)}</span><em>${(CL_ST[s]||CL_ST.todo).join(' ')}</em>${n?`<small>${esc(n)}</small>`:''}</li>`).join('')}</ol><p class="hint">แก้เช็กลิสต์ได้ที่ NEXUS ในคอม (⚙️ ตั้งค่า → เช็กลิสต์บุคคล)</p></details>`;}
 // CSP ห้าม style="" ในหน้า — ตั้งความกว้างแถบผ่านสคริปต์
 const bars=root=>(root||document).querySelectorAll('[data-w]').forEach(i=>{i.style.width=Math.max(0,Math.min(100,+i.dataset.w||0))+'%';});
 const cardFile=()=>(current&&current.files||[]).find(f=>f.fileId===CARD_FILE);
 let cardPrep=null;
 // v2.2.2: ภาพเป้าหมายค้นสำหรับส่ง LINE — วาดในเครื่องจากข้อมูลที่ถอดรหัสแล้ว ไม่ส่งข้อมูลไปที่อื่น
 function segs(t){try{return [...new Intl.Segmenter('th',{granularity:'word'}).segment(t)].map(x=>x.segment);}catch{return [...t];}}
 function wrapLines(c,text,w){const out=[];for(const para of String(text||'').split('\n')){let line='';for(const s of segs(para)){if(line&&c.measureText(line+s).width>w){out.push(line.trimEnd());line=s.trimStart();}else line+=s;}out.push(line);}return out;}
 const loadImg=src=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=src;});
 // หัว NEXUS แบบเดียวกับหัวหน้าเว็บ — กว้าง W สูง 184*(W/1080)
 const HEAD_F='"Sarabun","Leelawadee UI","Tahoma",sans-serif';
 async function drawHead(c,W,sys,title,sub){const k=W/1080,P=48*k;c.save();
  const g=c.createLinearGradient(0,0,W,0);g.addColorStop(0,'#0b1d3a');g.addColorStop(1,'#132f5c');c.fillStyle=g;c.fillRect(0,0,W,176*k);c.fillStyle='#38bdf8';c.fillRect(0,176*k,W,8*k);
  try{const em=await loadImg('emblem.jpg');c.save();c.beginPath();c.arc(P+55*k,88*k,55*k,0,7);c.clip();c.drawImage(em,P,33*k,110*k,110*k);c.restore();}catch{}
  const x=P+135*k,mw=W-x-P;c.fillStyle='#38bdf8';c.font=`800 ${22*k}px ${HEAD_F}`;c.fillText(sys,x,62*k,mw);
  c.fillStyle='#fff';c.font=`700 ${38*k}px ${HEAD_F}`;c.fillText(title,x,112*k,mw);
  c.fillStyle='#9fc3f5';c.font=`${24*k}px ${HEAD_F}`;c.fillText(sub,x,150*k,mw);c.restore();}
 async function withHead(blob,name){const u=URL.createObjectURL(blob);try{const img=await loadImg(u);const W=img.naturalWidth,H=Math.round(184*W/1080);const c=document.createElement('canvas');c.width=W;c.height=H+img.naturalHeight;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,c.height);
   await drawHead(x,W,'NEXUS · WARRANT & TARGET INTELLIGENCE','บุคคลเป้าหมายตามหมายจับ','กก.สส.3 บก.สส.ภ.1 · ข้อมูลเพื่อการสืบสวนและติดตามตัว');x.drawImage(img,0,H);
   const b=await new Promise(ok=>c.toBlob(ok,'image/jpeg',0.9));return new File([b||blob],name,{type:'image/jpeg'});}catch{return new File([blob],name,{type:'image/jpeg'});}finally{URL.revokeObjectURL(u);}}
 async function targetCard(r){
  const W=1080,P=48,MAXH=7000,cv=document.createElement('canvas');cv.width=W;cv.height=MAXH;const c=cv.getContext('2d');
  const F='"Sarabun","Leelawadee UI","Tahoma",sans-serif',TW=W-2*P;
  c.fillStyle='#f4f7fb';c.fillRect(0,0,W,MAXH);
  await drawHead(c,W,'NEXUS · SEARCH TARGET',`${r.icon||'🎯'} เป้าหมายค้น · ${r.type||'ยังไม่ระบุประเภท'}`,`${r.mode||''}${r.status?' · '+r.status:''}`);
  let y=214,img=null;const ph=(r.files||[]).find(f=>f.role==='target'&&/^image\//.test(f.type||''));
  try{if(ph)img=await loadImg(await fileUrl(ph));}catch{}
  if(!img&&r.p){try{img=await loadImg(r.p);}catch{}}
  if(img){const s=Math.min(TW/img.width,760/img.height);const w=img.width*s,h=img.height*s;c.fillStyle='#fff';c.fillRect(P,y,TW,h+24);c.drawImage(img,P+(TW-w)/2,y+12,w,h);y+=h+40;}
  c.fillStyle='#0b1d3a';c.font=`700 44px ${F}`;for(const l of wrapLines(c,r.title,TW)){y+=54;c.fillText(l,P,y);}y+=8;
  const line=(t,color)=>{c.font=`30px ${F}`;c.fillStyle=color||'#1e293b';for(const l of wrapLines(c,t,TW)){y+=42;c.fillText(l,P,y);}};
  if(r.address)line('🏠 '+r.address);if(r.person)line('👤 '+r.person);if(r.hasProduct)line('📦 มีภาพสินค้า / ของที่ตรวจซื้อ','#7a5200');
  const sect=(title,items,bg)=>{if(!items.length||y>MAXH-400)return;y+=30;c.fillStyle='#0b3568';c.fillRect(P,y,TW,3);y+=46;c.font=`700 32px ${F}`;c.fillText(title,P,y);y+=6;c.font=`27px ${F}`;
   for(const t of items){const ls=wrapLines(c,t,TW-36);if(bg){c.fillStyle=bg;c.fillRect(P,y+8,TW,ls.length*37+14);}c.fillStyle='#1e293b';y+=6;for(const l of ls){y+=37;if(y<MAXH-120)c.fillText(l,P+18,y);}y+=10;}};
  sect('📋 รายละเอียดเป้า',(r.details||[]).map(([l,v])=>`${l}: ${v}`));
  sect('📝 ข้อมูลล่าสุด',r.latest?[r.latest]:[]);
  sect('⚖️ ข้อกฎหมายที่เกี่ยวข้อง',(r.laws||[]).map((x,i)=>`${i+1}. ${x}`));
  sect('⚠️ จุดที่ชุดค้นต้องระวัง',(r.watch||[]).map(x=>'• '+x),'#fff8e6');
  y=Math.min(y+56,MAXH-40);c.fillStyle='#64748b';c.font=`22px ${F}`;c.fillText(`NEXUS by TOTO • กก.สส.3 บก.สส.ภ.1 • ${new Date().toLocaleString('th-TH')}`,P,y);y+=34;
  const out=document.createElement('canvas');out.width=W;out.height=y;out.getContext('2d').drawImage(cv,0,0);
  const b=await new Promise(ok=>out.toBlob(ok,'image/jpeg',0.9));if(!b)return null;
  return new File([b],`NEXUS เป้า ${r.title}.jpg`.replace(/[\\/:*?"<>|]/g,' '),{type:'image/jpeg'});
 }
 function prepCard(){if(current&&current.isTarget){const id=current.id;cardPrep=targetCard(current).then(f=>id===current?.id?f:null).catch(()=>null);return;}const f=cardFile();if(!f){cardPrep=Promise.resolve(null);return;}const id=current.id;cardPrep=fileBlob(f).then(b=>id===current?.id?withHead(b,`NEXUS ${current.s.name}.jpg`.replace(/[\\/:*?"<>|]/g,' ')):null).catch(()=>null);}
 async function open(id){
  current=index.records.find(r=>r.id===id);if(!current)return;show('detail');window.scrollTo(0,0);
  await renderDetail();setEditOpen(false);
  history.pushState({id},'','#'+encodeURIComponent(id));
 }
 // R31: หัวหน้าเว็บมีชื่อหน่วยอยู่แล้ว — การ์ดไม่ต้องมีหัว NEXUS ซ้ำ (แถบตรากองในการ์ดซ่อนด้วย CSS เฉพาะเว็บ)
 async function renderDetail(){
  $('#card').innerHTML=(current.s&&current.s.cf?'<p class="cf-web">⚠️ การแก้จากมือถือบางช่องชนกับที่แก้ในคอม — รอเลือกที่ NEXUS ในคอม (หน้าหมายจับ)</p>':'')+current.html+clHtml(current.cl);bars($('#card'));
  const files=(current.files||[]).filter(f=>f.fileId!==CARD_FILE&&f.fileId!==REPORT_FILE);
  const rep=(current.files||[]).some(f=>f.fileId===REPORT_FILE)?'<div class="rep-bar"><b>📑 สรุปแฟ้ม (แบบเดียวกับในคอม)</b><button type="button" data-rep-open="a4">📄 แบบ A4</button><button type="button" data-rep-open="poster">🎖️ แบบนำเสนอ</button></div>':'';
  $('#files').innerHTML=rep+(files.length?'<b class="files-title">📎 ไฟล์ในแฟ้ม</b>'+files.map(f=>{const i=current.files.indexOf(f);return `<div class="file-row"><span>${esc(f.label)}</span><button type="button" data-view="${i}">👁 ดูไฟล์</button><button type="button" class="ghost" data-dl="${i}">⬇️ ดาวน์โหลด</button></div>`;}).join(''):'<p class="msg">ไม่มีไฟล์แนบในแฟ้มนี้</p>');
  const box=document.querySelector('[data-v213-photo]');
  if(box){if(current.p){const img=new Image();img.alt='ภาพบุคคล';img.src=current.p;box.append(img);}else{const photo=files.find(f=>/^รูปบุคคล/.test(f.label)&&/^image\//.test(f.type));if(photo){try{const img=new Image();img.alt='ภาพบุคคล';img.src=await fileUrl(photo);box.append(img);}catch{box.textContent='👤';}}else box.textContent='👤';}}
  $('#pendNote').textContent='⏳ มีการแก้ไขจากเว็บ รอ NEXUS ในคอมรับเข้าแฟ้ม';renderPend();prepCard();
 }
 // v2.2.1: หน้าเป้าหมายค้น (แบบเดียวกับหน้าหมายจับ) — ประเภท • ชื่อ ที่อยู่ ภาพ • รายละเอียด • ข้อกฎหมาย • จุดระวังชุดค้น
 function targetText(r){const L=[`🎯 เป้าหมายค้น — ${r.type||''}`,`ชื่อเป้า: ${r.title}`];if(r.status)L.push(`สถานะ: ${r.status}`);if(r.address)L.push(`ที่อยู่: ${r.address}`);if(r.person)L.push(`บุคคล: ${r.person}`);if(r.mapUrl)L.push(`แผนที่: ${r.mapUrl}`);
  for(const [l,v] of r.details||[])L.push(`${l}: ${v}`);if((r.laws||[]).length){L.push('','ข้อกฎหมาย:');r.laws.forEach((x,i)=>L.push(`${i+1}. ${x}`));}if((r.watch||[]).length){L.push('','จุดระวังชุดค้น:');r.watch.forEach(x=>L.push(`• ${x}`));}return L.join('\n');}
 // R38 (แผนเว็บขั้น 4): รายละเอียดเป้าเต็ม (Timeline • โฟลเดอร์หมายค้น • ช่องหลักทุกช่อง) + อัปเดตความคืบหน้าเป้าได้
 const tgEdit=()=>!!(index&&index.meta&&index.meta.tEdit);
 const fmtTime=s=>{const d=new Date(s);return isNaN(d)?String(s||''):d.toLocaleString('th-TH',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit'});};
 function renderTarget(){const r=current;if(!r||!r.isTarget)return;
  const sec=(icon,title,body,cls)=>body?`<section class="tg-sec${cls?' '+cls:''}"><h3>${icon} ${esc(title)}</h3>${body}</section>`:'';
  const details=(r.details||[]).length?`<dl class="tg-dl">${r.details.map(([l,v])=>`<dt>${esc(l)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`:'';
  const sw=r.sw?`<p class="tg-sw"><b>📁 ${esc(r.sw.name)}</b><span class="chip ${r.sw.status==='ค้นแล้ว'?'yes':''}">${esc(r.sw.status||'')}</span>${r.sw.auto?'<small>(จับคู่อัตโนมัติ)</small>':''}</p><p class="tg-docs">${(r.sw.docs||[]).length?r.sw.docs.map(d=>`<span class="chip yes">✓ ${esc(d)}</span>`).join(''):'<span class="chip no">ยังไม่มีเอกสาร 1–6</span>'}</p>`:'';
  const ev=(r.ev||[]).length?`<ol class="tg-ev">${r.ev.map(x=>`<li class="${x.pend?'pend':''}"><div><b>${esc(x.ty||'บันทึก')}</b><span>${esc(x.d||'')}</span>${x.pend?'<em>⏳ รอเข้าคอม</em>':''}</div><p>${esc(x.x)}</p>${x.s?`<small>${esc(x.s)}</small>`:''}</li>`).join('')}</ol>`:'';
  $('#card').innerHTML=`<div class="nx-web-head"><img src="emblem.jpg" alt=""><div><div class="sys">NEXUS · SEARCH TARGET</div><b>${esc(r.icon||'🎯')} เป้าหมายค้น · ${esc(r.type||'ยังไม่ระบุประเภท')}</b><span>${esc(r.mode)} · ${esc(r.status||'')}</span></div></div>
   <div class="tg-card"><div class="tg-top"><div class="tg-photo" data-tg-photo>${r.p?`<img src="${esc(r.p)}" alt="ภาพเป้า">`:`<span>${esc(r.icon||'🎯')}</span><small>ไม่มีภาพเป้า</small>`}</div>
    <div class="tg-main"><h2>${esc(r.title)}</h2><p class="tg-st"><span class="chip st">${esc(r.status||r.mode)}</span>${r.updated?`<small>อัปเดต ${esc(fmtTime(r.updated))}</small>`:''}</p>${r.address?`<p>🏠 ${esc(r.address)}</p>`:''}${r.person?`<p>👤 ${esc(r.person)}</p>`:''}${r.mapUrl?`<p><a href="${esc(r.mapUrl)}" target="_blank" rel="noopener">📍 เปิดแผนที่</a></p>`:''}${r.hasProduct?'<p class="tg-flag">📦 มีภาพสินค้า / ของที่ตรวจซื้อ (ดูในไฟล์ด้านล่าง)</p>':''}</div></div>
    ${sec('📝','ผล / ข้อมูลล่าสุด',r.latest?`<p class="tg-pre">${esc(r.latest)}</p>`:'')}
    ${sec('🗂️','หมายค้น (โฟลเดอร์ 20_งานหมายค้น)',sw)}
    ${sec('🧾',`Timeline การสืบสวน (${(r.ev||[]).length})`,ev)}
    ${sec('📋','รายละเอียดเป้า',details)}
    ${sec('⚖️','ข้อกฎหมายที่เกี่ยวข้อง',(r.laws||[]).length?`<ol>${r.laws.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:'')}${r.legal?`<p class="tg-pre">${esc(r.legal)}</p>`:''}
    ${sec('⚠️','จุดที่ชุดค้นต้องระวัง',(r.watch||[]).length?`<ul class="tg-watch">${r.watch.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'')}</div>`;
  const files=r.files||[];
  $('#files').innerHTML=files.length?'<b class="files-title">📎 ภาพและเอกสารของเป้า</b>'+files.map((f,i)=>`<div class="file-row"><span>${esc(f.label)}</span><button type="button" data-view="${i}">👁 ดูไฟล์</button><button type="button" class="ghost" data-dl="${i}">⬇️ ดาวน์โหลด</button></div>`).join(''):'<p class="msg">ไม่มีไฟล์แนบของเป้านี้</p>';
  $('#pendNote').textContent='⏳ มีการอัปเดตเป้าจากเว็บ รอ NEXUS ในคอมรับเข้าแฟ้ม';renderPend();}
 async function openTarget(id){
  const r=targets().find(x=>x.id===id);if(!r)return;current={...r,isTarget:true,s:{name:r.title,updated:r.updated},text:targetText(r)};show('detail');window.scrollTo(0,0);
  renderTarget();setEditOpen(false);$('#editBtn').hidden=!tgEdit();cardPrep=null;
  history.pushState({tid:id},'','#t-'+encodeURIComponent(id));
 }
 async function viewFile(i,download){const f=current.files[i];const btn=document.querySelector(download?`[data-dl="${i}"]`:`[data-view="${i}"]`);const old=btn?btn.textContent:'';if(btn){btn.textContent='กำลังโหลด…';btn.disabled=true;}
  try{const u=await fileUrl(f);const name=`${f.label}${/pdf/.test(f.type)?'.pdf':/png/.test(f.type)?'.png':/jpe?g/.test(f.type)?'.jpg':''}`;
   if(download){const a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();return;}
   repClear();$('#viewerTitle').textContent=f.label;$('#viewerDl').href=u;$('#viewerDl').download=name;$('#viewerOpen').href=u;
   $('#viewerBody').innerHTML=/^image\//.test(f.type)?`<img src="${u}" alt="${esc(f.label)}">`:`<iframe src="${u}" title="${esc(f.label)}"></iframe>`;
   $('#detail').hidden=true;$('#viewer').hidden=false;window.scrollTo(0,0);history.pushState({viewer:1},'',location.hash+'-v');
  }catch{alert('เปิดไฟล์ไม่สำเร็จ (ไฟล์อาจยังซิงก์ไม่เสร็จ)');}finally{if(btn){btn.textContent=old;btn.disabled=false;}}}

 // ---------- ส่งต่อ LINE: ข้อความ หรือ ภาพเป้า ----------
 function closeSheet(){const s=$('#shareSheet');if(s)s.hidden=true;}
 async function openSheet(){
  const s=$('#shareSheet');s.hidden=false;const ib=$('#shareImage');const has=!!cardFile()||!!(current&&current.isTarget);
  ib.hidden=!has;$('#shareNoImg').hidden=has;if(!has)return;
  ib.disabled=true;ib.textContent='กำลังเตรียมภาพเป้า…';if(!cardPrep)prepCard();
  const file=await cardPrep;ib.disabled=!file;ib.textContent=file?'🖼️ แชร์ภาพเป้า':'เตรียมภาพไม่สำเร็จ';
 }
 async function shareImage(){
  const file=await cardPrep;if(!file)return;
  if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:current.s.name});closeSheet();return;}catch(err){if(err&&err.name==='AbortError')return;}}
  // แชร์ไฟล์ไม่ได้ (เช่น คอม) → เปิดภาพให้กดค้าง/บันทึก
  const u=URL.createObjectURL(file);repClear();$('#viewerTitle').textContent='ภาพเป้า';$('#viewerDl').href=u;$('#viewerDl').download=file.name;$('#viewerOpen').href=u;
  $('#viewerBody').innerHTML=`<img src="${u}" alt="ภาพเป้า">`;closeSheet();$('#detail').hidden=true;$('#viewer').hidden=false;window.scrollTo(0,0);history.pushState({viewer:1},'',location.hash+'-v');
 }

 // ---------- R37 (แผนเว็บขั้น 3): สรุปแฟ้ม A4 / แบบนำเสนอ + บันทึก PDF ----------
 // HTML+CSS สร้างในคอมด้วยโค้ดเดียวกับ "มุมมองสรุปเต็ม" • วางใน shadow DOM ไม่ปนกับหน้าเว็บ • CSP: ใช้ CSSStyleSheet ไม่ใช้ <style>
 const PAGE_W=1123,PAGE_H=794;let rep=null,repMode='a4',repSheet=null,printSheet=null,repBig=false;
 function repClear(){const h=$('#repHost');if(h){h.hidden=true;if(h.shadowRoot)h.shadowRoot.innerHTML='';}const tb=$('#repTabs');if(tb)tb.hidden=true;const hi=$('#repHint');if(hi)hi.hidden=true;const p=$('#viewerPrint');if(p)p.hidden=true;
  const d=$('#viewerDl'),o=$('#viewerOpen'),b=$('#viewerBody');if(d)d.hidden=false;if(o)o.hidden=false;if(b)b.hidden=false;rep=null;}
 function repFit(z){const h=$('#repHost'),root=h&&h.shadowRoot;const fit=root&&root.querySelector('.fit');if(!fit)return;const f0=Math.min(1,(h.clientWidth||360)/PAGE_W);fit.style.zoom=String(z!=null?z:(repBig&&f0<0.7?0.75:f0));h.classList.toggle('big',z==null&&repBig&&f0<0.7);}
 function repRender(){const h=$('#repHost');const root=h.shadowRoot||h.attachShadow({mode:'open'});if(!repSheet)repSheet=new CSSStyleSheet();
  repSheet.replaceSync(String(rep.css||'')+`.nx-report{max-width:none!important;width:${PAGE_W}px!important;margin:0!important}.fit{width:${PAGE_W}px}`);root.adoptedStyleSheets=[repSheet];
  root.innerHTML=`<div class="fit">${repMode==='poster'?rep.poster:rep.a4}</div>`;
  document.querySelectorAll('#repTabs [data-rep]').forEach(b=>b.classList.toggle('on',b.dataset.rep===repMode));
  $('#viewerTitle').textContent=(repMode==='poster'?'แบบนำเสนอ · ':'สรุป A4 · ')+(current&&current.s?current.s.name:'');repFit();requestAnimationFrame(()=>repFit());}
 async function openReport(mode){const f=(current&&current.files||[]).find(x=>x.fileId===REPORT_FILE);if(!f)return;const btn=document.querySelector(`[data-rep-open="${mode}"]`);const old=btn?btn.textContent:'';if(btn){btn.textContent='กำลังโหลด…';btn.disabled=true;}
  try{const bytes=await aesOpen(dek,await getFile('f/'+f.fid+'.enc'));const data=JSON.parse(new TextDecoder().decode(bytes));
   $('#viewerBody').innerHTML='';$('#viewerBody').hidden=true;$('#viewerDl').hidden=true;$('#viewerOpen').hidden=true;repBig=false;$('#repTabs').hidden=false;$('#repHint').hidden=false;$('#viewerPrint').hidden=false;$('#repHost').hidden=false;
   $('#detail').hidden=true;$('#viewer').hidden=false;rep=data;repMode=mode==='poster'?'poster':'a4';window.scrollTo(0,0);repRender();history.pushState({viewer:1},'',location.hash+'-r');}
  catch{alert('เปิดสรุปแฟ้มไม่สำเร็จ (ไฟล์อาจยังซิงก์ไม่เสร็จ)');}finally{if(btn){btn.textContent=old;btn.disabled=false;}}}
 // พิมพ์ / บันทึก PDF: A4 แนวนอน ย่อให้พอดี 1 แผ่น (แบบเดียวกับในคอม) — มือถือเลือก "บันทึกเป็น PDF" ในหน้าพิมพ์
 function repPrint(){const root=$('#repHost').shadowRoot;const el=root&&root.querySelector('.nx-report');if(!el)return;
  if(!printSheet){printSheet=new CSSStyleSheet();printSheet.replaceSync(`@page{size:A4 landscape;margin:4mm}@media print{html,body{background:#fff!important;margin:0!important;padding:0!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}body>*:not(main),main>*:not(#viewer),#viewer>*:not(#repHost){display:none!important}main,#viewer{margin:0!important;padding:0!important;max-width:none!important;border:0!important;box-shadow:none!important;background:#fff!important}#repHost{display:block!important;width:${PAGE_W}px!important;border:0!important;border-radius:0!important;overflow:visible!important}}`);}
  if(!document.adoptedStyleSheets.includes(printSheet))document.adoptedStyleSheets=[...document.adoptedStyleSheets,printSheet];
  repFit(1);const z=Math.min(1,(PAGE_H-34)/el.scrollHeight,(PAGE_W-30)/el.scrollWidth);repFit(Math.floor(z*1000)/1000);
  const done=()=>{window.removeEventListener('afterprint',done);repFit();};window.addEventListener('afterprint',done);setTimeout(()=>{try{window.print()}catch{}},60);}
 // แตะที่สรุป = ขยายอ่านง่าย (เลื่อนซ้าย-ขวาได้) / แตะอีกครั้ง = ย่อพอดีจอ
 $('#repHost').addEventListener('click',()=>{if(!rep)return;repBig=!repBig;repFit();});
 $('#repTabs').addEventListener('click',e=>{const b=e.target.closest('[data-rep]');if(!b||!rep)return;repMode=b.dataset.rep;repRender();});
 $('#viewerPrint').addEventListener('click',repPrint);
 window.addEventListener('resize',()=>{if(rep&&!$('#repHost').hidden)repFit();});

 // ---------- R37: จำเครื่องนี้ — เปิดด้วย Face ID / สแกนนิ้ว / รหัสเครื่อง (WebAuthn) ----------
 // แบบหลัก (PRF): กุญแจข้อมูลถูกห่อด้วยค่าลับที่ได้จาก Face ID ของเครื่องนี้เท่านั้น — ไม่มีรหัสเว็บเก็บในเครื่อง
 // เครื่องที่ไม่รองรับ PRF: เก็บกุญแจแบบดึงออกไม่ได้ (non-extractable) ใน IndexedDB และต้องผ่าน Face ID/รหัสเครื่องก่อนใช้ทุกครั้ง
 // ยังต้องล็อกอิน Microsoft อยู่เหมือนเดิม • เปลี่ยนรหัสเว็บในคอม = ต้องใส่รหัสใหม่ 1 ครั้ง
 const PK='nx-pk',PK_SKIP='nx-pk-skip';let pkPending=null;
 const pkGet=()=>{try{const o=JSON.parse(LS.get(PK)||'null');return o&&o.v===1&&o.cred?o:null}catch{return null}};
 const pkHostOk=()=>!!(window.PublicKeyCredential&&navigator.credentials&&window.isSecureContext&&!/^[\d.]+$|^\[/.test(location.hostname));
 async function pkAvail(){if(!pkHostOk())return false;try{return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()}catch{return false}}
 const rnd=n=>crypto.getRandomValues(new Uint8Array(n));
 async function pkWrapKey(prf){const base=await crypto.subtle.importKey('raw',prf,'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new TextEncoder().encode('nexus-web-pk-v1'),info:new TextEncoder().encode('dek-wrap')},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
 async function pkAssert(credId,salt){const pk={challenge:rnd(32),allowCredentials:[{type:'public-key',id:credId}],userVerification:'required',timeout:60000};if(salt)pk.extensions={prf:{eval:{first:salt}}};
  const a=await navigator.credentials.get({publicKey:pk});if(!a)throw Error('cancel');const x=a.getClientExtensionResults?a.getClientExtensionResults():{};
  return x&&x.prf&&x.prf.results&&x.prf.results.first?new Uint8Array(x.prf.results.first):null;}
 function pkDb(){return new Promise((ok,no)=>{const q=indexedDB.open('nexus-web-pk',1);q.onupgradeneeded=()=>q.result.createObjectStore('k');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});}
 async function pkIdb(op,val){const db=await pkDb();try{return await new Promise((ok,no)=>{const tx=db.transaction('k',op==='get'?'readonly':'readwrite');const st=tx.objectStore('k');const q=op==='get'?st.get('dek'):op==='del'?st.delete('dek'):st.put(val,'dek');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);});}finally{db.close();}}
 async function pkEnable(){const raw=SS.get('nx-dek');if(!raw)throw Error('locked');const dekRaw=b64d(raw);let credId,salt,prf=null;
  if(pkPending){({credId,salt}=pkPending);}else{salt=rnd(32);
   const c=await navigator.credentials.create({publicKey:{rp:{name:'NEXUS'},user:{id:rnd(16),name:'nexus-web',displayName:'NEXUS เว็บ'},challenge:rnd(32),pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
    authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'preferred',userVerification:'required'},timeout:60000,attestation:'none',extensions:{prf:{eval:{first:salt}}}}});
   if(!c)throw Error('cancel');credId=new Uint8Array(c.rawId);const x=c.getClientExtensionResults?c.getClientExtensionResults():{};
   if(x.prf&&x.prf.results&&x.prf.results.first)prf=new Uint8Array(x.prf.results.first);else if(!(x.prf&&x.prf.enabled))salt=null;}
  if(salt&&!prf){try{prf=await pkAssert(credId,salt);}catch(err){pkPending={credId,salt};throw Object.assign(Error('again'),{again:true});}if(!prf)salt=null;}
  pkPending=null;
  if(prf){const k=await pkWrapKey(prf);LS.set(PK,JSON.stringify({v:1,mode:'prf',cred:b64e(credId),salt:b64e(salt),blob:b64e(await aesSeal(k,dekRaw))}));}
  else{await pkIdb('put',await importDek(dekRaw));LS.set(PK,JSON.stringify({v:1,mode:'key',cred:b64e(credId)}));}
  LS.del(PK_SKIP);}
 async function pkUnlock(){const s=pkGet();if(!s)throw Error('none');const cred=b64d(s.cred);
  if(s.mode==='prf'){const prf=await pkAssert(cred,b64d(s.salt));if(!prf)throw Error('prf');const raw=await aesOpen(await pkWrapKey(prf),b64d(s.blob));dek=await importDek(raw);SS.set('nx-dek',b64e(raw));}
  else{await pkAssert(cred,null);const k=await pkIdb('get');if(!k)throw Error('nokey');dek=k;SS.set('nx-dek-k','1');}}
 async function pkForget(){LS.del(PK);pkPending=null;try{await pkIdb('del')}catch{}}
 function pkUi(){const has=!!pkGet();for(const id of ['pkBtn','pkOr','pkForget']){const el=$('#'+id);if(el)el.hidden=!has;}}
 async function pkOfferShow(){const o=$('#pkOffer');if(!o)return;o.hidden=true;if(pkGet()||LS.get(PK_SKIP)||!SS.get('nx-dek'))return;if(await pkAvail()){$('#pkMsg').textContent='';$('#pkOn').textContent='เปิดใช้';o.hidden=false;}}
 $('#pkBtn').addEventListener('click',async()=>{const m=$('#unlockMsg'),b=$('#pkBtn');b.disabled=true;m.textContent='กำลังตรวจ Face ID / รหัสเครื่อง…';
  try{await pkUnlock();}catch(err){b.disabled=false;m.textContent=err&&err.name==='NotAllowedError'?'ยกเลิก หรือหมดเวลา — กดใหม่ หรือใส่รหัสเว็บ':(err&&(err.name==='OperationError'||err.message==='nokey'||err.message==='prf'))?'ใช้ Face ID ไม่ได้ในเครื่องนี้แล้ว — ใส่รหัสเว็บ 1 ครั้ง แล้วเปิดใช้ใหม่':'เปิดไม่สำเร็จ: '+(err&&err.message);if(err&&(err.name==='OperationError'||err.message==='nokey'||err.message==='prf')){await pkForget();pkUi();}return;}
  try{await loadIndex();m.textContent='';b.disabled=false;afterOpen();}
  catch(err){b.disabled=false;dek=null;SS.del('nx-dek');SS.del('nx-dek-k');if(err.name==='OperationError'){await pkForget();pkUi();m.textContent='รหัสเว็บถูกเปลี่ยนในคอม — ใส่รหัสใหม่ 1 ครั้ง แล้วเปิดใช้ Face ID อีกครั้ง';}else{m.textContent=err.status===401?'ต้องเข้าสู่ระบบ Microsoft ใหม่':'เปิดไม่สำเร็จ: '+err.message;if(err.status===401)show('signin');}}});
 $('#pkForget').addEventListener('click',async()=>{await pkForget();pkUi();$('#unlockMsg').textContent='ปิดการเปิดด้วย Face ID ในเครื่องนี้แล้ว';});
 $('#pkOn').addEventListener('click',async()=>{const m=$('#pkMsg'),b=$('#pkOn');b.disabled=true;m.textContent='ทำตามที่มือถือขึ้น (Face ID / สแกนนิ้ว / รหัสเครื่อง)…';
  try{await pkEnable();$('#pkOffer').hidden=true;$('#searchMsg').textContent='🔐 เปิดใช้แล้ว — ครั้งต่อไปกด "เปิดด้วย Face ID" ได้เลย';}
  catch(err){if(err&&err.again){m.textContent='แตะ "ยืนยันอีกครั้ง" เพื่อจบการตั้งค่า';b.textContent='ยืนยันอีกครั้ง';}else{pkPending=null;m.textContent=err&&err.name==='NotAllowedError'?'ยกเลิกแล้ว — กด "เปิดใช้" ใหม่ได้':err&&err.name==='InvalidStateError'?'เครื่องนี้ตั้งไว้แล้ว — กด "ไม่ต้อง" แล้วลองใหม่ภายหลัง':'ตั้งค่าไม่สำเร็จ: '+(err&&err.message);}}
  finally{b.disabled=false;}});
 $('#pkSkip').addEventListener('click',()=>{LS.set(PK_SKIP,'1');pkPending=null;$('#pkOffer').hidden=true;});

 $('#msLogin').addEventListener('click',login);
 $('#signout').addEventListener('click',()=>{for(const k of ['nx-at','nx-exp','nx-dek','nx-dek-k'])SS.del(k);LS.del('nx-rt');LS.del(PK);try{indexedDB.deleteDatabase('nexus-web-pk')}catch{}location.assign(`${AUTH}/logout?post_logout_redirect_uri=${encodeURIComponent(REDIRECT)}`);});
 $('#lock').addEventListener('click',()=>{SS.del('nx-dek');SS.del('nx-dek-k');dek=null;index=null;for(const u of fileCache.values())URL.revokeObjectURL(u);fileCache.clear();show('unlock');});
 $('#unlockForm').addEventListener('submit',async e=>{e.preventDefault();const m=$('#unlockMsg');m.textContent='กำลังถอดรหัส…';
  try{await unlock($('#pw').value);$('#pw').value='';await loadIndex();m.textContent='';afterOpen();}
  catch(err){$('#pw').value='';m.textContent=err.status===401?'ต้องเข้าสู่ระบบ Microsoft ใหม่':err.status===404?'ยังไม่พบข้อมูลใน OneDrive — ตั้งรหัสเว็บในคอมก่อน':err.name==='OperationError'?'รหัสไม่ถูกต้อง (ตรวจว่าพิมพ์ภาษาอังกฤษ/ตัวเลขตรงกับที่ตั้งในคอม)':'เปิดไม่สำเร็จ: '+err.message;if(err.status===401)show('signin');}});
 $('#searchForm').addEventListener('submit',e=>{e.preventDefault();search();});
 $('#filters').addEventListener('click',e=>{const tb=e.target.closest('[data-tfilter]');if(tb){typeFilter=tb.dataset.tfilter;SS.set('nx-tfilter',typeFilter);$('#q').value='';renderFilters();search();return;}const b=e.target.closest('[data-filter]');if(!b)return;statusFilter=b.dataset.filter;SS.set('nx-filter',statusFilter);$('#q').value='';renderFilters();search();});
 $('#kinds')?.addEventListener('click',e=>{const b=e.target.closest('[data-kind]');if(!b)return;kind=b.dataset.kind;SS.set('nx-kind',kind);$('#q').value='';renderFilters();search();});
 $('#results').addEventListener('click',e=>{const t=e.target.closest('button[data-tid]');if(t)return openTarget(t.dataset.tid);const b=e.target.closest('button[data-id]');if(b)open(b.dataset.id);});
 $('#files').addEventListener('click',e=>{const rp=e.target.closest('[data-rep-open]');if(rp)return openReport(rp.dataset.repOpen);const v=e.target.closest('[data-view]');if(v)return viewFile(+v.dataset.view,false);const d=e.target.closest('[data-dl]');if(d)return viewFile(+d.dataset.dl,true);});
 $('#edit').addEventListener('submit',e=>{if(e.target.id==='editForm'){e.preventDefault();saveEdit(e.target);}});
 $('#edit').addEventListener('change',e=>{if(e.target.name==='work'){const l=$('#edit [data-end]');if(l)l.hidden=e.target.value!=='สิ้นสุด';}
  if(e.target.name==='photo'){const img=$('#edit [data-photo-prev]');const f=e.target.files&&e.target.files[0];if(img){if(img.src)URL.revokeObjectURL(img.src);if(f){img.src=URL.createObjectURL(f);img.hidden=false;}else{img.removeAttribute('src');img.hidden=true;}}}});
 $('#edit').addEventListener('click',e=>{if(e.target.closest('[data-edit-close]'))setEditOpen(false);});
 $('#editBtn').addEventListener('click',()=>setEditOpen(true));
 $('#back').addEventListener('click',()=>history.back());
 $('#viewerBack').addEventListener('click',()=>history.back());
 window.addEventListener('popstate',()=>{closeSheet();if(!$('#viewer').hidden){$('#viewer').hidden=true;$('#viewerBody').innerHTML='';repClear();$('#detail').hidden=false;return;}if(!location.hash&&index){show('search');search();}});
 $('#lineShare').addEventListener('click',()=>openSheet());
 $('#shareText').addEventListener('click',()=>{if(!current)return;closeSheet();window.open('https://line.me/R/share?text='+encodeURIComponent(current.text),'_blank','noopener');});
 $('#shareImage').addEventListener('click',()=>shareImage());
 $('#shareClose').addEventListener('click',closeSheet);
 $('#shareSheet').addEventListener('click',e=>{if(e.target.id==='shareSheet')closeSheet();});
 $('#copy').addEventListener('click',async()=>{if(!current)return;let ok=false;try{await navigator.clipboard.writeText(current.text);ok=true}catch{}
  if(!ok){const ta=document.createElement('textarea');ta.value=current.text;ta.className='offscreen';document.body.append(ta);ta.select();try{ok=document.execCommand('copy')}catch{}ta.remove();}
  $('#copy').textContent=ok?'คัดลอกแล้ว ✓':'คัดลอกไม่ได้';setTimeout(()=>$('#copy').textContent='คัดลอก',1800);});
 function afterOpen(){show('search');renderFilters();$('#q').value=SS.get('nx-q')||'';search();lastLoad=Date.now();pkOfferShow();}

 // ---------- R31: ข้อมูลสดเหมือนเครื่องเดียวกับคอม ----------
 // กลับมาเปิดหน้าเว็บ (สลับแอป/ปลดล็อกจอ) หรือเปิดค้างไว้ทุก 5 นาที → ดึงข้อมูลล่าสุดเงียบ ๆ ไม่ต้องกดรีเฟรช
 let lastLoad=0,refreshing=null;
 async function refresh(manual){
  if(!dek||!index||refreshing)return refreshing;if(!manual&&Date.now()-lastLoad<60000)return;
  const btn=$('#refresh');if(btn&&manual){btn.disabled=true;btn.textContent='กำลังอัปเดต…';}
  refreshing=(async()=>{const oldAt=index.at;try{
    await loadIndex();lastLoad=Date.now();thumbUrl.clear();
    if(!$('#search').hidden){const y=window.scrollY;renderFilters();search();window.scrollTo(0,y);}
    else if(!$('#detail').hidden&&current&&!current.isTarget&&$('#edit').hidden){const r=index.records.find(x=>String(x.id)===String(current.id));if(r){const changed=r.html!==current.html||JSON.stringify(r.cl||null)!==JSON.stringify(current.cl||null)||(r.pend||0)!==(current.pend||0);current=r;if(changed){const y=window.scrollY;await renderDetail();window.scrollTo(0,y);}}}
    if(manual&&btn)btn.textContent=index.at!==oldAt?'✓ อัปเดตแล้ว':'✓ ล่าสุดแล้ว';
   }catch(err){if(manual&&btn)btn.textContent=err.status===401?'ต้องเข้าสู่ระบบใหม่':'อัปเดตไม่ได้';}
   finally{refreshing=null;if(btn&&manual)setTimeout(()=>{btn.disabled=false;btn.textContent='🔄 อัปเดต';},1500);}})();
  return refreshing;}
 $('#refresh').addEventListener('click',()=>refresh(true));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh(false);});
 window.addEventListener('focus',()=>refresh(false));
 setInterval(()=>{if(!document.hidden)refresh(false);},5*60*1000);

 async function boot(){
  if(!local&&!C.clientId){show('setup');return;}
  try{if(!local)await handleRedirect();}catch(err){$('#signinMsg').textContent='เข้าสู่ระบบไม่สำเร็จ: '+err.message;}
  if(!local&&!(await accessToken())){if(LS.get('nx-rt-at')&&LS.get('nx-scope')!==SCOPE)$('#signinMsg').textContent='เว็บรุ่นใหม่แก้ข้อมูลได้แล้ว — เข้าสู่ระบบอีกครั้ง แล้วกด “ยอมรับ” สิทธิ์ใหม่';show('signin');return;}
  if(await restoreDek()){try{await loadIndex();afterOpen();return;}catch{}}
  show('unlock');$('#pw').focus();
 }
 boot();
 // v2.2.2: ให้ tools.js ใช้ไฟล์เข้ารหัสได้ (รหัสกล้องต้องใส่รหัสเว็บซ้ำก่อนเปิด)
 async function verifyPw(pw){try{const k=JSON.parse(new TextDecoder().decode(await getFile('key.json')));const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  const kek=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:b64d(k.salt),iterations:k.iter},base,{name:'AES-GCM',length:256},false,['decrypt']);await aesOpen(kek,b64d(k.blob));return true;}catch{return false;}}
 window.NEXUS_WEB_K={verifyPw,openEnc:async rel=>JSON.parse(new TextDecoder().decode(await gunzip(await aesOpen(dek,await getFile(rel))))),meta:()=>(index&&index.meta)||{},records:()=>(index?index.records:[]),open:id=>open(id),esc,loadImg,bars};
 window.NEXUS_WEB={state:()=>({unlocked:!!dek,records:index?index.records.length:0,targets:targets().length,statuses:index?[...new Set(index.records.map(r=>r.s.status))]:[]}),outbox:()=>localInbox.slice(),current:()=>current&&{id:current.id,pend:current.pend||0,e:current.e}};
})();
