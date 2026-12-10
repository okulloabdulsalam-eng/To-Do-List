// Screens. Data rules live in deen.js, dates.js and db.js.
import { tx, req, getAll, remove } from './db.js';
import { todayKey, addDays, weekday, formatGregorian, hijri, watchNewDay } from './dates.js';
import { PRAYERS, SUNNAH, EXTRAS, rakats, streak, weekPercent } from './deen.js';
import { requireUnlock, createPin, changePin, turnPinOff, isPinOn } from './pin.js';
import { getSettings, renderMore, initMore } from './deen-more.js';
import { renderDunya, initDunya } from './dunya.js';
import { renderViews, initViews } from './views.js';
import { applyMenu } from './menu.js';
import { renderBackup, initBackup } from './backup.js';
import { initCloud, autoBackup } from './cloud.js';

const $ = id => document.getElementById(id);
const NAMES = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };
const STATES = [['none', '○ Not yet'], ['jamaah', '✓ In jamaah'], ['alone', '◐ Alone']];
let day, draft = null, toastTimer;

function toast(text, undo) {
  const box = $('toast');
  box.replaceChildren(text);
  if (undo) {
    const b = document.createElement('button');
    b.textContent = 'Undo';
    b.onclick = () => undo().then(() => toast('Change undone')).catch(fail);
    box.append(b);
  }
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 8000);
}
const fail = e => toast(`Could not save or load: ${e?.message ?? 'unknown problem'}`);

// Reads, changes and writes one day in a single transaction, then offers Undo.
async function change(message, edit) {
  const date = day.date;
  let before;
  await tx(['days'], 'readwrite', async s => {
    const record = await req(s.days.get(date));
    before = structuredClone(record);
    edit(record);
    await req(s.days.put(record));
  });
  await render();
  toast(message, async () => {
    await tx(['days'], 'readwrite', s => req(s.days.put(before)));
    await render();
  });
}

const check = (key, label, on) =>
  `<label class="row"><input type="checkbox" data-key="${key}" ${on ? 'checked' : ''}><span>${label}</span></label>`;
const section = (title, body) => `<section><h2>${title}</h2>${body}</section>`;

