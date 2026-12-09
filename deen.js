// Deen data shapes. Screens are added in step 3.
export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export function newDeenDay(date, isFriday) {
  const day = {
    date,
    prayers: Object.fromEntries(PRAYERS.map(p => [p, 'none'])), // none | jamaah | alone
    sunnah: { fajrBefore: false, dhuhrBefore: false, dhuhrAfter: false, maghribAfter: false, ishaAfter: false },
    extras: { witr: false, duha: false, quran: false, quranPages: 0, morningAdhkar: false, eveningAdhkar: false },
    custom: {},
    charity: { done: false, amount: null, note: '' }
  };
  if (isFriday) day.jumuah = { ghusl: false, early: false, kahf: false, salawat: false };
  return day;
}

export const SUNNAH = [
  ['fajrBefore', '2 before Fajr', 2], ['dhuhrBefore', '4 before Dhuhr', 4], ['dhuhrAfter', '2 after Dhuhr', 2],
  ['maghribAfter', '2 after Maghrib', 2], ['ishaAfter', '2 after Isha', 2]
];
export const EXTRAS = [['witr', 'Witr'], ['duha', 'Duha'], ['quran', 'Quran reading'],
  ['morningAdhkar', 'Morning adhkar'], ['eveningAdhkar', 'Evening adhkar']];

export const rakats = day => SUNNAH.reduce((sum, [key, , n]) => sum + (day.sunnah[key] ? n : 0), 0);
const allJamaah = day => PRAYERS.every(p => day.prayers[p] === 'jamaah');

// Days in a row with all 5 in jamaah. An unfinished today does not break the streak.
export function streak(days, today) {
  let count = 0;
  for (const day of [...days].sort((a, b) => b.date.localeCompare(a.date))) {
    if (day.date > today) continue;
    if (allJamaah(day)) count++;
    else if (day.date !== today) break;
  }
  return count;
}

// Share of prayers, sunnah and extra deeds ticked from weekStart to today.
export function weekPercent(days, weekStart, today, { hidden, custom }) {
  const ticks = days.filter(d => d.date >= weekStart && d.date <= today).flatMap(d => [
    ...PRAYERS.map(p => d.prayers[p] !== 'none'),
    ...SUNNAH.map(([k]) => d.sunnah[k]),
    ...EXTRAS.filter(([k]) => !hidden.includes(k)).map(([k]) => d.extras[k]),
    ...custom.map(c => Boolean(d.custom[c.id]))
  ]);
  return ticks.length ? Math.round(100 * ticks.filter(Boolean).length / ticks.length) : 0;
}
