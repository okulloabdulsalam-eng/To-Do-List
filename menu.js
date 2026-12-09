// Section buttons: show one part of the app at a time.
const $ = id => document.getElementById(id);
const MENUS = {
  deen: [['prayers', 'Prayers'], ['sunnah', 'Sunnah and Quran'], ['fasting', 'Fasting'], ['charity', 'Charity'], ['goals', 'Goals']],
  dunya: [['tasks', 'Tasks'], ['habits', 'Habits'], ['notes', 'Notes'], ['goals', 'Goals']],
  other: [['plan', 'Plan'], ['goals', 'Goals']]
};
const chosen = {};
let tab = 'today', side = 'deen';
const key = () => tab === 'today' ? side : 'other';
const groupOf = title => /charity/i.test(title) ? 'charity' : /^Fard/.test(title) ? 'prayers' : /^(Fasting|White)/.test(title) ? 'fasting' : 'sunnah';

export const closeSettings = () => { for (const k in chosen) if (chosen[k] === 'settings') delete chosen[k]; };

export function applyMenu(newTab = tab, newSide = side) {
  tab = newTab;
  side = newSide;
  const now = chosen[key()] ??= MENUS[key()][0][0];
  const settings = now === 'settings', goals = now === 'goals';
  const focused = document.activeElement?.dataset?.menu;
  $('menu').innerHTML = [...MENUS[key()], ['settings', '⚙ Settings']]
    .map(([id, label]) => `<button data-menu="${id}" aria-pressed="${id === now}">${label}</button>`).join('');
  if (focused) $('menu').querySelector(`[data-menu="${focused}"]`)?.focus({ preventScroll: true });

  for (const s of document.querySelectorAll('#list > section, #more > section')) s.hidden = groupOf(s.querySelector('h2').textContent) !== now;
  for (const el of document.querySelectorAll('[data-group]')) el.hidden = el.dataset.group !== now;
  for (const el of document.querySelectorAll('[data-part]')) el.hidden = el.dataset.part !== now;
  $('summary').hidden = $('reminder').hidden = now !== 'prayers';
  $('deen').hidden = settings || goals || tab !== 'today' || side !== 'deen';
  $('dunya').hidden = settings || goals || tab !== 'today' || side !== 'dunya';
  $('view').hidden = settings || (tab === 'today' && !goals);
  $('goalBox').hidden = !goals;
  $('periodBox').hidden = tab !== 'today';
  $('settingsBox').hidden = !settings;
  $('add').hidden = side !== 'dunya' || !['tasks', 'plan'].includes(now);
}

$('menu').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  chosen[key()] = b.dataset.menu;
  applyMenu();
  scrollTo(0, 0);
});