async function render() {
  const today = todayKey();
  const days = await getAll('days');
  day = days.find(d => d.date === today);
  if (!day) return;
  const set = await getSettings();
  const pinOn = await isPinOn();
  $('pinChange').hidden = $('pinOff').hidden = !pinOn;
  $('pinOn').hidden = pinOn;
  $('date').textContent = `${formatGregorian(today)} · ${hijri(today, set.hijriOffset).text}`;
  $('net').textContent = navigator.onLine ? 'Online' : 'Offline';
  const run = streak(days, today);
  const percent = weekPercent(days, addDays(today, -((weekday(today) + 6) % 7)), today, set);
  $('summary').innerHTML = `<p>${run ? `${run} ${run === 1 ? 'day' : 'days'} with all 5 prayers in jamaah` : 'Your jamaah streak can start today'}</p>
    <label>This week: ${percent}% <progress max="100" value="${percent}"></progress></label>`;

  const focused = document.activeElement?.dataset?.key;
  const prayers = PRAYERS.map(p => `<fieldset class="${day.prayers[p]}"><legend>${NAMES[p]} ${set.times[p] ?? ''}</legend>${STATES.map(([state, label]) =>
    `<button data-key="${p}-${state}" data-prayer="${p}" data-state="${state}" aria-pressed="${day.prayers[p] === state}">${label}</button>`).join('')}</fieldset>`).join('');
  const sunnah = SUNNAH.map(([k, label]) => check(`sunnah.${k}`, `${label} (rakats)`, day.sunnah[k])).join('');
  const extras = EXTRAS.filter(([k]) => !set.hidden.includes(k)).map(([k, label]) => check(`extras.${k}`, label, day.extras[k])).join('') +
    set.custom.map(c => check(`custom.${c.id}`, c.title.replace(/[&<>"]/g, x => `&#${x.charCodeAt(0)};`), day.custom[c.id])).join('');
  const pages = day.extras.quranPages;
  const quran = `<p>Quran pages today: <strong>${pages}</strong> (${(pages / 20).toFixed(1)} juz)</p>
    <div class="pair"><button data-key="plus" data-pages="1">Add a page</button><button data-key="minus" data-pages="-1" ${pages ? '' : 'disabled'}>Remove a page</button></div>`;
  const jumuah = day.jumuah ? section("Jumu'ah", [['ghusl', 'Ghusl'], ['early', 'Go early'], ['kahf', 'Read Surah Al-Kahf'], ['salawat', 'Send salawat']]
    .map(([k, label]) => check(`jumuah.${k}`, label, day.jumuah[k])).join('')) : '';
  const charity = check('charity.done', 'I gave charity today', day.charity.done) +
    `<label>Amount (optional)<input id="amount" type="number" min="0" inputmode="decimal"></label>
     <label>Note (optional)<input id="note" maxlength="200"></label>
     <button data-key="saveCharity" data-save>Save amount and note</button>`;

  $('list').innerHTML = section('Fard prayers', prayers) +
    section(`Sunnah rawatib: ${rakats(day)}/12 rakats`, sunnah) +
    section('Extra deeds', extras + (set.hidden.includes('quran') ? '' : quran)) + jumuah + section('Daily charity', charity);
  $('amount').value = draft?.amount ?? day.charity.amount ?? '';
  $('note').value = draft?.note ?? day.charity.note;
  await renderMore(days, set, today);
  applyMenu();
  await renderDunya();
  await renderViews();
  await renderBackup();
  if (focused) $('list').querySelector(`[data-key="${focused}"]`)?.focus({ preventScroll: true });
}

$('list').addEventListener('input', e => {
  if (e.target.id === 'amount' || e.target.id === 'note') draft = { amount: $('amount').value, note: $('note').value };
});
$('list').addEventListener('change', e => {
  if (e.target.type !== 'checkbox') return;
  const [group, key] = e.target.dataset.key.split('.');
  const value = e.target.checked;
  const label = e.target.nextElementSibling.textContent;
  change(`${label}: ${value ? 'marked done' : 'unmarked'}`, r => r[group][key] = value).catch(fail);
});
$('list').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const { prayer, state, pages } = b.dataset;
  if (prayer) {
    const words = { none: 'set to not yet', jamaah: 'marked in jamaah', alone: 'marked prayed alone' };
    change(`${NAMES[prayer]} ${words[state]}`, r => r.prayers[prayer] = state).catch(fail);
  } else if (pages) {
    change('Quran pages updated', r => r.extras.quranPages = Math.max(0, r.extras.quranPages + Number(pages))).catch(fail);
  } else if ('save' in b.dataset) {
    const amount = $('amount').value, note = $('note').value.trim();
    if (!$('amount').checkValidity()) return toast('Enter an amount of 0 or more');
    draft = null;
    change('Charity details saved', r => Object.assign(r.charity, { amount: amount === '' ? null : Number(amount), note })).catch(fail);
  }
});

const on = (id, action) => $(id).addEventListener('click', () => action().then(render).catch(fail));
on('pinChange', async () => { if (await changePin()) toast('PIN changed'); });
on('pinOff', async () => { if (await turnPinOff()) toast('PIN turned off'); });
on('pinOn', async () => { if (await createPin(true)) toast('PIN turned on'); });
addEventListener('online', () => render().catch(fail));
addEventListener('offline', () => render().catch(fail));

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)
    .then(() => $('offlineStatus').textContent = '✓ Ready to use offline')
    .catch(() => $('offlineStatus').textContent = 'Offline use could not be set up. Reload while online.');
}
initMore({ render, toast, fail });
initDunya({ render, toast, fail });
initViews({ render, toast, fail });
initBackup({ render, toast, fail });
initCloud({ render, toast, fail });
try {
  await requireUnlock();
} catch (e) {
  document.body.textContent = 'The PIN lock could not start. Open the app from its https:// link and reload.';
  throw e;
}
// Remove the repeating tasks made by the step 1 test button.
for (const store of ['templates', 'tasks']) {
  for (const item of await getAll(store)) if (item.title === 'Test: drink water') await remove(store, item.id);
}
document.querySelector('main').hidden = false;
watchNewDay(result => {
  if (result.isNewDay) { draft = null; toast('A new day has started. Bismillah.'); }
  render().catch(fail);
}, fail).then(autoBackup).catch(fail);
