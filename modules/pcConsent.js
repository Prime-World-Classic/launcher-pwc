import { DOM } from './dom.js';
import { Lang } from './lang.js';
import { NativeAPI } from './nativeApi.js';
import { NetAdapters } from './netAdapters.js';
import { domAudioPresets } from './domAudioPresets.js';

// Согласие на отчёт о ПК: окно при регистрации и при первом входе аккаунта на этом ПК.
// Требование включается на сервере отдельно для mm и mmtest (pw-api objects/pcConsent.js,
// приходит в user.agreementUrl). Пока согласия нет, данные о ПК не собираются и не
// отправляются; отказ закрывает лаунчер.
export class PcConsent {
  // Редакция текста окна. Сервер принимает согласие только на свою текущую редакцию.
  static REVISION = 2;
  static KEY = 'pwc-pc-report-consent';
  static open = null;
  // Последний ответ сервера о требовании (user.agreementUrl); null — узнать не удалось.
  static caps = null;
  // Логин, для которого сейчас идёт вход или открыт замок.
  static login = '';
  // Согласия, принятые в этом запуске, но ещё не подтверждённые сервером (неверный пароль,
  // занятый ник): в localStorage пишем только после успешного входа или регистрации.
  static accepted = new Set();

  static norm(login) {
    return `${login || ''}`.trim().toLowerCase();
  }

  static load() {
    try {
      const data = JSON.parse(localStorage.getItem(PcConsent.KEY) || '{}');
      return data && typeof data === 'object' ? data : {};
    } catch {
      return {};
    }
  }

  static stored(login) {
    return Number(PcConsent.load()[PcConsent.norm(login)]) >= PcConsent.REVISION;
  }

  static given(login) {
    return PcConsent.stored(login) || PcConsent.accepted.has(PcConsent.norm(login));
  }

  static remember(login) {
    const data = PcConsent.load();
    data[PcConsent.norm(login)] = PcConsent.REVISION;
    PcConsent.accepted.delete(PcConsent.norm(login));
    try {
      localStorage.setItem(PcConsent.KEY, JSON.stringify(data));
    } catch {}
  }

  static prefetch() {
    NativeAPI.getCacheIndex();
    if (NativeAPI.status) NetAdapters.load(NativeAPI.childProcess, NativeAPI.platform);
  }

  // Требование неизвестно (сбой сети) — считаем, что согласие нужно.
  static required(caps) {
    return caps == null || !!caps.pcConsent?.required;
  }

  // Сервер ждёт более новую редакцию, чем знает этот лаунчер.
  static outdated(caps) {
    return Number(caps?.pcConsent?.revision || 0) > PcConsent.REVISION;
  }

  // Можно ли сейчас собирать и отправлять данные о ПК (nativeApi.js, stats.js).
  static allowed() {
    if (PcConsent.login && PcConsent.given(PcConsent.login)) return true;
    return PcConsent.caps != null && !PcConsent.required(PcConsent.caps) && !PcConsent.outdated(PcConsent.caps);
  }

  /**
   * Перед регистрацией или входом по паролю. Возвращает номер редакции для запроса
   * (pcConsent) или 0, если согласие не нужно и не давалось. При отказе лаунчер закрывается.
   */
  static async beforeReport(login, caps) {
    PcConsent.login = login;
    PcConsent.caps = caps;
    if (PcConsent.outdated(caps)) throw Lang.text('pcConsentOutdated');
    if (PcConsent.given(login)) {
      PcConsent.prefetch();
      return PcConsent.REVISION;
    }
    if (!PcConsent.required(caps)) {
      PcConsent.prefetch();
      return 0;
    }
    await PcConsent.ask();
    PcConsent.accepted.add(PcConsent.norm(login));
    PcConsent.prefetch();
    return PcConsent.REVISION;
  }

  /**
   * Уже вошедший аккаунт (сохранённая сессия при запуске, вход через Steam/Яндекс):
   * до первого отчёта спрашиваем и сообщаем серверу (user.pcConsent). false — отчёт не слать.
   */
  static async afterLogin(login, caps, api) {
    PcConsent.login = login;
    PcConsent.caps = caps;
    if (caps == null || PcConsent.outdated(caps)) return false; // требование не узнали — отчёт не шлём
    if (PcConsent.stored(login)) {
      PcConsent.prefetch();
      return true;
    }
    if (!PcConsent.given(login)) {
      if (!PcConsent.required(caps)) {
        PcConsent.prefetch();
        return true;
      }
      await PcConsent.ask();
      PcConsent.accepted.add(PcConsent.norm(login));
    }
    try {
      await api.request('user', 'pcConsent', { revision: PcConsent.REVISION });
    } catch (error) {
      // Сервер не записал (или старый сервер без метода): при необходимости спросим снова.
      console.warn('pcConsent', error);
      return !PcConsent.required(caps);
    }
    PcConsent.remember(login);
    PcConsent.prefetch();
    return true;
  }

  // Окно с текстом редакции (вид — как в макете владельца: своя панель поверх всего,
  // не Splash, чтобы другие окна его не перекрыли). Промис выполняется только при
  // «Принять»; «Отказаться и выйти» закрывает лаунчер (мимо сворачивания в трей).
  static ask() {
    if (PcConsent.open) return PcConsent.open;
    PcConsent.open = new Promise((resolve) => {
      const T = (k) => Lang.text(k);
      let overlay;
      const button = (label, run) => DOM({ tag: 'button', style: 'pc-consent__btn', domaudio: domAudioPresets.bigButton, event: ['click', run] }, label);
      overlay = DOM(
        { style: 'pc-consent' },
        DOM(
          { style: 'pc-consent__panel' },
          DOM({ style: 'pc-consent__title' }, T('pcConsentTitle')),
          DOM({ style: 'pc-consent__rev' }, `${T('pcConsentRevision')} ${PcConsent.REVISION}`),
          DOM(
            { style: 'pc-consent__body' },
            DOM({ tag: 'p' }, T('pcConsentIntro')),
            DOM({ tag: 'ul' }, DOM({ tag: 'li' }, T('pcConsentItem1')), DOM({ tag: 'li' }, T('pcConsentItem2')), DOM({ tag: 'li' }, T('pcConsentItem3'))),
            DOM({ tag: 'p' }, T('pcConsentStored')),
            DOM({ tag: 'p' }, T('pcConsentChecks')),
            DOM({ tag: 'p' }, T('pcConsentRefuse')),
            DOM({ tag: 'p' }, T('pcConsentNoSend')),
          ),
          DOM(
            { style: 'pc-consent__buttons' },
            button(T('pcConsentDecline'), () => {
              if (NativeAPI.exit() === false) window.close(); // без NW (браузер) — просто закрыть окно
            }),
            button(T('pcConsentAccept'), () => {
              overlay.remove();
              PcConsent.open = null;
              resolve();
            }),
          ),
        ),
      );
      document.body.append(overlay);
    });
    return PcConsent.open;
  }
}
