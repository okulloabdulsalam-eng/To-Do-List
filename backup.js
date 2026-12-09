// Local backups: download everything as a JSON file, restore it, or undo a restore.
// The PIN is never included, and restoring never changes it.
import { tx, req, get, put } from './db.js';
import { todayKey, formatGregorian, rollover } from './dates.js';

const $ = id => document.getElementById(id);
const STORES = ['meta', 'days', 'tasks', 'templates', 'periods', 'goals', 'notes', 'habits', 'deenItems'];
const LOCAL = ['pin', 'safetyCopy', 'lastBackup', 'lastCloud', 'autoBackup']; // meta records that stay on this phone
let app, pending;

export const snapshot = () => tx(STORES, 'readonly', async s => {
  const stores = {};
  for (const name of STORES) stores[name] = await req(s[name].getAll());
  stores.meta = stores.meta.filter(r => !LOCAL.includes(r.key));
  return { app: 'planner', version: 1, created: new Date().toISOString(), stores };
});

function validate(data) {
  const safe = r => r && /^[\w:-]+$/.test(r.id ?? r.key ?? r.date);
  if (data?.app !== 'planner' || data.version !== 1 || !STORES.every(n => Array.isArray(data.stores?.[n]) && data.stores[n].every(safe))) {
    throw new Error('This file is not a planner backup, or it is damaged');
  }
  return data;
}

// All or nothing: if any record fails, the current data stays as it was.
const replaceAll = data => tx(STORES, 'readwrite', async s => {
  for (const name of STORES) {
    if (name === 'meta') {
      for (const key of await req(s.meta.getAllKeys())) if (!LOCAL.includes(key)) await req(s.meta.delete(key));
    } else await req(s[name].clear());
    for (const record of data.stores[name]) {
      if (name !== 'meta' || !LOCAL.includes(record.key)) await req(s[name].put(record));
    }
  }
});

async function download() {
  const data = await snapshot();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  link.download = `planner-backup-${todayKey()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  await put('meta', { key: 'lastBackup', value: todayKey() });
  await app.render();
  app.toast('Backup download started. Check your Downloads folder.');
}

export function showPreview(data) {
  pending = validate(data);
  const s = pending.stores;
  $('preview').textContent = `Saved on ${new Date(pending.created).toLocaleString('en-GB')}. It holds ${s.days.length} days, ${s.tasks.length} tasks, ${s.goals.length} goals, ${s.notes.length} notes and ${s.habits.length} habits.`;
  $('restoreDialog').showModal();
}

async function restore(data) {
  await put('meta', { key: 'safetyCopy', value: await snapshot() });
  await replaceAll(data);
  await rollover();
  await app.render();
  app.toast('Backup restored');
}

export async function renderBackup() {
  const cloud = (await get('meta', 'lastCloud'))?.value;
  const last = [(await get('meta', 'lastBackup'))?.value, cloud && todayKey(new Date(cloud))].filter(Boolean).sort().pop();
  const old = !last || (new Date(todayKey()) - new Date(last)) / 86400000 > 7;
  $('backupNote').textContent = `${last ? `Last backup: ${formatGregorian(last)}.` : 'No backup yet.'}${old ? ' Download one in Settings to keep your entries safe.' : ''}`;
  $('undoRestore').hidden = !await get('meta', 'safetyCopy');
}

export function initBackup(helpers) {
  app = helpers;
  const run = p => p.catch(app.fail);
  $('download').onclick = () => run(download());
  $('chooseFile').onclick = () => $('file').click();
  $('file').onchange = () => {
    const file = $('file').files[0];
    if (file) run(file.text().then(text => showPreview(JSON.parse(text))));
    $('file').value = '';
  };
  $('confirmRestore').onclick = () => { $('restoreDialog').close(); run(restore(pending)); };
  $('cancelRestore').onclick = () => $('restoreDialog').close();
  $('undoRestore').onclick = () => run((async () => restore((await get('meta', 'safetyCopy')).value))());
}
