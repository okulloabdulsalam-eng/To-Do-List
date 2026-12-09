// Tomorrow, Week, Month and Year screens, plus goals for both sides.
import { get, getAll, newId } from './db.js';
import { todayKey, addDays, weekday, fromKey, formatGregorian, hijri, occursOn } from './dates.js';
import { PRAYERS, rakats } from './deen.js';
import { getSettings } from './deen-more.js';
import { change } from './dunya.js';
import { applyMenu, closeSettings } from './menu.js';

const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const TITLES = { today: 'Today', tomorrow: 'Tomorrow', week: 'This week', month: 'Month', year: 'This year' };
let app, tab = 'today', shownMonth = todayKey().slice(0, 7), picked = todayKey();
const isDunya = () => document.body.classList.contains('dunya');
const allFive = d => d && PRAYERS.every(p => d.prayers[p] === 'jamaah');

// Saved tasks, plus a preview of repeats for days that have not started yet.
function tasksOn(date, data) {
  const saved = data.tasks.filter(t => t.date === date);
  const coming = date > todayKey() ? data.templates.filter(r => occursOn(r.repeat, r.startDate, date) && !data.tasks.some(t => t.id === `${r.id}:${date}`)) : [];
  return [...saved, ...coming.map(r => ({ title: r.title, date, preview: true }))];
}

function detail(date, data) {
  if (isDunya()) {
    return tasksOn(date, data).map(t => `<p>${t.preview ? '↻ Repeats' : t.done ? '✓ Done' : date < todayKey() ? '✕ Not done' : '○ To do'}: ${esc(t.title)}</p>`).join('') || '<p>No tasks.</p>';
  }
  const d = data.days.find(x => x.date === date);
  if (!d) return `<p>${date > todayKey() ? '◷ Upcoming' : 'No record.'}</p>`;
  const words = { none: '○ not marked', jamaah: '✓ in jamaah', alone: '◐ alone' };
  return `<p>${PRAYERS.map(p => `${p[0].toUpperCase() + p.slice(1)} ${words[d.prayers[p]]}`).join(', ')}</p>
    <p>${rakats(d)}/12 sunnah rakats, ${d.extras.quranPages} Quran pages${d.fasted ? ', fasted' : ''}${d.charity.done ? ', charity given' : ''}</p>`;
}

function calendar(data) {
  const first = `${shownMonth}-01`;
  const cells = Array((weekday(first) + 6) % 7).fill('<span></span>');
  for (let date = first; date.startsWith(shownMonth); date = addDays(date, 1)) {
    const mark = isDunya() ? (tasksOn(date, data).length ? '●' : '') : (allFive(data.days.find(d => d.date === date)) ? '✓' : '');
    cells.push(`<button data-day="${date}" aria-pressed="${date === picked}" aria-label="${formatGregorian(date)}${mark ? ', marked' : ''}">${+date.slice(8)}<small>${hijri(date, data.set.hijriOffset).day} ${mark}</small></button>`);
  }
  const name = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(fromKey(first));
  return `<h2>${name}</h2><div class="pair"><button data-move="-1">Previous month</button><button data-move="1">Next month</button></div>
    <p class="hint">${isDunya() ? '● means tasks.' : '✓ means all 5 in jamaah.'} The small number is the Hijri day.</p>
    <div class="calendar">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => `<span>${d}</span>`).join('')}${cells.join('')}</div>
    <h2>${formatGregorian(picked)}</h2>${detail(picked, data)}`;
}

function year(data) {
  const y = todayKey().slice(0, 4);
  return Array.from({ length: 12 }, (_, i) => {
    const key = `${y}-${String(i + 1).padStart(2, '0')}`;
    const tasks = data.tasks.filter(t => t.date.startsWith(key));
    const text = isDunya() ? `${tasks.filter(t => t.done).length} of ${tasks.length} tasks done`
      : `${data.days.filter(d => d.date.startsWith(key) && allFive(d)).length} days with all 5 in jamaah`;
    return `<p><strong>${new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(+y, i, 1))}</strong>: ${text}</p>`;
  }).join('');
}

export function goalPercent(g, tasks) {
  if (!isFinite(g.target) || !g.target) {
    const parts = [...g.milestones, ...tasks.filter(t => t.goalId === g.id).flatMap(t => t.subtasks?.length ? t.subtasks : [t])];
    return parts.length ? Math.round(100 * parts.filter(p => p.done).length / parts.length) : 0;
  }
  return Math.min(100, Math.round(100 * g.current / g.target));
}

