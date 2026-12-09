// Search and filters, in-app reminders, notes and habits.
import { get, getAll, newId } from './db.js';
import { todayKey, addDays } from './dates.js';

const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const RANK = { high: 0, medium: 1, low: 2 };
const MINUTES = { minutes: 1, hours: 60, days: 1440 };
let app;

export const filtering = () => ['search', 'byCategory', 'byPriority', 'byTag'].some(id => $(id).value);

export function arrange(tasks) {
  const text = $('search').value.trim().toLowerCase();
  const shown = tasks.filter(t =>
    (!text || [t.title, t.notes, ...(t.tags ?? [])].join(' ').toLowerCase().includes(text)) &&
    (!$('byCategory').value || t.category === $('byCategory').value) &&
    (!$('byPriority').value || t.priority === $('byPriority').value) &&
    (!$('byTag').value || t.tags?.includes($('byTag').value)));
  if ($('sort').value === 'priority') shown.sort((a, b) => RANK[a.priority ?? 'medium'] - RANK[b.priority ?? 'medium']);
  if ($('sort').value === 'title') shown.sort((a, b) => a.title.localeCompare(b.title));
  return shown;
}

function options(id, values, all) {
  const chosen = $(id).value;
  $(id).innerHTML = `<option value="">${all}</option>` + [...new Set(values)].sort().map(v => `<option>${esc(v)}</option>`).join('');
  $(id).value = values.includes(chosen) ? chosen : '';
}
export function fillFilters(tasks) {
  options('byCategory', tasks.map(t => t.category ?? 'Personal'), 'All categories');
  options('byTag', tasks.flatMap(t => t.tags ?? []), 'All tags');
}

// Reminders show while the app is open. A task with no time counts as 9:00.
export async function showReminders() {
  if (document.querySelector('main').hidden) return;
  const now = Date.now();
  const due = (await getAll('tasks')).filter(t => !t.done && t.remind && t.date >= todayKey() &&
    now >= new Date(`${t.date}T${t.time || '09:00'}`) - t.remind.n * MINUTES[t.remind.unit] * 60000);
  $('reminders').innerHTML = due.map(t => `<p class="card">⏰ Reminder: ${esc(t.title)}, ${t.date === todayKey() ? 'today' : t.date} ${t.time ?? ''}</p>`).join('');
}

export async function renderExtras() {
  const today = todayKey();
  const [notes, habits] = await Promise.all([getAll('notes'), getAll('habits')]);
  const week = [0, 1, 2, 3, 4, 5, 6].map(n => addDays(today, -n));
  $('habitList').innerHTML = habits.map(h => `<li class="task">
    <label class="row"><input type="checkbox" data-habit="${h.id}" ${h.done[today] ? 'checked' : ''}><span>${esc(h.title)} (${week.filter(d => h.done[d]).length} of last 7 days)</span></label>
    <div class="actions"><button data-drop="habits" data-id="${h.id}">Delete habit</button></div></li>`).join('') || '<li>No habits yet. Add one below, such as “Drink water”.</li>';
  $('noteList').innerHTML = notes.reverse().map(n => `<li class="task">${esc(n.text)}
    <div class="actions"><button data-drop="notes" data-id="${n.id}">Delete note</button></div></li>`).join('') || '<li>No notes yet. Write an idea below.</li>';
  await showReminders();
}

export function initExtras(helpers) {
  app = helpers;
  const run = p => p.catch(app.fail);
  for (const id of ['search', 'byCategory', 'byPriority', 'byTag', 'sort']) $(id).addEventListener('input', () => run(app.render()));
  const adder = (formId, inputId, store, make, message) => $(formId).onsubmit = e => {
    e.preventDefault();
    const text = $(inputId).value.trim();
    if (!text) return app.toast('Type something first');
    $(inputId).value = '';
    const id = newId();
    run(app.change(store, id, { id, ...make(text) }, message));
  };
  adder('habitForm', 'habit', 'habits', title => ({ title, done: {} }), 'Habit added');
  adder('noteForm', 'note-text', 'notes', text => ({ text }), 'Note added');
  $('extras').onclick = e => {
    const b = e.target.closest('button[data-drop]');
    if (b) run(app.change(b.dataset.drop, b.dataset.id, null, 'Deleted'));
  };
  $('habitList').onchange = e => run((async () => {
    const habit = await get('habits', e.target.dataset.habit);
    const done = { ...habit.done, [todayKey()]: e.target.checked };
    await app.change('habits', habit.id, { ...habit, done }, e.target.checked ? 'Habit done today' : 'Habit unmarked');
  })());
  setInterval(() => run(showReminders()), 30000);
}
