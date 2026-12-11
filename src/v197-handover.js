/* Brick & Decor v0.19.7 — room-based handover. Local application only.
 * Keep existing S.dos/items schema readable; room metadata is additive. */
(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=x=>String(x??'').trim();
const key=x=>text(x).toLocaleLowerCase('en-SG');
const room=x=>text(x)||'General';
const lines=x=>safe(x).replace(/\r\n|\r|\n/g,'<br>');
const arg=x=>safe(JSON.stringify(x));
const issued=(s,d)=>!!(d&&(d.docLocked||d.issuedAt||(s.documentEsign||[]).some(r=>r.no===d.id)));
const locked=(s,d)=>!!(d&&(d.signed||d.status==='Handover Completed'||issued(s,d)));
const readable=(p,d,can)=>!!(p&&(!d||d.p===p.id&&d.co===p.co)&&can(p));
const editable=(s,p,d,can)=>readable(p,d,can)&&!['Closed','Closure Requested'].includes(p.status)&&!locked(s,d);
function grouped(d){
 const list=[],by=new Map();
 for(const [index,it] of (d?.items||[]).entries()){
  const name=room(it.room),k=key(name);if(!by.has(k)){const notes=(d.bd197RoomNotes||[]).find(r=>key(r.room)===k);const g={room:name,notes:text(notes?.notes),items:[]};by.set(k,g);list.push(g);}
  by.get(k).items.push({...it,index});
 }
 return list;
}
function suggestions(quotes,p){
 const seen=new Set(),out=[];
 for(const q of quotes||[]){
  if(q.p!==p.id||q.co!==p.co||q.status!=='Accepted')continue;
  const label=q.clientApproval?.approvedRevision;if(!label)continue;
  const snaps=(q.versionSnapshots||[]).filter(s=>s.v===label&&!s.legacy);if(snaps.length!==1)continue;
  for(const it of snaps[0].items||[]){const a=text(it.area),k=key(a);if(a&&!seen.has(k)){out.push(a);seen.add(k);}}
 }
 return out;
}
// Customer trial: copy work scope from the exact approved frozen revision, never the working quote.
function approvedGroups(quotes,p){
 const accepted=(quotes||[]).filter(q=>q.p===p.id&&q.co===p.co&&q.status==='Accepted');
 const groups=[],by=new Map();
 for(const q of accepted){
  const rev=q.clientApproval?.approvedRevision;
  const snaps=rev?(q.versionSnapshots||[]).filter(x=>x.v===rev&&!x.legacy):[];
  if(snaps.length!==1||!Array.isArray(snaps[0].items))return {groups:[],warning:'Approved quotation revision is missing or ambiguous. Review it before importing; no working quotation items were copied.'};
  for(const [n,it] of snaps[0].items.entries()){
   const type=key(it.pricingType||'Amount');
   if(type==='optional'||it.isLumpCharge||type.startsWith('lump sum:'))continue;
   const r=room(it.area),name=text(it.name),details=text(it.desc??it.description),quantity=it.qty!=null&&text(it.qty)?'Quantity: '+text(it.qty)+(text(it.unit)?' '+text(it.unit):''):'',section=text(it.section);
   const description=[details,quantity,section?'Work section: '+section:''].filter(Boolean).join('\n');
   if(!name||name.length>300||r.length>120||description.length>2000)return {groups:[],warning:'An approved quotation item exceeds handover field limits or has no name. Review the quotation before copying; no items were truncated.'};
   const k=key(r);if(!by.has(k)){const g={room:r,notes:'',items:[]};by.set(k,g);groups.push(g);}
   by.get(k).items.push({name,description,done:false,sourceRef:JSON.stringify([q.id,rev,n])});
  }
 }
 if(groups.length>80||groups.reduce((a,g)=>a+g.items.length,0)>500)return {groups:[],warning:'Approved scope exceeds handover limits. Split it into separate handovers; no items were copied.'};
 return {groups,warning:groups.length?'':'No eligible approved quotation work items found. You can add a manual checklist.'};
}
function checkedText(s,max,label,required=false){s=text(s);if((required&&!s)||s.length>max)throw Error(label+' is required or exceeds '+max+' characters.');return s;}
function build(old,data){
 const description=checkedText(data.description,2000,'Handover description'),receiver=checkedText(data.receiver,200,'Receiver',true),date=text(data.date);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw Error('Enter a valid handover date.');
 const consultantSignature=checkedText(data.consultantSignature,200,'Consultant / Designer'),managerSignature=checkedText(data.managerSignature,200,'Manager');
 if(!Array.isArray(data.groups)||!data.groups.length||data.groups.length>80)throw Error('Add at least one room (maximum 80).');
 const seen=new Set(),indices=new Set(),items=[],bd197RoomNotes=[];
 for(const g of data.groups){
  const r=checkedText(g.room,120,'Room / Area',true),k=key(r);if(seen.has(k))throw Error('Use each room name only once: '+r);seen.add(k);
  const notes=checkedText(g.notes,2000,'Room remarks');if(notes)bd197RoomNotes.push({room:r,notes});
  if(!Array.isArray(g.items)||!g.items.length)throw Error('Add at least one checklist item for '+r+'.');
  for(const row of g.items){
   const name=checkedText(row.name,300,'Checklist item',true),description=checkedText(row.description,2000,'Item description');let prior;
   if(row.index!==''&&row.index!==null&&row.index!==undefined){const i=Number(row.index);if(!Number.isInteger(i)||i<0||i>=(old?.items||[]).length||indices.has(i))throw Error('Invalid or duplicated checklist item reference. Reopen handover.');indices.add(i);prior=old.items[i];}
   const same=!!prior&&room(prior.room)===r&&text(prior.name)===name&&text(prior.description)===description;
   items.push({...clone(prior||{}),room:r,name,description,done:same&&!!prior.done,...(row.sourceRef?{bd197SourceRef:row.sourceRef}:{})});
   if(items.length>500)throw Error('Maximum 500 checklist items.');
  }
 }
 const scope=d=>JSON.stringify({description:text(d?.description),items:(d?.items||[]).map(i=>[room(i.room),text(i.name),text(i.description)]),notes:(d?.bd197RoomNotes||[]).map(n=>[room(n.room),text(n.notes)]),receiver:text(d?.receiver),date:text(d?.date),consultantSignature:text(d?.consultantSignature),managerSignature:text(d?.managerSignature)});
 const result={receiver,date,description,consultantSignature,managerSignature,items,bd197RoomNotes,bd197Version:1};
 const changed=!old||scope(old)!==scope(result)||items.some((it,i)=>!!it.done!==!!old.items?.[i]?.done);
 result.acknowledged=!changed&&items.every(i=>i.done)&&data.acknowledged===true;
 return result;
}
function printChecklist(d){
 const gs=grouped(d);return `${text(d.description)?`<h3>Handover Description</h3><p style="overflow-wrap:anywhere">${lines(d.description)}</p>`:''}<h3>Handover Checklist</h3><table style="width:100%;border-collapse:collapse;table-layout:fixed"><thead><tr><th style="width:78%;text-align:left">Item / Description</th><th style="width:22%">Completed</th></tr></thead><tbody>${gs.map(g=>`<tr style="break-after:avoid;page-break-after:avoid"><td colspan="2" style="background:#f4eee3;font-weight:700;overflow-wrap:anywhere">${safe(g.room)}${g.notes?`<div style="font-weight:400;font-size:12px">${lines(g.notes)}</div>`:''}</td></tr>${g.items.map(i=>`<tr style="break-inside:avoid;page-break-inside:avoid"><td style="overflow-wrap:anywhere">${safe(i.name)}${text(i.description)?`<div style="font-size:12px;margin-top:3px">${lines(i.description)}</div>`:''}</td><td style="text-align:center">${i.done?'Yes':'No'}</td></tr>`).join('')}`).join('')}</tbody></table>`;
}
const api={grouped,suggestions,approvedGroups,build,printChecklist,locked,issued,editable,readable};root.BD197=api;if(typeof module==='object'&&module.exports)module.exports=api;if(typeof document==='undefined')return;
let pending=null;
const find=id=>S.dos.find(d=>d.id===id),project=id=>S.projects.find(p=>p.id===id),can=()=>canP;
function reject(){toast('Handover is read-only, issued, or outside your permitted case.');return false;}
function permission(p,d){return editable(S,p,d,can());}
function transact(fn){const before=clone(S);try{fn();save();return true;}catch(e){S=before;toast(e.message||'Unable to save handover.');return false;}}
const input=(cls,label,val='',max=120)=>`<label class="field"><span>${safe(label)}</span><input class="${cls}" maxlength="${max}" value="${safe(val)}"></label>`;
const area=(cls,label,val='',rows=2)=>`<label class="field"><span>${safe(label)}</span><textarea class="${cls}" maxlength="2000" rows="${rows}">${safe(val)}</textarea></label>`;
function itemHtml(it={}){return `<div class="bd197-item" data-index="${Number.isInteger(it.index)?it.index:''}" data-source-ref="${safe(it.bd197SourceRef||it.sourceRef||'')}"><div class="bd197-item-fields">${input('bd197-name','Checklist item',it.name,300)}${area('bd197-desc','Description (optional)',it.description)}</div><div class="bd197-item-bottom"><span class="small">${it.done?'Previously checked — unchanged items keep their status.':'Not checked'}</span><button type="button" class="btn s" onclick="BD197.removeItem(this)">Remove item</button></div></div>`;}
function groupHtml(g={room:'',notes:'',items:[{}]}){return `<section class="bd197-room-edit"><div class="bd197-room-top">${input('bd197-room','Room / Area',g.room)}<button type="button" class="btn s" onclick="BD197.removeRoom(this)">Remove room</button></div>${area('bd197-notes','Room remarks (optional)',g.notes)}<div class="bd197-items">${g.items.map(itemHtml).join('')}</div><button type="button" class="btn s" onclick="BD197.addItem(this)">+ Add checklist item</button></section>`;}
function open(p,d){
 if(!permission(p,d))return reject();
 const approved=approvedGroups(S.quotes,p);
 pending={pid:p.id,id:d?.id||null,baseline:JSON.stringify(S),rooms:suggestions(S.quotes,p),approved};
 const groups=d?grouped(d):approved.groups.length?approved.groups:[{room:'General',notes:'',items:[{}]}];
 modal(`<div class="bd197-form"><h2>${d?'Edit Handover Details':'New DO / Handover'}</h2><div class="form">${field('bd197_receiver','Receiver / Customer',d?.receiver||p.client||'')}${field('bd197_date','Handover Date',d?.date||today(),'date')}${v08TextArea('bd197_description','Handover Description',d?.description||'')}${field('bd197_consult','Consultant / Designer',d?.consultantSignature||uname(p.idUser))}${field('bd197_manager','Manager',d?.managerSignature||uname(p.pm))}${v08Select('bd197_ack','Client Acknowledgement',['Pending','Acknowledged'],d?.acknowledged?'Acknowledged':'Pending')}</div><div class="sectionToolbar"><div><h3>Checklist by Room / Area</h3><p class="small">${approved.warning?safe(approved.warning):'Checklist follows the approved quotation revision, including descriptions and quantities. Add or edit items as needed.'} Scope changes reset acknowledgement; changed items must be checked again.</p></div><div class="tableActions"><button type="button" class="btn s" onclick="BD197.addRoom()">+ Add room</button>${approved.groups.length?'<button type="button" class="btn s" onclick="BD197.suggestRooms()">Add missing approved quotation items</button>':''}</div></div><div id="bd197_rooms">${(groups.length?groups:[{room:'General',notes:'',items:[{}]}]).map(groupHtml).join('')}</div><div class="actions bd197-actions"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="BD197.submit()">${d?'Save Changes':'Create'}</button></div></div>`);
}
function roomNodes(){return [...($('bd197_rooms')?.querySelectorAll('.bd197-room-edit')||[])];}
function addRoom(name=''){const el=$('bd197_rooms');if(!el||roomNodes().length>=80)return toast('Maximum 80 rooms.');el.insertAdjacentHTML('beforeend',groupHtml({room:name,notes:'',items:[{}]}));}
function suggestRooms(){
 if(!pending||!pending.approved.groups.length)return;
 const nodes=roomNodes();
 const blank=n=>!n.querySelector('.bd197-notes').value.trim()&&[...n.querySelectorAll('.bd197-item')].every(it=>!it.dataset.index&&!it.dataset.sourceRef&&!it.querySelector('.bd197-name').value.trim()&&!it.querySelector('.bd197-desc').value.trim());
 if(nodes.length===1&&key(nodes[0].querySelector('.bd197-room').value)==='general'&&blank(nodes[0]))nodes[0].remove();
 const refs=new Set(),existing=new Map(),signature=(r,n,d)=>JSON.stringify([key(r),text(n),text(d)]);
 for(const node of roomNodes())for(const it of node.querySelectorAll('.bd197-item')){
  if(it.dataset.sourceRef)refs.add(it.dataset.sourceRef);
  else {const k=signature(node.querySelector('.bd197-room').value,it.querySelector('.bd197-name').value,it.querySelector('.bd197-desc').value);existing.set(k,(existing.get(k)||0)+1);}
 }
 let added=0;const missing=[];
 for(const g of pending.approved.groups){const items=[];for(const it of g.items){if(refs.has(it.sourceRef))continue;const k=signature(g.room,it.name,it.description),count=existing.get(k)||0;if(count){existing.set(k,count-1);continue;}items.push(it);}if(items.length)missing.push({...g,items});}
 const rooms=roomNodes();const existingCount=rooms.reduce((n,g)=>n+g.querySelectorAll('.bd197-item').length,0);
 const newRooms=missing.filter(g=>!rooms.some(n=>key(n.querySelector('.bd197-room').value)===key(g.room))).length;
 if(rooms.length+newRooms>80||existingCount+missing.reduce((n,g)=>n+g.items.length,0)>500)return toast('Adding these items would exceed handover limits. Nothing added.');
 for(const g of missing){const node=roomNodes().find(n=>key(n.querySelector('.bd197-room').value)===key(g.room));if(node){const list=node.querySelector('.bd197-items');for(const it of [...list.querySelectorAll('.bd197-item')])if(!it.dataset.index&&!it.dataset.sourceRef&&!it.querySelector('.bd197-name').value.trim()&&!it.querySelector('.bd197-desc').value.trim())it.remove();list.insertAdjacentHTML('beforeend',g.items.map(itemHtml).join(''));}else $('bd197_rooms').insertAdjacentHTML('beforeend',groupHtml(g));added+=g.items.length;}
 toast(added?'Added '+added+' approved quotation items. Existing items kept.':'All approved quotation items are already listed.');
}
function addItem(btn){const list=btn.closest('.bd197-room-edit')?.querySelector('.bd197-items');if(list)list.insertAdjacentHTML('beforeend',itemHtml());}
function removeRoom(btn){btn.closest('.bd197-room-edit')?.remove();}
function removeItem(btn){btn.closest('.bd197-item')?.remove();}
function formData(){return {receiver:$('bd197_receiver').value,date:$('bd197_date').value,description:$('bd197_description').value,consultantSignature:$('bd197_consult').value,managerSignature:$('bd197_manager').value,acknowledged:$('bd197_ack').value==='Acknowledged',groups:roomNodes().map(g=>({room:g.querySelector('.bd197-room').value,notes:g.querySelector('.bd197-notes').value,items:[...g.querySelectorAll('.bd197-item')].map(it=>({index:it.dataset.index,sourceRef:it.dataset.sourceRef||'',name:it.querySelector('.bd197-name').value,description:it.querySelector('.bd197-desc').value}))}))};}
function nextId(p){const base=docNo('D',p.co),m=/^(.*-)(\d+)$/.exec(base);if(!m)throw Error('Unexpected handover numbering');const used=new Set([...S.dos.map(x=>x.id),...(S.documentEsign||[]).map(x=>x.no)]);let id=base,n=Number(m[2]);while(used.has(id)){if(++n>999999)throw Error('Handover number range exhausted');id=m[1]+String(n).padStart(m[2].length,'0');}return id;}
function submit(){if(!pending)return;const p=project(pending.pid),d=pending.id?find(pending.id):null;if((pending.id&&!d)||!permission(p,d))return reject();if(JSON.stringify(S)!==pending.baseline)return toast('Case data changed. Reopen the handover before saving.');let changes,id;try{changes=build(d,formData());id=d?.id||nextId(p);}catch(e){return toast(e.message);}
 if(!transact(()=>{if(d){Object.assign(d,changes);delete d.lastPreviewHtml;}else S.dos.push({id,p:p.id,co:p.co,status:'Draft',signed:false,...changes});activity(p,d?'Handover details updated':'DO / Handover created',id);} ))return;
 pending=null;closeModal();caseSub='handover';show(active);}
function checklistHtml(d,canEdit){return `${text(d.description)?`<div class="bd197-description"><b>Handover description</b><div>${lines(d.description)}</div></div>`:''}${grouped(d).map(g=>`<section class="bd197-room-view"><div class="bd197-room-title"><b>${safe(g.room)}</b><span class="small">${g.items.filter(i=>i.done).length}/${g.items.length} completed</span></div>${g.notes?`<div class="small bd197-room-notes">${lines(g.notes)}</div>`:''}<div class="handoverChecklist">${g.items.map(i=>`<label class="handoverCheck"><input type="checkbox" ${i.done?'checked':''} ${canEdit?'':'disabled'} onchange="toggleHandoverItem(${arg(d.id)},${i.index},this.checked)"><span>${safe(i.name)}${text(i.description)?`<small class="bd197-check-desc">${lines(i.description)}</small>`:''}</span></label>`).join('')}</div></section>`).join('')}`;}
function render(p){if(!readable(p,null,can()))return '<p class="small">No access to this case.</p>';const rows=v10SortLatest(S.dos.filter(d=>d.p===p.id&&d.co===p.co));return `<div class="sectionToolbar"><div><h3>DO / Handover</h3><p class="small">Latest DO / Handover appears first.</p></div>${permission(p,null)?`<button class="btn p" onclick="newHandover(${arg(p.id)})">+ New DO / Handover</button>`:''}</div>${rows.map(d=>{const edit=permission(p,d);return `<div class="handoverCard"><div class="handoverHeader"><div><b>${safe(d.id)}</b> ${pill(d.status)}<div class="compactMeta">Receiver: ${safe(d.receiver||'-')} • Date: ${safe(d.date||'-')}</div></div><div class="tableActions">${edit?`<button class="btn s" onclick="editHandover(${arg(d.id)})">Edit Details</button>`:''}<button class="btn s" onclick="printDO(${arg(d.id)})">Preview / Print</button>${edit?`<button class="btn s g" onclick="completeHandover(${arg(d.id)})">Complete Handover</button>`:''}</div></div>${!edit?'<p class="small">Read-only handover.</p>':''}${checklistHtml(d,edit)}<div class="signGrid"><div class="signBox"><b>Client Acknowledgement</b><br>${d.acknowledged?'Acknowledged':'Pending'}</div><div class="signBox"><b>Consultant / Designer</b><br>${safe(d.consultantSignature||uname(p.idUser)||'-')}</div><div class="signBox"><b>Manager</b><br>${safe(d.managerSignature||uname(p.pm)||'-')}</div></div></div>`;}).join('')||'<p class="small">No DO / handover record yet.</p>'}`;}
function toggle(id,n,checked){const d=find(id),p=project(d?.p);if(!d||!permission(p,d)||!Number.isInteger(n)||!d.items?.[n]||typeof checked!=='boolean'){reject();show(active);return;}if(!!d.items[n].done===checked)return;if(transact(()=>{d.items[n].done=checked;d.acknowledged=false;delete d.lastPreviewHtml;}))show(active);else show(active);}
function complete(id){const d=find(id),p=project(d?.p);if(!d||!permission(p,d))return reject();if(!d.items?.length||!d.items.every(i=>i.done))return toast('Complete the handover checklist first.');if(!d.acknowledged)return toast('Client acknowledgement is required before completion.');if(transact(()=>{d.status='Handover Completed';d.signed=true;if(!['Closed','Closure Requested'].includes(p.status))p.status='Handover Completed';activity(p,'Handover completed',`${d.id} • ${d.receiver}`);} ))show(active);}
Object.assign(api,{open,submit,addRoom,suggestRooms,addItem,removeRoom,removeItem,render,checklistHtml,toggle,complete});
doHtml=render;newHandover=pid=>open(project(pid),null);editHandover=id=>{const d=find(id);return d?open(project(d.p),d):reject();};saveNewHandover=()=>submit();saveHandoverEdit=()=>submit();toggleHandoverItem=toggle;completeHandover=complete;
const basePrint=printDO;printDO=function(id){const d=find(id),p=project(d?.p);if(!d||!readable(p,d,can()))return reject();return basePrint(id);};
const css=document.createElement('style');css.textContent=`.bd197-form .field{min-width:0}.bd197-form .field span{display:block;font-size:12px;font-weight:700;margin-bottom:5px}.bd197-room-edit,.bd197-room-view{border:1px solid var(--l,#dedbd4);border-radius:12px;padding:12px;margin:10px 0;min-width:0}.bd197-room-top,.bd197-item-bottom,.bd197-room-title{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.bd197-room-top .field{flex:1 1 180px}.bd197-item{border-top:1px solid var(--l,#dedbd4);padding:10px 0}.bd197-item-fields{display:grid;grid-template-columns:1fr 1.25fr;gap:10px}.bd197-item-fields input,.bd197-item-fields textarea,.bd197-room-edit input,.bd197-room-edit textarea{width:100%;min-width:0;box-sizing:border-box}.bd197-item-bottom{margin-top:4px}.bd197-room-title{background:#f4eee3;color:#443622;padding:8px 10px;border-radius:6px;margin-bottom:8px;overflow-wrap:anywhere}.bd197-room-notes,.bd197-description{margin:8px 0;overflow-wrap:anywhere}.bd197-check-desc{display:block;font-size:12px;color:#626773;margin-top:3px;overflow-wrap:anywhere}.bd197-room-view .handoverCheck{align-items:flex-start;min-width:0;overflow-wrap:anywhere}.bd197-room-view .handoverCheck input{flex:0 0 auto}.bd197-actions{justify-content:flex-end;margin-top:14px}@media(max-width:700px){.bd197-item-fields{grid-template-columns:1fr}.bd197-room-edit,.bd197-room-view{padding:9px}.bd197-actions{flex-wrap:wrap}}`;document.head.appendChild(css);
const baseLayout=layout;layout=function(){baseLayout.apply(this,arguments);const n=document.querySelector('.side .note');if(n)n.innerHTML='<b>v0.19.7 — Room-Based Handover</b><br>Local testing candidate.';};document.title='Brick & Decor PWA v0.19.7';
})(typeof window!=='undefined'?window:globalThis);
