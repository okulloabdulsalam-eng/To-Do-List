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
