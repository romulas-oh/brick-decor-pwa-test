/* Brick & Decor v0.19.0: email-free staff creation, password onboarding, My Profile.
 * User identity and password verification remain in Supabase Auth, not localStorage.
 * Frontend onboarding gate is UX only; backend authorization/RLS remains authoritative.
 */
(function () {
  'use strict';
  const $id = id => document.getElementById(id);
  const escapeText = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const forceChange = () => typeof V11_SESSION !== 'undefined' && V11_SESSION?.user?.app_metadata?.bd_force_password_change === true;
  const passwordFields = prefix => `
    <div class="v190PwFields">
      <label>Current ${prefix ? 'temporary ' : ''}password<input id="v190_current" type="password" autocomplete="current-password" required></label>
      <label>New password (at least 12 characters)<input id="v190_new" type="password" autocomplete="new-password" minlength="12" required></label>
      <label>Confirm new password<input id="v190_confirm" type="password" autocomplete="new-password" minlength="12" required></label>
    </div>`;

  function showMandatory() {
    const name = typeof V11_PROFILE !== 'undefined' ? V11_PROFILE?.name || V11_PROFILE?.email || 'Staff' : 'Staff';
    document.body.innerHTML = `<main class="v11AuthShell"><section class="v11AuthCard v190Setup">
      <div class="v11AuthBrand"><div class="v11AuthMark">B&amp;D</div><b>BRICK &amp; DECOR</b></div>
      <h1>Set your private password</h1><p>Welcome, ${escapeText(name)}. This is your first sign-in with a temporary password. Choose your own password before using Brick &amp; Decor.</p>
      ${passwordFields(true)}
      <div id="v190_msg" class="v11AuthMsg" role="alert" aria-live="polite"></div>
      <button id="v190_submit" class="btn p" type="button" onclick="v190SubmitPassword()">Save Password</button>
      <button class="btn" type="button" onclick="v11SignOut()">Sign Out</button>
    </section></main>`;
  }

  // v0.18.x may redirect Viewer staff to a bootstrap screen before startApp.
  // Enforce first-login password setup after profile loading for every role.
  if (typeof v11AfterLogin === 'function') {
    const originalAfterLogin = v11AfterLogin;
    v11AfterLogin = async function () {
      if (!forceChange()) return originalAfterLogin.apply(this, arguments);
      try {
        await v11LoadProfile();
        if (!V11_PROFILE?.active) throw new Error('This staff account is inactive.');
        showMandatory();
      } catch (e) {
        v11RenderLogin(e?.message || 'Unable to load staff profile.');
      }
    };
  }

  const originalStart = v11StartApp;
  v11StartApp = function () {
    if (forceChange()) { showMandatory(); return; }
    return originalStart.apply(this, arguments);
  };

  const originalLogin = v11RenderLogin;
  v11RenderLogin = function () {
    const result = originalLogin.apply(this, arguments);
    const email = $id('v11_email');
    if (email) {
      email.placeholder = 'Staff login ID (email format)';
      if (email.previousElementSibling?.tagName === 'LABEL') email.previousElementSibling.textContent = 'Staff Login ID';
    }
    return result;
  };

  const originalLayout = layout;
  layout = function () {
    const result = originalLayout.apply(this, arguments);
    if (typeof V11_PROFILE === 'undefined' || !V11_PROFILE || forceChange()) return result;
    const host = document.querySelector('.top .v11BackendUser');
    if (!host || host.querySelector('#v190_my_profile')) return result;
    const button = document.createElement('button');
    button.id = 'v190_my_profile';
    button.type = 'button';
    button.className = 'btn s';
    button.textContent = 'My Profile';
    button.addEventListener('click', () => window.v190OpenProfile());
    const signOut = Array.from(host.querySelectorAll('button')).find(b => b.getAttribute('onclick') === 'v11SignOut()');
    host.insertBefore(button, signOut || host.lastElementChild);
    return result;
  };

  window.v190OpenProfile = function () {
    if (!V11_PROFILE || !V11_SESSION?.access_token) return;
    modal(`<div class="v190Profile"><h2>My Profile</h2>
      <p class="small">Your Brick &amp; Decor staff account. Changing your password does not send an email.</p>
      <div class="v190ProfileSummary"><div><b>Name</b><span>${escapeText(V11_PROFILE.name || '-')}</span></div>
      <div><b>Login ID</b><span>${escapeText(V11_PROFILE.email || '-')}</span></div>
      <div><b>Role</b><span>${escapeText(V11_PROFILE.role || '-')}</span></div></div>
      <h3>Change Password</h3>${passwordFields(false)}
      <div id="v190_msg" class="v11AuthMsg" role="alert" aria-live="polite"></div>
      <div class="actions"><button class="btn" type="button" onclick="closeModal()">Cancel</button>
      <button id="v190_submit" class="btn p" type="button" onclick="v190SubmitPassword()">Change Password</button></div>
      </div>`);
  };

  window.v190SubmitPassword = async function () {
    const current = $id('v190_current')?.value || '';
    const next = $id('v190_new')?.value || '';
    const confirm = $id('v190_confirm')?.value || '';
    const msg = $id('v190_msg');
    const button = $id('v190_submit');
    const showError = message => { if (msg) { msg.textContent = message; msg.className = 'v11AuthMsg show'; } };
    if (!current) return showError('Enter your current password.');
    if (next.length < 12 || next.length > 128) return showError('New password must be 12–128 characters.');
    if (next !== confirm) return showError('New passwords do not match.');
    if (next === current) return showError('Choose a password different from the temporary/current password.');
    if (button) { button.disabled = true; button.textContent = 'Updating…'; }
    try {
      const response = await v11Api('/functions/v1/user-admin', {
        method: 'POST', body: { action: 'change_own_password', current_password: current, new_password: next }, auth: true,
      });
      if (!response?.ok) throw new Error('Password update was not confirmed.');
      for (const id of ['v190_current', 'v190_new', 'v190_confirm']) { if ($id(id)) $id(id).value = ''; }
      // Sign out so the next login loads fresh app_metadata. Do not retain temporary credentials.
      await v11SignOut();
      if (typeof v11RenderLogin === 'function') v11RenderLogin('Password updated. Sign in using your new password.');
    } catch (error) {
      showError(error?.message || 'Password update failed.');
      if (button) { button.disabled = false; button.textContent = forceChange() ? 'Save Password' : 'Change Password'; }
    }
  };

  const originalOpenUser = window.v18OpenUser;
  if (typeof originalOpenUser === 'function') {
    window.v18OpenUser = function (id = '') {
      const result = originalOpenUser.apply(this, arguments);
      if (!id) {
        const mode = $id('v18_mode');
        if (mode) {
          const invitation = mode.querySelector('option[value="invite"]');
          if (invitation) invitation.remove();
          mode.value = 'temporary_password';
          if (typeof window.v18ModeChanged === 'function') window.v18ModeChanged();
          const description = document.createElement('small');
          description.textContent = 'No invitation email will be sent. Staff must change the password at first sign-in.';
          mode.parentElement?.appendChild(description);
        }
        const password = $id('v18_password');
        if (password) {
          password.minLength = 12;
          password.placeholder = 'At least 12 characters';
        }
        const email = $id('v18_email');
        if (email) {
          const label = email.parentElement?.querySelector('label');
          if (label) label.textContent = 'Staff Login ID (email format)';
        }
      }
      return result;
    };
  }

  const originalUsers = P.users;
  if (typeof originalUsers === 'function') {
    P.users = function () {
      return originalUsers.apply(this, arguments).replace(/>Reset Password<\/button>/g, '>Set Temporary Password</button>');
    };
  }
  if (typeof window.v18ResetPassword === 'function') {
    window.v18ResetPassword = function (id) {
      if (V11_PROFILE?.role !== 'Superadmin') return;
      if (!/^[0-9a-f-]{36}$/i.test(String(id))) return;
      modal(`<h2>Set Temporary Password</h2>
        <p class="small">Use this only for a staff member who has forgotten their password. No email will be sent.</p>
        <div class="field"><label>New temporary password (at least 12 characters)</label>
          <input id="v190_reset_password" type="password" minlength="12" autocomplete="new-password"></div>
        <div id="v190_reset_msg" class="v11AuthMsg" role="alert" aria-live="polite"></div>
        <div class="actions"><button class="btn" type="button" onclick="closeModal()">Cancel</button>
          <button id="v190_reset_button" class="btn p" type="button" onclick="v190ConfirmReset('${id}')">Set Temporary Password</button></div>`);
    };
  }

  window.v190ConfirmReset = async function (id) {
    const password = $id('v190_reset_password')?.value || '';
    const msg = $id('v190_reset_msg');
    const button = $id('v190_reset_button');
    if (password.length < 12 || password.length > 128) {
      if (msg) { msg.textContent = 'Temporary password must be 12–128 characters.'; msg.className = 'v11AuthMsg show'; }
      return;
    }
    if (!window.confirm('Reset this staff account password? The staff member will need to change it at their next login.')) return;
    if (button) { button.disabled = true; button.textContent = 'Updating…'; }
    try {
      const response = await v11Api('/functions/v1/user-admin', {
        method: 'POST', body: { action: 'reset_staff_password', user_id: id, password }, auth: true,
      });
      if (!response?.ok) throw new Error('Password reset not confirmed.');
      if ($id('v190_reset_password')) $id('v190_reset_password').value = '';
      closeModal();
      toast('Temporary password set. Give it privately to the staff member. They must change it after signing in.');
    } catch (error) {
      if (msg) { msg.textContent = error?.message || 'Unable to set password.'; msg.className = 'v11AuthMsg show'; }
      if (button) { button.disabled = false; button.textContent = 'Set Temporary Password'; }
    }
  };

  const css = document.createElement('style');
  css.textContent = `.v190Setup{max-width:540px;width:min(94vw,540px);margin:auto}
    .v190PwFields{display:grid;grid-template-columns:1fr;gap:12px;margin:12px 0 18px}
    .v190PwFields label{display:grid;gap:6px;font-weight:650;font-size:13px}
    .v190PwFields input{width:100%;min-height:42px;border:1px solid #cbd5e1;border-radius:9px;padding:10px}
    .v190Profile{width:min(92vw,630px);max-width:100%;margin:auto}
    .v190ProfileSummary{display:grid;gap:8px;background:#f8fafc;padding:13px;border-radius:9px;margin:12px 0 18px}
    .v190ProfileSummary>div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px}
    .v190ProfileSummary b{font-size:12px;color:#475569}.v190ProfileSummary span{overflow-wrap:anywhere}
    .v190Setup .btn{margin:5px 8px 5px 0}
    @media(max-width:650px){.v190Profile{width:100%}.v190ProfileSummary>div{display:grid}}`;
  document.head.appendChild(css);
})();
