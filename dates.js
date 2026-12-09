// Gregorian and Hijri dates, repeat rules and the automatic new day.
// Dates are 'YYYY-MM-DD' strings in the phone's local time. Maths uses UTC noon,
// so daylight saving changes can never skip or repeat a day.
import { tx, req } from './db.js';
import { newDeenDay } from './deen.js';

const pad = n => String(n).padStart(2, '0');
export const todayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = key => new Date(`${key}T12:00:00Z`);
export const addDays = (key, n) => {
  const d = fromKey(key);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const weekday = key => fromKey(key).getUTCDay(); // 0 = Sunday

export const formatGregorian = key => new Intl.DateTimeFormat('en-GB',
  { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(fromKey(key));

// offset (-2..2 days) lets the user match the local moon sighting.
export function hijri(key, offset = 0) {
  const date = fromKey(addDays(key, offset));
  const part = month => Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-islamic-umalqura',
    { day: 'numeric', month, year: 'numeric', timeZone: 'UTC' }).formatToParts(date).map(p => [p.type, p.value]));
  const num = part('numeric'), long = part('long');
  return { day: +num.day, month: +num.month, year: +num.year, text: `${num.day} ${long.month} ${num.year} AH` };
}

// rule: { type: 'daily'|'weekly'|'monthly'|'yearly', days: [0-6] }
export function occursOn(rule, start, key) {
  if (key < start) return false;
  const [, sm, sd] = start.split('-').map(Number);
  const [y, m, d] = key.split('-').map(Number);
  // The 31st falls on the last day of shorter months (same idea for 29 February).
  const clamped = Math.min(sd, new Date(Date.UTC(y, m, 0)).getUTCDate());
  switch (rule.type) {
    case 'daily': return true;
    case 'weekly': return rule.days.includes(weekday(key));
    case 'monthly': return d === clamped;
    case 'yearly': return m === sm && d === clamped;
    default: return false;
  }
}

// Calls are queued so open, visibility and midnight events never overlap.
let queue = Promise.resolve();
export function rollover(today = todayKey()) {
  const run = queue.then(() => doRollover(today));
  queue = run.catch(() => {});
  return run;
}

function doRollover(today) {
  return tx(['meta', 'days', 'tasks', 'templates'], 'readwrite', async s => {
    const last = (await req(s.meta.get('lastDate')))?.value;
    const dates = [];
    // If the phone clock moved backwards, only make sure that day exists.
    let d = last && last < today ? addDays(last, 1) : today;
    for (; d <= today; d = addDays(d, 1)) dates.push(d);

    const templates = await req(s.templates.getAll());
    for (const date of dates) {
      if (!await req(s.days.get(date))) {
        await req(s.days.add({ ...newDeenDay(date, weekday(date) === 5), autoFilled: date < today }));
      }
      for (const t of last && date <= last ? [] : templates) {
        const id = `${t.id}:${date}`; // fixed id, so a task is never generated twice
        if (occursOn(t.repeat, t.startDate, date) && !await req(s.tasks.get(id))) {
          await req(s.tasks.add({ ...t.task, id, templateId: t.id, title: t.title, date, done: false }));
        }
      }
    }
    await req(s.meta.put({ key: 'lastDate', value: last && last > today ? last : today }));
    return { isNewDay: Boolean(last) && last < today };
  });
}

// Checks on open, when the app becomes visible again, and just after midnight.
export function watchNewDay(onChecked, onError) {
  let timer;
  const check = async () => {
    clearTimeout(timer);
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    timer = setTimeout(check, midnight - now);
    try { onChecked(await rollover()); } catch (e) { onError(e); }
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  return check();
}
