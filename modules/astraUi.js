import { DOM } from './dom.js';

/*
 * Окна Astra (блок входа в бой, разбор матча): одна разметка, стили внедряются сами —
 * main.css/castle.css не трогаем. Окно поверх всего, закрывается кнопкой или Esc.
 */
export class AstraUi {
  static STYLE_ID = 'astra-ui-style';

  static CSS = `
.astra-modal-back{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:rgba(6,8,14,.62)}
.astra-modal{width:min(560px,calc(100vw - 32px));max-height:calc(100vh - 48px);overflow:auto;box-sizing:border-box;padding:20px 22px;border-radius:12px;
  background:linear-gradient(180deg,#1c2233,#141826);color:#e8ecf6;border:1px solid rgba(140,170,255,.28);box-shadow:0 18px 60px rgba(0,0,0,.55);font-size:15px;line-height:1.45}
.astra-modal--danger{border-color:rgba(255,110,110,.55)}
.astra-modal__title{font-size:19px;font-weight:700;margin:0 0 12px;display:flex;align-items:center;gap:10px}
.astra-modal__badge{font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;background:rgba(140,170,255,.18);color:#b9c8ff}
.astra-modal--danger .astra-modal__badge{background:rgba(255,110,110,.18);color:#ffb3b3}
.astra-modal__item{margin:0 0 12px;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,.05)}
.astra-modal__label{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#93a0c0;margin:8px 0 2px}
.astra-modal__label:first-child{margin-top:0}
.astra-modal__list{margin:4px 0 0;padding-left:18px}
.astra-modal__muted{color:#93a0c0;font-size:13px}
.astra-modal__stats{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}
.astra-modal__stat{flex:1 1 90px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.06);text-align:center}
.astra-modal__stat b{display:block;font-size:18px}
.astra-modal__buttons{display:flex;gap:10px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap}
.astra-modal__btn{cursor:pointer;padding:8px 16px;border-radius:8px;border:1px solid rgba(140,170,255,.4);background:rgba(140,170,255,.16);color:#e8ecf6;font:inherit}
.astra-modal__btn:hover{background:rgba(140,170,255,.28)}
.astra-modal__btn:disabled{opacity:.5;cursor:default}
.astra-modal__btn--plain{background:transparent;border-color:rgba(255,255,255,.18)}
`;

  static injectStyle() {
    if (document.getElementById(AstraUi.STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = AstraUi.STYLE_ID;
    style.textContent = AstraUi.CSS;
    document.head.append(style);
  }

  /**
   * Окно: {id, title, badge, danger, body: [узлы], buttons: [{text, plain, onClick(ctx)}]}.
   * Повторный вызов с тем же id заменяет прежнее окно. → {root, close, setBody, setBusy}.
   */
  static modal({ id, title, badge = 'Astra', danger = false, body = [], buttons = [] }) {
    AstraUi.injectStyle();
    document.getElementById(id)?.remove();
    const content = DOM({ style: 'astra-modal__content' });
    const buttonRow = DOM({ style: 'astra-modal__buttons' });
    const box = DOM(
      { style: danger ? ['astra-modal', 'astra-modal--danger'] : 'astra-modal' },
      DOM({ style: 'astra-modal__title' }, DOM({ style: 'astra-modal__badge' }, badge), DOM({ tag: 'span' }, title)),
      content,
      buttonRow,
    );
    const root = DOM({ id, style: 'astra-modal-back' }, box);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        ctx.close();
      }
    };
    const ctx = {
      root,
      close: () => {
        document.removeEventListener('keydown', onKey, true);
        root.remove();
      },
      setBody: (nodes) => content.replaceChildren(...nodes),
      setBusy: (busy) => {
        for (const b of buttonRow.querySelectorAll('button')) b.disabled = busy;
      },
    };
    for (const b of buttons) {
      buttonRow.append(DOM({ tag: 'button', style: b.plain ? ['astra-modal__btn', 'astra-modal__btn--plain'] : 'astra-modal__btn', event: ['click', () => b.onClick?.(ctx)] }, b.text));
    }
    ctx.setBody(body);
    document.addEventListener('keydown', onKey, true);
    document.body.append(root);
    return ctx;
  }

  static item(...rows) {
    return DOM({ style: 'astra-modal__item' }, ...rows);
  }

  static label(text) {
    return DOM({ style: 'astra-modal__label' }, text);
  }

  static text(text, muted = false) {
    return DOM(muted ? { style: 'astra-modal__muted' } : {}, `${text ?? ''}`);
  }

  static list(items) {
    return DOM({ tag: 'ul', style: 'astra-modal__list' }, ...items.map((t) => DOM({ tag: 'li' }, `${t}`)));
  }
}
