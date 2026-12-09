// Dunya side: tasks, categories and repeats.
import { get, getAll, put, remove, newId } from './db.js';
import { todayKey, formatGregorian, occursOn } from './dates.js';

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
    ${t.notes ? `<small>${esc(t.notes)}</small>` : ''}
    <div class="actions">${t.done ? button('undone', 'Mark not done') : button('done', 'Mark done')}${late ? button('move', 'Move to today') : ''}${button('edit', 'Edit')}${button('delete', 'Delete')}${t.templateId ? button('stop', 'Stop repeating') : ''}</div></li>`;
}

export async function renderDunya() {
  const today = todayKey();
  tasks = (await getAll('tasks')).sort((a, b) => a.date.localeCompare(b.date) ||
    RANK[a.priority ?? 'medium'] - RANK[b.priority ?? 'medium'] || (a.time ?? '').localeCompare(b.time ?? ''));
  const list = (title, rows, empty = '') => rows.length || empty
    ? `<section><h2>${title}</h2>${rows.length ? `<ul class="tasks">${rows.map(t => item(t, today)).join('')}</ul>` : `<p>${empty}</p>`}</section>` : '';
  const done = tasks.filter(t => t.done && t.date === today);
  const open = $('tasks').querySelector('details')?.open;
  $('tasks').innerHTML =
    list('Today', tasks.filter(t => !t.done && t.date === today), 'Nothing to do yet. Tap + to add a task.') +
    list('Unfinished', tasks.filter(t => !t.done && t.date < today)) +
    list('Coming up', tasks.filter(t => !t.done && t.date > today)) +
    (done.length ? `<details ${open ? 'open' : ''}><summary>Done (${done.length})</summary><ul class="tasks">${done.map(t => item(t, today)).join('')}</ul></details>` : '');
}

// Saves or deletes one record and offers Undo.
async function change(store, id, next, message) {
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
