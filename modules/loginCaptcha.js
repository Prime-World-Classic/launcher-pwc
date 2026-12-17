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
  dialog.style.cssText = 'margin:auto;padding:22px;max-width:92vw;box-sizing:border-box;border:1px solid #bc9f63;border-radius:12px;background:#162535;color:#fff;font:16px sans-serif;text-align:center;box-shadow:0 10px 50px #0009';
  const form = document.createElement('form');
  form.style.cssText = 'display:grid;gap:14px;justify-items:center;max-width:290px';
  const label = document.createElement('label');
  label.textContent = text(challenge.wrong ? 'loginCaptchaRetry' : 'loginCaptchaTitle');
  const img = document.createElement('img');
  img.src = 'data:image/png;base64,' + challenge.file;
  img.alt = text('loginCaptchaTitle');
  img.style.cssText = 'display:block;width:200px;max-width:100%;margin:12px auto;border-radius:6px';
  const input = document.createElement('input');
  input.style.cssText = 'width:180px;padding:8px;background:white;color:#152536;text-align:center;font:22px monospace;letter-spacing:5px;text-transform:uppercase;border-radius:5px;user-select:text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.required = true;
  input.maxLength = 5;
  input.pattern = '[a-zA-Z]{5}';
  label.append(img, input);
  const buttons = document.createElement('div');
  const cancel = document.createElement('button');
  const submit = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = text('loginCaptchaCancel');
  submit.type = 'submit';
  submit.textContent = text('loginCaptchaSubmit');
  for (const button of [cancel, submit]) {
    button.style.cssText = 'margin:3px;padding:9px 14px;border-radius:6px;color:white;background:#36516b;cursor:pointer;font:15px sans-serif';
  }
  submit.style.background = '#126456';
  buttons.append(cancel, submit);
  form.append(label, buttons);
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
      dialog.close(input.value);
    };
    dialog.showModal();
    input.focus();
  });
}
