// PIN lock: a privacy screen, not encryption. Only a salted PBKDF2 hash is stored.
import { get, put } from './db.js';

const FLAG = 'unlocked'; // sessionStorage: survives refresh, cleared when the app closes
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');

async function hash(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 310000, salt: new TextEncoder().encode(salt) }, key, 256));
}

// Shows the keypad until check(pin) returns no error. Resolves with the PIN, or null if cancelled.
function ask({ title, button, note = '', error = '', cancel = false, check, lockedUntil }) {
  return new Promise((resolve, reject) => {
    const main = document.querySelector('main');
    const wasHidden = main.hidden;
    main.hidden = true;
    const el = document.createElement('div');
    el.className = 'lock';
    el.innerHTML = `<h1>${title}</h1><p class="hint">${note}</p>
      <p class="dots" aria-live="polite"></p><p class="error" role="alert">${error}</p>
      <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(n => `<button data-digit="${n}">${n}</button>`).join('')}
        <button data-delete>Delete digit</button></div>
      <button class="primary" data-ok>${button}</button>${cancel ? '<button data-cancel>Cancel</button>' : ''}`;
    document.body.append(el);
    const find = s => el.querySelector(s);
    let pin = '', busy = false, waiting = false, timer;

    const draw = () => {
      find('.dots').textContent = '●'.repeat(pin.length);
      find('.dots').setAttribute('aria-label', `${pin.length} digits entered`);
      find('[data-ok]').disabled = busy || waiting || pin.length < 4;
    };
    const shake = () => { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); };
    const countdown = async () => {
      clearTimeout(timer);
      const left = Math.ceil((((await lockedUntil?.()) ?? 0) - Date.now()) / 1000);
      if (left > 0) {
        find('.error').textContent = `Too many wrong tries. Try again in ${left} seconds.`;
        timer = setTimeout(countdown, 1000);
      } else if (waiting) find('.error').textContent = 'You can try again now.';
      waiting = left > 0;
      draw();
    };
    const close = value => {
      clearTimeout(timer);
      removeEventListener('keydown', onKey);
      el.remove();
      main.hidden = wasHidden;
      resolve(value);
    };
    const type = digit => { if (!busy && pin.length < 6) { pin += digit; draw(); } };
    const erase = () => { if (!busy) { pin = pin.slice(0, -1); draw(); } };
    const submit = async () => {
      if (busy || waiting || pin.length < 4) return;
      busy = true;
      find('.error').textContent = 'Checking…';
      draw();
      try {
        const problem = await check?.(pin);
        if (!problem) return close(pin);
        find('.error').textContent = problem;
        pin = '';
        busy = false;
        shake();
        await countdown();
      } catch (e) { close(null); reject(e); }
    };
    const onKey = e => {
      if (/^\d$/.test(e.key)) type(e.key);
      else if (e.key === 'Backspace') erase();
      else if (e.key === 'Enter' && !e.target.matches('button')) submit();
    };

    el.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.digit) type(b.dataset.digit);
      else if ('delete' in b.dataset) erase();
      else if ('ok' in b.dataset) submit();
      else close(null);
    });
    addEventListener('keydown', onKey);
    if (error) shake();
    countdown();
  });
}

const record = () => get('meta', 'pin');
export const isPinOn = async () => Boolean((await record())?.hash);

// Checks the current PIN. After 5 wrong tries the wait doubles each time (30s up to 1 hour).
function confirmPin(title, button, cancel) {
  return ask({
    title, button, cancel,
    note: 'Enter your current PIN.',
    lockedUntil: async () => (await record()).lockedUntil,
    check: async pin => {
      const r = await record();
      if (r.lockedUntil > Date.now()) return 'Please wait before trying again.';
      const ok = await hash(pin, r.salt) === r.hash;
      const tries = ok ? 0 : (r.tries ?? 0) + 1;
      const wait = tries >= 5 ? Math.min(30000 * 2 ** (tries - 5), 3600000) : 0;
      await put('meta', { ...r, tries, lockedUntil: wait && Date.now() + wait });
      return ok ? null : 'Wrong PIN. Try again.';
    }
  });
}

export async function createPin(cancel = false) {
  let error = '';
  for (;;) {
    const first = await ask({ title: 'Create a PIN', button: 'Continue', cancel, error,
      note: 'Use 4 to 6 digits. If you forget your PIN, restore from a backup; there is no reset. This is a privacy lock, not encryption.' });
    if (!first) return false;
    const second = await ask({ title: 'Enter your PIN again', button: 'Save PIN', cancel });
    if (!second) return false;
    if (first === second) {
      const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
      await put('meta', { key: 'pin', salt, hash: await hash(first, salt), tries: 0, lockedUntil: 0 });
      sessionStorage.setItem(FLAG, 'yes');
      return true;
    }
    error = 'The PINs did not match. Start again.';
  }
}

export async function requireUnlock() {
  const r = await record();
  if (!r) return createPin();
  if (!r.hash || sessionStorage.getItem(FLAG)) return;
  await confirmPin('Enter PIN', 'Unlock', false);
  sessionStorage.setItem(FLAG, 'yes');
}

export async function changePin() {
  return Boolean(await confirmPin('Change PIN', 'Continue', true)) && createPin(true);
}

export async function turnPinOff() {
  if (!await confirmPin('Turn PIN off', 'Turn PIN off', true)) return false;
  await put('meta', { key: 'pin', off: true });
  return true;
}
