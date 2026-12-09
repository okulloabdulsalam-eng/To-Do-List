// Step 1 test screen. It will be replaced by the real screens.
import { get, getAll, put, remove, newId } from './db.js';
import { todayKey, addDays, formatGregorian, hijri, rollover, watchNewDay } from './dates.js';
import { PRAYERS } from './deen.js';

const $ = id => document.getElementById(id);
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').textContent = '', 4000);
}
const fail = e => toast(`Could not save or load: ${e?.message ?? 'unknown problem'}`);

async function render() {
  const today = todayKey();
  $('date').textContent = `${formatGregorian(today)} · ${hijri(today).text}`;
  $('net').textContent = navigator.onLine ? 'Online' : 'Offline';
  const [days, tasks] = await Promise.all([getAll('days'), getAll('tasks')]);
  $('history').replaceChildren(...days.reverse().map(day => {
    const li = document.createElement('li');
    const jamaah = PRAYERS.filter(p => day.prayers[p] === 'jamaah').length;
    const count = tasks.filter(t => t.date === day.date).length;
    li.textContent = `${formatGregorian(day.date)}, ${hijri(day.date).text}: ${jamaah}/5 in jamaah, ${count} repeating tasks${day.autoFilled ? ' (filled in for a missed day)' : ''}`;
    return li;
  }));
}

const on = (id, action) => $(id).addEventListener('click', () => action().then(render).catch(fail));

on('fajr', async () => {
  const day = await get('days', todayKey());
  day.prayers.fajr = 'jamaah';
  await put('days', day);
  toast('Fajr marked in jamaah');
});
on('repeat', async () => {
  await put('templates', { id: newId(), title: 'Test: drink water', repeat: { type: 'daily' }, startDate: addDays(todayKey(), -3), task: {} });
  toast('Daily test task added. It appears when days are generated.');
});
on('simulate', async () => {
  const today = todayKey();
  for (const n of [0, -1, -2]) await remove('days', addDays(today, n));
  await put('meta', { key: 'lastDate', value: addDays(today, -3) });
  await rollover(addDays(today, -3));
  await rollover(today);
  toast('Three days generated. A new day has started. Bismillah.');
});

addEventListener('online', () => render().catch(fail));
addEventListener('offline', () => render().catch(fail));
watchNewDay(result => {
  if (result.isNewDay) toast('A new day has started. Bismillah.');
  render().catch(fail);
}, fail);
