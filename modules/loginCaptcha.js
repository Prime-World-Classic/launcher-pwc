// Один протокол входа для замка и мобильного сайта. Пароль живёт только до конца запроса.
export async function passwordLogin(api, credentials, text) {
  let data = { ...credentials, loginCaptcha: 1 };
  for (;;) {
    const result = await api.request('user', 'authorization', data);
    if (!result.loginChallenge) return result;
    const challenge = result.loginChallenge;
    const answer = await askCaptcha(challenge, text);
    if (!answer) return null;
    data = { ...data, challengeId: challenge.id, answer };
  }
}

function askCaptcha(challenge, text) {
  const dialog = document.createElement('dialog');
  dialog.className = 'login-captcha';
  const heading = document.createElement('div');
  heading.className = 'login-box-forma-title auth-window-title';
  heading.id = 'login-captcha-heading';
  heading.textContent = text('loginCaptchaHeading');
  dialog.setAttribute('aria-labelledby', heading.id);
  const form = document.createElement('form');
  form.className = 'login-box-forma-inputs';
  const label = document.createElement('label');
  if (challenge.wrong) label.className = 'retry';
  label.textContent = text(challenge.wrong ? 'loginCaptchaRetry' : 'loginCaptchaTitle');
  const img = document.createElement('img');
  img.src = 'data:image/png;base64,' + challenge.file;
  img.alt = text('loginCaptchaTitle');
  const input = document.createElement('input');
  input.autocapitalize = 'characters';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.required = true;
  input.autocorrect = 'off';
  label.append(img, input);
  const buttons = document.createElement('div');
  const cancel = document.createElement('button');
  const submit = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = text('loginCaptchaCancel');
  submit.type = 'submit';
  submit.textContent = text('loginCaptchaSubmit');
  cancel.className = 'login-box-forma-button login-box-forma-button--steam';
  submit.className = 'login-box-forma-button';
  // Алфавит и noRepeat из pw-api/objects/loginGuard.js. Фильтруем до ограничения длины при вставке.
  submit.disabled = true;
  function filterAnswer() {
    const raw = input.value;
    const cursor = input.selectionStart;
    const letters = part => [...new Set(part.replace(/[^A-HJ-NP-Z]/gi, '').toUpperCase())];
    const suffix = letters(raw.slice(cursor)).slice(0, 5).join('');
    const prefix = letters(raw.slice(0, cursor)).filter(c => !suffix.includes(c)).slice(0, 5 - suffix.length).join('');
    const value = prefix + suffix;
    if (value !== raw) {
      input.value = value;
      input.setSelectionRange(prefix.length, prefix.length);
    }
    submit.disabled = value.length !== 5;
  }
  input.oninput = event => {
    if (!event.isComposing) filterAnswer();
  };
  input.oncompositionend = filterAnswer;
  buttons.append(cancel, submit);
  form.append(heading, label, buttons);
  dialog.append(form);
  document.body.append(dialog);
  return new Promise((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue);
    };
    cancel.onclick = () => dialog.close();
    form.onsubmit = (event) => {
      event.preventDefault();
      if (!submit.disabled) dialog.close(input.value);
    };
    dialog.showModal();
    input.focus();
  });
}
