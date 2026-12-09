// Fasting, weekly and monthly trackers, and Deen settings.
import { tx, req, get, put, newId } from './db.js';
import { addDays, weekday, hijri, formatGregorian } from './dates.js';
import { PRAYERS, EXTRAS } from './deen.js';

const $ = id => document.getElementById(id);
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const esc = t => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const defaults = { key: 'settings', fastDays: [1, 4], hidden: [], custom: [], times: {}, hijriOffset: 0, quranGoal: 604 };
export const getSettings = async () => ({ ...defaults, ...await get('meta', 'settings') });
const emptyCharity = () => ({ done: false, amount: null, note: '' });
const drafts = {};
let app, set, keys;

// Days when no voluntary fast should be suggested.
function noFast(h) {
  if (h.month === 9) return 'Ramadan';
  if (h.month === 10 && h.day === 1) return 'Eid al-Fitr';
  if (h.month === 12 && h.day >= 10 && h.day <= 13) return h.day === 10 ? 'Eid al-Adha' : 'Day of Tashreeq';
  return '';
}

const check = (action, id, label, on, off = false) =>
  `<label class="row"><input type="checkbox" data-key="${action}-${id}" data-${action}="${id}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${label}</span></label>`;
const button = (key, text) => `<button data-key="${key}" data-do="${key}">${text}</button>`;
const section = (title, body) => `<section><h2>${title}</h2>${body}</section>`;

function fastRow(date, days, today) {
  const record = days.find(d => d.date === date);
  const reason = noFast(hijri(date, set.hijriOffset));
  const status = reason ? `No fast: ${reason}` : record?.fasted ? '✓ Fasted' : date > today ? '◷ Upcoming'
    : date === today ? '○ Today' : record ? '✕ Missed' : 'No record';
  return check('fast', date, `${formatGregorian(date)}: ${status}`, record?.fasted, Boolean(reason) || !record || date > today);
}

const charity = (id, label, record) => check('given', id, label, record.done) +
  `<label>Amount (optional)<input id="${id}-amount" type="number" min="0" inputmode="decimal" value="${record.amount ?? ''}"></label>
   <label>Note (optional)<input id="${id}-note" maxlength="200" value="${esc(record.note)}"></label>` +
  button(`save-${id}`, 'Save amount and note');

export async function renderMore(days, settings, today) {
  set = settings;
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  keys = { week: `week:${monday}`, month: `month:${today.slice(0, 7)}` };
  const week = (await get('periods', keys.week))?.charity ?? emptyCharity();
  const month = (await get('periods', keys.month))?.charity ?? emptyCharity();

  const tomorrow = addDays(today, 1);
  const next = hijri(tomorrow, set.hijriOffset);
  const fasting = !noFast(next) && (set.fastDays.includes(weekday(tomorrow)) || [13, 14, 15].includes(next.day));
  $('reminder').innerHTML = fasting && new Date().getHours() >= 16 ? '<p class="card">◷ Tomorrow is a fasting day.</p>' : '';

  const week7 = [0, 1, 2, 3, 4, 5, 6].map(n => addDays(monday, n));
  const white = [];
  const h = hijri(today, set.hijriOffset);
  if (h.day >= 10 && h.day <= 16 && h.month !== 9) {
    for (let n = -6; n <= 6; n++) {
      const date = addDays(today, n);
      if ([13, 14, 15].includes(hijri(date, set.hijriOffset).day)) white.push(date);
    }
  }
  const read = days.filter(d => d.date.startsWith(today.slice(0, 7))).reduce((sum, d) => sum + d.extras.quranPages, 0);

  const focused = document.activeElement?.dataset?.key;
  $('more').innerHTML =
    section('Fasting this week', week7.filter(d => set.fastDays.includes(weekday(d))).map(d => fastRow(d, days, today)).join('') || '<p>Choose your fasting days in Settings.</p>') +
    (white.length ? section('White days', white.map(d => fastRow(d, days, today)).join('')) : '') +
    section('Weekly charity', charity('week', 'I gave my weekly charity', week)) +
    section('Monthly charity', charity('month', 'I gave my monthly charity', month)) +
    section('Quran this month', `<p>${read} of ${set.quranGoal} pages</p><progress max="${set.quranGoal}" value="${read}"></progress>
      <label>Monthly goal in pages<input id="goal" type="number" min="1" value="${set.quranGoal}"></label>${button('goal', 'Save Quran goal')}`);

  $('settings').innerHTML =
    section('Extra deeds shown', EXTRAS.map(([k, label]) => check('show', k, label, !set.hidden.includes(k))).join('')) +
    section('My own deeds', set.custom.map(c => button(`remove-${c.id}`, `Remove “${esc(c.title)}”`)).join('') +
      `<label>New deed<input id="deed" maxlength="60"></label>${button('add', 'Add deed')}`) +
    section('Weekly fasting days', DAY_NAMES.map((name, i) => check('day', i, name, set.fastDays.includes(i))).join('')) +
    section('Prayer times (optional)', PRAYERS.map(p => `<label>${p[0].toUpperCase() + p.slice(1)}<input id="time-${p}" type="time" value="${set.times[p] ?? ''}"></label>`).join('') + button('times', 'Save prayer times')) +
    section('Hijri date adjustment', `<label>Match your local moon sighting<select id="offset" data-key="offset">${[-2, -1, 0, 1, 2].map(n =>
      `<option value="${n}" ${n === set.hijriOffset ? 'selected' : ''}>${n > 0 ? '+' : ''}${n} days</option>`).join('')}</select></label>`);

  for (const [id, value] of Object.entries(drafts)) if ($(id)) $(id).value = value;
  if (focused) document.querySelector(`#more [data-key="${focused}"], #settings [data-key="${focused}"]`)?.focus({ preventScroll: true });
}

