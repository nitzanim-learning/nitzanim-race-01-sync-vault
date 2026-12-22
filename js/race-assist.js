(() => {
  'use strict';
  if (window.top !== window.self) return;
  const digest = '712dca40936b39ce670dc803736fe3735cf99311030a928de039a36f77926230';
  async function verifyLocalPin(input) {
    if (!/^[0-9]{4}$/.test(String(input).trim())) return false;
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(input).trim()));
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('') === digest;
  }
  let owner = null;
  let confirmation;
  const make = (tag, text, parent) => {
    const item = document.createElement(tag);
    item.textContent = text;
    parent?.append(item);
    return item;
  };
  function dialog() {
    if (confirmation) return confirmation;
    const modal = make('dialog', '', document.body);
    modal.className = 'race-assist-dialog';
    const heading = make('h2', 'מעבר בעזרת מדריכה', modal);
    heading.id = 'race-assist-title';
    modal.setAttribute('aria-labelledby', heading.id);
    const summary = make('p', '', modal);
    const form = make('form', '', modal);
    const label = make('label', 'קוד מדריכות', form);
    const input = make('input', '', label);
    Object.assign(input, { type: 'password', inputMode: 'numeric', maxLength: 4, autocomplete: 'off', required: true, pattern: '[0-9]{4}' });
    input.dir = 'ltr';
    input.setAttribute('aria-describedby', 'race-assist-status');
    const error = make('p', '', form);
    error.id = 'race-assist-status';
    error.setAttribute('role', 'status');
    const submit = make('button', 'אישור מעבר לשלב הבא', form);
    submit.type = 'submit';
    const close = make('button', 'ביטול', form);
    close.type = 'button';
    close.onclick = () => modal.close();
    modal.addEventListener('close', () => { owner = null; input.value = ''; error.textContent = ''; });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!owner || submit.disabled) return;
      submit.disabled = true;
      const { current, state, advance } = owner;
      try {
        if (!(await verifyLocalPin(input.value))) {
          error.textContent = 'הקוד לא מתאים. נסי שוב.';
          input.select(); input.focus();
          return;
        }
        if (!modal.open || !owner || current() !== state) {
          error.textContent = 'השלב השתנה. סגרי ופתחי מחדש את פקד הסיוע בשלב הנוכחי.';
          return;
        }
        const result = await advance(state);
        if (typeof result === 'string') { error.textContent = result; return; }
        if (modal.open) modal.close();
      } catch {
        error.textContent = 'לא ניתן לאמת את הקוד במכשיר הזה. נסי בדפדפן מעודכן.';
      } finally { submit.disabled = false; }
    });
    return (confirmation = { modal, summary, input, error });
  }
  window.RaceAssist = Object.freeze({
    verifyLocalPin,
    mount(container, { current, advance, description }) {
      if (!container || container.querySelector(':scope > .race-assist-button')) return null;
      const button = make('button', 'סיוע מדריכה', container);
      button.type = 'button';
      button.className = 'race-assist-button';
      button.setAttribute('aria-haspopup', 'dialog');
      button.addEventListener('click', () => {
        const state = current();
        if (state === null || state === undefined || state === false) return;
        const { modal, summary, input, error } = dialog();
        if (modal.open) return;
        owner = { current, state, advance };
        summary.textContent = description?.(state) || 'האישור מקדם את השלב הזה בלבד. הוא לא מעניק נקודות.';
        error.textContent = input.value = '';
        modal.showModal();
        input.focus();
      });
      return button;
    },
  });
})();
