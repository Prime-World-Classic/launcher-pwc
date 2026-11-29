// «Вход на телефоне»: QR-код со ссылкой на мобильный сайт билдов и чата (репозиторий pw-mobile-web,
// pw-classic.ru/m) и одноразовым кодом входа. Камера телефона открывает ссылку — сайт сразу
// входит в этот аккаунт (pw-api user.phoneCode / user.phoneLogin, objects/phoneLogin.js).
// Код живёт 5 минут; окно само берёт новый, пока открыто.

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
    const codeView = DOM({ style: 'phone-login-code' }, '······');
    const timerView = DOM({ style: 'phone-login-timer' });
    const linkView = DOM({ style: 'phone-login-link' }, PhoneLogin.siteUrl());
    const error = DOM({ style: 'phone-login-error' });
    let expires = 0;
    let loading = false;

    const tick = () => {
      if (!root.isConnected) return PhoneLogin.stop();
      const left = Math.max(0, Math.round((expires - Date.now()) / 1000));
      timerView.textContent = Lang.text('phoneLoginExpires').replace('{time}', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
      if (left <= 0 && !loading) refresh();
    };

    const refresh = async () => {
      loading = true;
      error.textContent = '';
      qrBox.classList.add('phone-login-qr--loading');
      try {
        const { code, ttl } = await App.api.request('user', 'phoneCode', {});
        const url = `${PhoneLogin.siteUrl()}#c=${code}`;
        const canvas = QR.canvas(url, { scale: 6, margin: 3 });
        // размер задаёт окно (CSS .phone-login-qr). position:static — против «#castle-body canvas
        // { position: absolute }» из castle.css (для 3D-сцены): иначе QR растягивается по окну и вылезает
        canvas.style.cssText = 'position:static;display:block;width:100%;height:100%;image-rendering:pixelated';
        qrBox.replaceChildren(canvas);
        codeView.textContent = code;
        expires = Date.now() + (Number(ttl) || 300) * 1000 - 5000;
      } catch (e) {
        error.textContent = String(e?.message ?? e);
        expires = Date.now() + 15000; // повтор через 15 с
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
        { domaudio: domAudioPresets.bigButton, style: 'castle-menu-item-button', event: ['click', () => refresh()] },
        Lang.text('phoneLoginNewCode'),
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
    refresh();
    PhoneLogin.timer = setInterval(tick, 1000);
    return root;
  }
}