// Changes one saved record and offers Undo.
async function save(store, key, empty, edit, message) {
  let before;
  await tx([store], 'readwrite', async s => {
    before = await req(s[store].get(key));
    const record = structuredClone(before ?? empty);
    edit(record);
    await req(s[store].put(record));
  });
  await app.render();
  app.toast(message, async () => {
    if (before) await put(store, before);
    else await tx([store], 'readwrite', s => req(s[store].delete(key)));
    await app.render();
  });
}
const saveSetting = (edit, message) => save('meta', 'settings', defaults, r => edit(Object.assign(r, { ...defaults, ...r })), message);
const savePeriod = (id, edit, message) => save('periods', keys[id], { key: keys[id], charity: emptyCharity() }, r => edit(r.charity), message);
const without = (list, item) => list.filter(x => x !== item);

async function onChange(el) {
  const { fast, given, show, day } = el.dataset;
  const on = el.checked;
  if (fast) await save('days', fast, null, r => r.fasted = on, on ? 'Fast recorded' : 'Fast unmarked');
  else if (given) await savePeriod(given, c => c.done = on, on ? 'Charity marked given' : 'Charity unmarked');
  else if (show) await saveSetting(s => s.hidden = on ? without(s.hidden, show) : [...s.hidden, show], on ? 'Deed shown' : 'Deed hidden');
  else if (day) await saveSetting(s => s.fastDays = on ? [...s.fastDays, +day] : without(s.fastDays, +day), 'Fasting days saved');
  else if (el.id === 'offset') await saveSetting(s => s.hijriOffset = +el.value, 'Hijri date adjusted');
}

async function onClick(action) {
  const [verb, id] = action.split('-');
  if (verb === 'save') {
    const amount = $(`${id}-amount`), note = $(`${id}-note`).value.trim();
    if (!amount.checkValidity()) return app.toast('Enter an amount of 0 or more');
    const value = amount.value === '' ? null : Number(amount.value);
    delete drafts[amount.id];
    delete drafts[`${id}-note`];
    await savePeriod(id, c => Object.assign(c, { amount: value, note }), 'Charity details saved');
  } else if (verb === 'goal') {
    const pages = Number($('goal').value);
    if (!(pages >= 1)) return app.toast('Enter at least 1 page');
    delete drafts.goal;
    await saveSetting(s => s.quranGoal = pages, 'Quran goal saved');
  } else if (verb === 'add') {
    const title = $('deed').value.trim();
    if (!title) return app.toast('Type a name for your deed first');
    delete drafts.deed;
    await saveSetting(s => s.custom = [...s.custom, { id: newId(), title }], 'Deed added');
  } else if (verb === 'remove') {
    await saveSetting(s => s.custom = s.custom.filter(c => c.id !== id), 'Deed removed');
  } else if (verb === 'times') {
    const times = Object.fromEntries(PRAYERS.map(p => [p, $(`time-${p}`).value]));
    for (const p of PRAYERS) delete drafts[`time-${p}`];
    await saveSetting(s => s.times = times, 'Prayer times saved');
  }
}

export function initMore(helpers) {
  app = helpers;
  for (const root of [$('more'), $('settings')]) {
    root.addEventListener('input', e => { if (e.target.matches('input:not([type="checkbox"])')) drafts[e.target.id] = e.target.value; });
    root.addEventListener('change', e => onChange(e.target).catch(app.fail));
    root.addEventListener('click', e => { const b = e.target.closest('button[data-do]'); if (b) onClick(b.dataset.do).catch(app.fail); });
  }
}
