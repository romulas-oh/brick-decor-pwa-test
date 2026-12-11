/* Private synthetic browser-local preview. Not a production security boundary. */
(function(){'use strict';
const blocked=()=>toast('Customer trial: shared accounts and remote signing are deferred. Use fictional records and manual signed-evidence approval.');
window.BD198_LOCAL_TEST=true;
V11_SESSION=null;V11_PROFILE=null;
v11Api=async function(){throw Error('Backend disabled in the customer trial.');};
v11FetchEsignStatuses=async function(){return [];};
window.v11ManualStatusCheck=blocked;
generateCustomerLink=blocked;
window.v14CreateDocumentEsign=blocked;
window.v11SignOut=blocked;
const base=layout;
layout=function(){base.apply(this,arguments);const n=document.querySelector('.side .note');if(n)n.innerHTML='<b>v0.19.8 Customer Trial R3</b><br>TEST ONLY — local browser storage. No shared data, real account security or cross-device signing. Use fictional transactions only. Do not share private master data.';};
P.users=()=>head('Users & Access','Demo roles only — actual staff login and permissions will be connected after approval.','Users')+'<div class="warnbox">Use the existing user selector to switch demo roles. These are simulations, not confidential access controls.</div>';
// Keep all role switching and original local business handlers; do not fake server confirmations.
const baseSave=save,key='bd-v198-customer-trial-r1';let last=localStorage.getItem(key),resetting=false;const originalReset=reset;reset=function(){if(localStorage.getItem(key)!==last)return toast('Another tab changed trial data. Refresh before resetting.');resetting=true;try{return originalReset.apply(this,arguments);}finally{resetting=false;}};
save=function(){try{if(localStorage.getItem(key)!==last&&!(resetting&&localStorage.getItem(key)===null))throw Error('Another tab changed trial data. Refresh before saving.');const result=baseSave.apply(this,arguments);last=localStorage.getItem(key);return result;}catch(e){if($('toast'))toast('Local save failed: '+e.message);throw e;}};
try{for(const name of ['BD198TrialMaster','BD198R3']){if(typeof window[name]?.install!=='function')throw Error('Required startup module '+name+' did not initialise'+(window.BD198StartupError?' — '+window.BD198StartupError:''));}window.BD198TrialMaster.install();window.BD198R3.install();const params=new URLSearchParams(location.search);if(params.has('docsign')){document.body.textContent='Cross-device document signing is deferred. Return to the main trial URL.';return;}if(params.has('sign')){window.BD198R3.renderSign(params.get('sign'));return;}v11RestoreAppBody();show('dashboard');document.title='Brick & Decor v0.19.8 Customer Trial R3';}catch(e){console.error(e);document.body.textContent='TRIAL STARTUP FAILED: '+e.message;}
})();