function goalCard(g, data) {
  const percent = goalPercent(g, data.tasks);
  return `<li class="task"><strong>${esc(g.title)}</strong>${g.why ? `<small>Why: ${esc(g.why)}</small>` : ''}${g.date ? `<small>By ${formatGregorian(g.date)}</small>` : ''}
    <label>${percent}% done <progress max="100" value="${percent}"></progress></label>
    ${g.target ? `<label>Progress so far, out of ${g.target}<input type="number" min="0" id="progress-${g.id}" value="${g.current}"></label><button data-progress="${g.id}">Save progress</button>` : ''}
    ${g.milestones.map((m, i) => `<label class="row"><input type="checkbox" data-goal="${g.id}" data-step="${i}" ${m.done ? 'checked' : ''}><span>${esc(m.title)}</span></label>`).join('')}
    <div class="actions"><button data-drop="${g.id}">Delete goal</button></div></li>`;
}

export async function renderViews() {
  const side = isDunya() ? 'dunya' : 'deen';
  $('heading').textContent = TITLES[tab];
  const [days, tasks, templates, goals, set] = await Promise.all([getAll('days'), getAll('tasks'), getAll('templates'), getAll('goals'), getSettings()]);
  const data = { days, tasks, templates, set };
  const today = todayKey(), tomorrow = addDays(today, 1), monday = addDays(today, -((weekday(today) + 6) % 7));
  const block = date => `<h2>${formatGregorian(date)}${date === today ? ' (today)' : ''}</h2>${detail(date, data)}`;
  let body = '';
  if (tab === 'today') body = '';
  else if (tab === 'tomorrow') {
    body = isDunya() ? block(tomorrow) : `<p class="card">${set.fastDays.includes(weekday(tomorrow)) ? 'Tomorrow is one of your fasting days.' : 'No weekly fast tomorrow.'}${weekday(tomorrow) === 5 ? " It is Jumu'ah." : ''}</p>`;
  } else if (tab === 'week') body = [0, 1, 2, 3, 4, 5, 6].map(n => block(addDays(monday, n))).join('');
  else body = tab === 'month' ? calendar(data) : year(data);
  const mine = goals.filter(g => g.side === side && (tab === 'today' || g.period === tab));
  $('view').innerHTML = `<div data-part="goals"><h2>Goals</h2><ul class="tasks">${mine.map(g => goalCard(g, data)).join('') || '<li>No goals here yet. Add one below.</li>'}</ul></div><div data-part="plan">${body}</div>`;
  applyMenu(tab, side);
}

export function initViews(helpers) {
  app = helpers;
  const run = p => p.catch(app.fail);
  for (const b of document.querySelectorAll('[data-tab]')) {
    b.onclick = () => {
      tab = b.dataset.tab;
      closeSettings();
      for (const other of document.querySelectorAll('[data-tab]')) other.setAttribute('aria-pressed', other === b);
      run(renderViews());
      scrollTo(0, 0);
    };
  }
  for (const id of ['tab-deen', 'tab-dunya']) $(id).addEventListener('click', () => run(renderViews()));
  $('view').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    const { day, move, drop, progress } = b.dataset;
    if (day) picked = day;
    if (move) {
      const d = fromKey(`${shownMonth}-15`);
      d.setUTCMonth(d.getUTCMonth() + Number(move));
      shownMonth = d.toISOString().slice(0, 7);
      picked = `${shownMonth}-01`;
    }
    if (day || move) return run(renderViews());
    if (drop) run(change('goals', drop, null, 'Goal deleted'));
    if (progress) run(get('goals', progress).then(g => change('goals', g.id, { ...g, current: Math.max(0, Number($(`progress-${g.id}`).value)) }, 'Progress saved')));
  };
  $('view').onchange = e => {
    const { goal, step } = e.target.dataset;
    if (goal) run(get('goals', goal).then(g => change('goals', g.id,
      { ...g, milestones: g.milestones.map((m, i) => i === +step ? { ...m, done: e.target.checked } : m) }, 'Milestone updated')));
  };
  $('goalForm').onsubmit = e => {
    e.preventDefault();
    const title = $('g-title').value.trim();
    if (!title) return app.toast('Type a title for your goal');
    const id = newId();
    const goal = { id, title, side: isDunya() ? 'dunya' : 'deen', period: tab === 'today' ? $('g-period').value : tab, why: $('g-why').value.trim(), date: $('g-date').value,
      target: Number($('g-target').value) || 0, current: 0,
      milestones: $('g-steps').value.split('\n').map(x => x.trim()).filter(Boolean).map(name => ({ title: name, done: false })) };
    $('goalForm').reset();
    run(change('goals', id, goal, 'Goal added'));
  };
}
