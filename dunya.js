// Dunya side: tasks, categories and repeats.
import { get, getAll, put, remove, newId } from './db.js';
import { todayKey, formatGregorian, occursOn } from './dates.js';
import { arrange, filtering, fillFilters, renderExtras, initExtras } from './dunya-more.js';

const $ = id => document.getElementById(id);
const BASE = ['Personal', 'Work', 'Study', 'Family', 'Health', 'Errands', 'Finance', 'Social', 'Home'];
const RANK = { high: 0, medium: 1, low: 2 };
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
let app, editing = null, tasks = [];

const categories = async () => [...BASE, ...(await get('meta', 'categories'))?.list ?? []];
const fillCategories = async chosen => {
  $('f-category').innerHTML = (await categories()).map(c => `<option ${c === chosen ? 'selected' : ''}>${esc(c)}</option>`).join('');
};

function item(t, today) {
  const late = !t.done && t.date < today;
  const status = t.done ? '✓ Done' : late ? '✕ Not done' : '○ To do';
  const button = (act, label) => `<button data-act="${act}" data-id="${esc(t.id)}">${label}</button>`;
  return `<li class="task"><strong>${esc(t.title)}</strong>
    <small>${status}, ${formatGregorian(t.date)} ${esc(t.time)}, ${esc(t.category ?? 'Personal')}, ${t.priority ?? 'medium'} priority${t.templateId ? ', repeats' : ''}</small>
    ${t.tags?.length ? `<small>Tags: ${esc(t.tags.join(', '))}</small>` : ''}${t.duration ? `<small>About ${esc(t.duration)} minutes</small>` : ''}
    ${(t.subtasks ?? []).map((s, i) => `<label class="row"><input type="checkbox" data-sub="${i}" data-id="${esc(t.id)}" ${s.done ? 'checked' : ''}><span>${esc(s.title)}</span></label>`).join('')}
    ${t.notes ? `<small>${esc(t.notes)}</small>` : ''}
    <div class="actions">${t.done ? button('undone', 'Mark not done') : button('done', 'Mark done')}${late ? button('move', 'Move to today') : ''}${button('edit', 'Edit')}${button('delete', 'Delete')}${t.templateId ? button('stop', 'Stop repeating') : ''}</div></li>`;
}

export async function renderDunya() {
  const today = todayKey();
  tasks = (await getAll('tasks')).sort((a, b) => a.date.localeCompare(b.date) ||
    RANK[a.priority ?? 'medium'] - RANK[b.priority ?? 'medium'] || (a.time ?? '').localeCompare(b.time ?? ''));
  const list = (title, rows, empty = '') => rows.length || empty
    ? `<section><h2>${title}</h2>${rows.length ? `<ul class="tasks">${rows.map(t => item(t, today)).join('')}</ul>` : `<p>${empty}</p>`}</section>` : '';
  fillFilters(tasks);
  const shown = arrange(tasks);
  const done = shown.filter(t => t.done && t.date === today);
  const open = $('tasks').querySelector('details')?.open;
  $('tasks').innerHTML =
    list('Today', shown.filter(t => !t.done && t.date === today), filtering() ? 'No tasks for today match your search.' : 'Nothing to do yet. Tap + to add a task.') +
    list('Unfinished', shown.filter(t => !t.done && t.date < today)) +
    list('Coming up', shown.filter(t => !t.done && t.date > today)) +
    (done.length ? `<details ${open ? 'open' : ''}><summary>Done (${done.length})</summary><ul class="tasks">${done.map(t => item(t, today)).join('')}</ul></details>` : '');
  await renderExtras();
}

// Saves or deletes one record and offers Undo.
export async function change(store, id, next, message) {
  const before = await get(store, id);
  if (next) await put(store, next); else await remove(store, id);
  await app.render();
  app.toast(message, async () => {
    if (before) await put(store, before); else await remove(store, id);
    await app.render();
  });
}

async function openForm(task) {
  editing = task ?? null;
  $('taskForm').reset();
  $('formTitle').textContent = task ? 'Edit task' : 'New task';
  $('saveTask').textContent = task ? 'Save changes' : 'Add task';
  await fillCategories(task?.category);
  for (const key of ['title', 'notes', 'date', 'time', 'priority']) $(`f-${key}`).value = task?.[key] ?? { date: todayKey(), priority: 'medium' }[key] ?? '';
  $('f-tags').value = task?.tags?.join(', ') ?? '';
  $('f-duration').value = task?.duration ?? '';
  $('f-subtasks').value = task?.subtasks?.map(s => s.title).join('\n') ?? '';
  $('f-remind').value = task?.remind?.n ?? '';
  $('f-unit').value = task?.remind?.unit ?? 'minutes';
  $('f-goal').innerHTML = '<option value="">No goal</option>' + (await getAll('goals')).filter(g => g.side === 'dunya')
    .map(g => `<option value="${g.id}">${esc(g.title)}</option>`).join('');
  $('f-goal').value = task?.goalId ?? '';
  $('repeatBox').hidden = Boolean(task);
  $('formError').textContent = '';
  hints();
  $('form').showModal();
}

