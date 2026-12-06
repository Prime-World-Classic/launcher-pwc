// «Вход на телефоне»: QR-код со ссылкой на мобильный сайт билдов и чата (репозиторий pw-mobile-web,
// pw-classic.ru/m) и одноразовым кодом входа. Камера телефона открывает ссылку — сайт сразу
// входит в этот аккаунт (pw-api user.phoneCode / user.phoneLogin, objects/phoneLogin.js).
// Защита от стрима: окно открывается со скрытым кодом и даже не запрашивает его — код берётся
// только по кнопке «Показать код». Код живёт 5 минут; истёк — окно снова прячет его (не берёт
// новый само), чтобы забытое открытым на стриме окно не показывало свежие коды.

import { App } from './app.js';
import { DOM } from './dom.js';
import { Lang } from './lang.js';
import { QR } from './qr.js';
import { domAudioPresets } from './domAudioPresets.js';

// сайт на том же крае, к которому подключён лаунчер; остальные (Cloudflare и т. п.) — основной
const SITE_BY_WS = {
  'wss://pw-classic.ru': 'https://pw-classic.ru/m/',
  'wss://pw-classic-backup.ru': 'https://pw-classic-backup.ru/m/',
};
const DEFAULT_SITE = 'https://pw-classic.ru/m/';
const HIDDEN_CODE = '••••••';

export class PhoneLogin {
  static timer = 0;

  static siteUrl() {
    let host = '';
    try {
      host = String(App.api?.connectionInfo?.().host || '').trim();
    } catch {}
    return SITE_BY_WS[host] || DEFAULT_SITE;
  }

  static stop() {
    clearInterval(PhoneLogin.timer);
    PhoneLogin.timer = 0;
  }

  static view() {
    PhoneLogin.stop();
    const qrBox = DOM({ style: 'phone-login-qr' });
    const codeView = DOM({ style: 'phone-login-code' }, HIDDEN_CODE);
    const timerView = DOM({ style: 'phone-login-timer' });
    const linkView = DOM({ style: 'phone-login-link' }, PhoneLogin.siteUrl());
    const error = DOM({ style: 'phone-login-error' });
    const toggleLabel = DOM({ tag: 'span' });
    let expires = 0;
    let loading = false;
    let shown = false;

    // заглушка вместо QR, пока код скрыт: нажатие — показать
    const cover = () => DOM(
      { style: 'phone-login-cover', event: ['click', () => show()] },
      DOM({ style: 'phone-login-cover-eye' }),
      DOM({ style: 'phone-login-cover-text' }, Lang.text('phoneLoginHiddenHint')),
    );

    const hide = () => {
      shown = false;
      expires = 0;
      qrBox.classList.remove('phone-login-qr--loading');
      qrBox.replaceChildren(cover());
      codeView.textContent = HIDDEN_CODE;
      codeView.classList.add('phone-login-code--hidden');
      timerView.textContent = '';
      error.textContent = '';
      toggleLabel.textContent = Lang.text('phoneLoginShow');
    };

    const tick = () => {
      if (!root.isConnected) return PhoneLogin.stop();
      if (!shown || loading || !expires) return;
      const left = Math.max(0, Math.round((expires - Date.now()) / 1000));
      timerView.textContent = Lang.text('phoneLoginExpires').replace('{time}', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
      if (left <= 0) hide();
    };

    const show = async () => {
      if (loading) return;
      loading = true;
      shown = true;
      error.textContent = '';
      toggleLabel.textContent = Lang.text('phoneLoginHide');
      qrBox.classList.add('phone-login-qr--loading');
      try {
        const { code, ttl } = await App.api.request('user', 'phoneCode', {});
        if (!shown || !root.isConnected) return;
        const url = `${PhoneLogin.siteUrl()}#c=${code}`;
        const canvas = QR.canvas(url, { scale: 6, margin: 3 });
        // размер задаёт окно (CSS .phone-login-qr). position:static — против «#castle-body canvas
        // { position: absolute }» из castle.css (для 3D-сцены): иначе QR растягивается по окну и вылезает
        canvas.style.cssText = 'position:static;display:block;width:100%;height:100%;image-rendering:pixelated';
        qrBox.replaceChildren(canvas);
        codeView.textContent = code;
        codeView.classList.remove('phone-login-code--hidden');
        expires = Date.now() + (Number(ttl) || 300) * 1000 - 5000;
      } catch (e) {
        hide();
        error.textContent = String(e?.message ?? e);
      } finally {
        loading = false;
        qrBox.classList.remove('phone-login-qr--loading');
        tick();
      }
    };

    const root = DOM(
      { id: 'wcastle-menu', style: ['wcastle-menu--quest-bg', 'phone-login'] },
      DOM({ style: 'title-modal' }, DOM({ style: 'title-modal-text' }, Lang.text('phoneLoginTitle'))),
      DOM({ style: 'phone-login-text' }, Lang.text('phoneLoginText')),
      qrBox,
      DOM({ style: 'phone-login-code-caption' }, Lang.text('phoneLoginCodeCaption')),
      codeView,
      timerView,
      linkView,
      error,
      DOM(
        { domaudio: domAudioPresets.bigButton, style: 'castle-menu-item-button', event: ['click', () => (shown ? hide() : show())] },
        toggleLabel,
      ),
      DOM(
        { domaudio: domAudioPresets.bigButton, style: ['castle-menu-item-button', 'castle-menu-item-button--red'], event: ['click', async () => {
          PhoneLogin.stop();
          const { Window } = await import('./window.js');
          Window.show('main', 'menu');
        }] },
        Lang.text('back'),
      ),
    );
    hide();
    PhoneLogin.timer = setInterval(tick, 1000);
    return root;
  }
}
