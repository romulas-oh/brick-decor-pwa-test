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
layout=function(){base.apply(this,arguments);const n=document.querySelector('.side .note');if(n)n.innerHTML='<b>v0.19.8 Customer Trial R2</b><br>TEST ONLY — local browser storage. No shared data, real account security or live customer signing. Use fictional transactions only. Do not share private master data.';};
P.users=()=>head('Users & Access','Demo roles only — actual staff login and permissions will be connected after approval.','Users')+'<div class="warnbox">Use the existing user selector to switch demo roles. These are simulations, not confidential access controls.</div>';
// Keep all role switching and original local business handlers; do not fake server confirmations.
const baseSave=save;
save=function(){try{return baseSave.apply(this,arguments);}catch(e){toast('Local save failed. Browser storage may be full. Do not close or refresh until data is exported.');throw e;}};
if(new URLSearchParams(location.search).has('sign')||new URLSearchParams(location.search).has('docsign')){document.body.textContent='Customer trial: remote signing is disabled. Return to the main trial URL.';return;}
try{window.BD198TrialMaster.install();v11RestoreAppBody();show('dashboard');document.title='Brick & Decor v0.19.8 Customer Trial R2';}catch(e){console.error(e);document.body.textContent='TRIAL STARTUP FAILED: '+e.message;}
})();