function hints() {
  $('pastWarning').hidden = !($('f-date').value && $('f-date').value < todayKey());
  $('weekdays').hidden = $('f-repeat').value !== 'weekly';
}

async function saveTask() {
  const field = key => $(`f-${key}`).value;
  const title = field('title').trim();
  if (!title) return $('formError').textContent = 'Type a title for the task.';
  if (!field('date')) return $('formError').textContent = 'Choose a date.';
  const details = { notes: field('notes').trim(), time: field('time'), category: field('category'), priority: field('priority') };
  details.tags = [...new Set(field('tags').split(',').map(x => x.trim()).filter(Boolean))];
  details.duration = Number(field('duration')) || null;
  details.subtasks = field('subtasks').split('\n').map(x => x.trim()).filter(Boolean)
    .map(name => ({ title: name, done: editing?.subtasks?.some(s => s.title === name && s.done) ?? false }));
  details.remind = field('remind') === '' ? null : { n: Math.max(0, Number(field('remind'))), unit: field('unit') };
  details.goalId = field('goal');
  const date = field('date'), type = editing ? 'none' : field('repeat');
  if (editing) {
    await change('tasks', editing.id, { ...editing, ...details, title, date }, 'Task saved');
  } else if (type === 'none') {
    const id = newId();
    await change('tasks', id, { id, ...details, title, date, done: false }, 'Task added');
  } else {
    const days = [...document.querySelectorAll('#weekdays input:checked')].map(i => +i.value);
    if (type === 'weekly' && !days.length) return $('formError').textContent = 'Choose at least one weekday.';
    const template = { id: newId(), title, startDate: date, repeat: { type, days }, task: details };
    await put('templates', template);
    if (occursOn(template.repeat, date, date)) {
      await put('tasks', { ...details, id: `${template.id}:${date}`, templateId: template.id, title, date, done: false });
    }
    await app.render();
    app.toast('Repeating task added');
  }
  $('form').close();
}

async function act(action, id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  if (action === 'done' || action === 'undone') await change('tasks', id, { ...task, done: action === 'done' }, action === 'done' ? 'Task done' : 'Task marked not done');
  else if (action === 'move') await change('tasks', id, { ...task, date: todayKey() }, 'Moved to today');
  else if (action === 'delete') await change('tasks', id, null, 'Task deleted');
  else if (action === 'stop') await change('templates', task.templateId, null, 'Repeating stopped. Existing tasks are kept.');
  else await openForm(task);
}

export function initDunya(helpers) {
  app = helpers;
  initExtras({ ...helpers, change });
  $('tasks').onchange = e => {
    const task = tasks.find(t => t.id === e.target.dataset.id);
    if (!task || !e.target.dataset.sub) return;
    const subtasks = task.subtasks.map((s, i) => i === +e.target.dataset.sub ? { ...s, done: e.target.checked } : s);
    change('tasks', task.id, { ...task, subtasks }, 'Step updated').catch(app.fail);
  };
  const run = promise => promise.catch(app.fail);
  $('add').onclick = () => run(openForm());
  $('cancelTask').onclick = () => $('form').close();
  $('taskForm').onsubmit = e => { e.preventDefault(); run(saveTask()); };
  $('taskForm').onchange = hints;
  $('addCategory').onclick = () => run((async () => {
    const name = $('f-newCategory').value.trim();
    if (!name || (await categories()).includes(name)) return $('formError').textContent = 'Type a new category name.';
    await put('meta', { key: 'categories', list: [...(await categories()).slice(BASE.length), name] });
    await fillCategories(name);
    $('f-newCategory').value = '';
    $('formError').textContent = 'Category added.';
  })());
  $('quickForm').onsubmit = e => {
    e.preventDefault();
    const title = $('quick').value.trim(), id = newId();
    if (!title) return app.toast('Type a task first');
    $('quick').value = '';
    run(change('tasks', id, { id, title, date: todayKey(), category: 'Personal', priority: 'medium', done: false }, 'Task added'));
  };
  $('tasks').onclick = e => {
    const b = e.target.closest('button[data-act]');
    if (b) run(act(b.dataset.act, b.dataset.id));
  };
  for (const side of ['deen', 'dunya']) {
    $(`tab-${side}`).onclick = () => {
      for (const other of ['deen', 'dunya']) {
        $(other).hidden = other !== side;
        $(`tab-${other}`).setAttribute('aria-pressed', other === side);
      }
      $('add').hidden = side !== 'dunya';
      document.body.classList.toggle('dunya', side === 'dunya');
    };
  }
}
