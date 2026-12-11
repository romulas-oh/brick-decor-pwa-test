/* BD198 trial-only private master import. FileReader / local storage only; no network. */
(function(root){'use strict';
const assert=(ok,message)=>{if(!ok)throw Error(message);};
const clone=x=>JSON.parse(JSON.stringify(x));
const key=x=>String(x??'').trim().toLowerCase();
const ids=['CO1','CO2','CO3','CO4'];
const fields=['id','uen','addr','email','phone','bank','paynow'];
function parse(raw,profile){
  assert(typeof raw==='string'&&raw.length<200000,'Select the original private master JSON (maximum 200 KB).');
  const data=JSON.parse(raw);assert(data&&data.format==='BD198_TRIAL_MASTER_R2','Wrong private master format.');
  assert(Array.isArray(data.companies)&&data.companies.length===4&&Array.isArray(data.suppliers)&&data.suppliers.length===72,'Expected four companies and 72 suppliers.');
  const companies=data.companies.map(c=>{assert(c&&ids.includes(c.id)&&fields.every(f=>typeof c[f]==='string'&&c[f].length<=300),'Invalid company details.');return Object.fromEntries(fields.map(f=>[f,c[f]]));});
  assert(new Set(companies.map(c=>c.id)).size===4,'Duplicate company ID.');
  const suppliers=[];let categories=0,configured=0;
  const validRate=r=>r===null||(typeof r==='number'&&Number.isFinite(r)&&r>=0&&r<=100);
  for(const v of data.suppliers){
    assert(v&&typeof v.supplier_key==='string'&&/^V[A-F0-9]{16}$/.test(v.supplier_key)&&typeof v.name==='string'&&v.name.trim()&&Array.isArray(v.categories)&&validRate(v.default_rebate_pct),'Invalid supplier record.');
    const cats=v.categories.map(c=>{assert(c&&typeof c.work_category==='string'&&c.work_category.trim()&&validRate(c.rebate_pct),'Invalid supplier category or rate.');categories++;if(c.rebate_pct!==null)configured++;return {category:c.work_category,rate:c.rebate_pct};});
    const p=profile({id:v.supplier_key,name:v.name,active:true,defaultRate:v.default_rebate_pct,categories:cats},suppliers);
    assert(!suppliers.some(x=>x.id===p.id),'Duplicate supplier ID.');suppliers.push(p);
  }
  assert(categories===73&&configured===62,'Expected 73 category rows and 62 configured rebates.');
  return {companies,suppliers,categories,configured};
}
function plan(state,data){
  assert(state&&Array.isArray(state.companies),'Trial master not initialized.');
  const next=clone(state);const existing=next.bd198Suppliers||[];assert(Array.isArray(existing),'Invalid existing supplier list.');
  // Do not overwrite existing records or supplier invoice snapshots. Imported masters are stable IDs.
  let added=0,retained=0;const merged=existing.slice();
  for(const p of data.suppliers){
    const same=merged.find(x=>x.id===p.id);const byName=merged.find(x=>key(x.name)===key(p.name)&&x.id!==p.id);
    assert(!byName,'Supplier name conflicts with an existing local profile. Resolve the duplicate before importing.');
    if(same){assert(key(same.name)===key(p.name),'Supplier ID conflicts with a different existing profile.');retained++;continue;}merged.push(clone(p));added++;
  }
  // Keep referenced demo profiles; remove untouched R1 samples only.
  const finance=Object.values(next.bd198Finance||{});const invoices=next.sup||[];
  const unusedDemo=p=>['DEMO-V1','DEMO-V2'].includes(p.id)&&/^DEMO ONLY - Supplier [AB]$/.test(p.name)&&!finance.some(r=>r&&r.supplierId===p.id)&&!invoices.some(r=>key(r.supplier)===key(p.name));
  next.bd198Suppliers=merged.filter(p=>!unusedDemo(p));
  for(const c of data.companies){const current=next.companies.find(x=>x.id===c.id);assert(current&&current.uen===c.uen,'Company identity mismatch. No import performed.');
    if(!next.bd198TrialMaster){for(const field of ['addr','email','phone','bank','paynow'])current[field]=c[field];current.paynowVerified=false;}
  }
  next.bd198TrialMaster={format:'BD198_TRIAL_MASTER_R2',importedAt:next.bd198TrialMaster?.importedAt||new Date().toISOString(),supplierCount:72,categoryCount:73,configuredCount:62};
  return {next,added,retained};
}
const api={parse,plan};if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(!root)return;
const allowed=()=>root.BD198_LOCAL_TEST===true&&root.BD198.masterRole(user(),has);
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function open(){if(!allowed())return toast('Switch to the demo Superadmin to import.');modal('<h2>Import private trial master</h2><div class="warnbox">Only import on an authorised device. This browser stores the real master data locally without encryption. Anyone with access to this browser or developer tools can see it. Do not use real customer data or make payments. Do not share the private file publicly.</div><div class="field"><label>BD198_PRIVATE_MASTER_DATA_R2.json</label><input type="file" id="bd198_private_file" accept=".json,application/json"></div><div id="bd198_import_status" class="small"></div><button type="button" class="btn" onclick="closeModal()">Cancel</button> <button type="button" class="btn p" onclick="BD198TrialMaster.importFile()">Import master data</button>');}
let busy=false;
async function importFile(){if(!allowed()||busy)return;const f=$('bd198_private_file')?.files?.[0];if(!f||f.size>200000)return toast('Select the original private master JSON, maximum 200 KB.');busy=true;try{
 const data=parse(await f.text(),root.BD198.profile);assert(allowed(),'Demo role changed. Reopen the import.');const result=plan(S,data);
 if(!confirm('Import 4 company profiles and 72 suppliers into this browser only? Existing cases and saved supplier edits are retained. Never make actual payments from this trial.'))return;
 const before=S;try{S=result.next;save();}catch(e){S=before;throw Error('Import not saved: '+e.message);}
 closeModal();show(active);toast('Master imported: '+result.added+' added, '+result.retained+' existing retained.');
 }catch(e){const status=$('bd198_import_status');if(status)status.textContent=e.message;toast(e.message);}finally{busy=false;}}
function panel(){if(!allowed())return '';const imported=S.bd198TrialMaster,rows=S.bd198Suppliers||[],counts=rows.reduce((a,p)=>{a.categories+=(p.categories||[]).length;a.configured+=(p.categories||[]).filter(c=>c.rate!==null).length;return a;},{categories:0,configured:0});return '<div class="card"><b>Trial master setup</b><p class="small">'+(imported?'Current browser: '+rows.length+' suppliers / '+counts.categories+' category rows / '+counts.configured+' configured rates. Original import: 72 / 73 / 62.':'Import the private JSON once on this browser to restore the original supplier directory and company payment fields.')+'</p><button type="button" class="btn p" onclick="BD198TrialMaster.open()">'+(imported?'Review / re-import private master':'Import private master data')+'</button></div>';}
function install(){for(const tab of ['suppliers','companies']){const base=P[tab];assert(typeof base==='function','Master screen missing: '+tab);P[tab]=function(){return panel()+base.apply(this,arguments);};}}
Object.assign(api,{install,open,importFile});root.BD198TrialMaster=api;
})(typeof window==='undefined'?null:window);
