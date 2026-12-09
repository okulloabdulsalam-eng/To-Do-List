// Email sign-in and cloud backups. Firebase is loaded only when first needed.
import { firebaseConfig } from './firebase-config.js';
import { get, put } from './db.js';
import { todayKey } from './dates.js';
import { snapshot, showPreview } from './backup.js';

const CDN = 'https://www.gstatic.com/firebasejs/13.4.0/firebase-';
const PART = 250000; // characters per document, safely under Firestore's 1 MB limit
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
let app, fb, busy = false;

const MESSAGES = {
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/email-already-in-use': 'That email already has an account. Tap Sign in.',
  'auth/invalid-email': 'Check the email address.',
  'auth/network-request-failed': 'The network failed. Try again when connected.',
  'auth/user-token-expired': 'Your session expired. Sign out, then sign in again.',
  'auth/too-many-requests': 'Too many attempts. Wait a while and try again.',
  'auth/operation-not-allowed': 'Turn on Email/Password in your Firebase console.',
  'permission-denied': 'Permission denied. Check the Firestore rules.',
  unavailable: 'The cloud could not be reached. Try again.'
};

async function load() {
  if (fb) return fb;
  if (firebaseConfig.apiKey === 'PASTE_HERE') throw new Error('Cloud backup is not set up yet. Add your settings to firebase-config.js.');
  const [core, A, F] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(`${CDN}${n}.js`)));
  const instance = core.initializeApp(firebaseConfig);
  const auth = A.getAuth(instance);
  await auth.authStateReady();
  return fb = { A, F, auth, db: F.getFirestore(instance) };
}

function user() {
  const u = fb.auth.currentUser;
  if (!u?.emailVerified) throw new Error('Sign in with a verified email to use cloud backup.');
  return u;
}
const backups = () => fb.F.collection(fb.db, 'users', user().uid, 'backups');
const backupDoc = id => fb.F.doc(fb.db, 'users', user().uid, 'backups', id);
const partDoc = (id, i) => fb.F.doc(fb.db, 'users', user().uid, 'backups', id, 'parts', String(i));

const toBase64 = bytes => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
};
const fromBase64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
async function keyFrom(passphrase, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: 310000, salt }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function upload() {
  const data = await snapshot();
  let text = JSON.stringify(data);
  const info = { created: data.created, items: Object.values(data.stores).reduce((n, list) => n + list.length, 0), encrypted: $('protect').checked };
  if (info.encrypted) {
    const pass = $('passphrase').value;
    if (pass.length < 8) throw new Error('Type a passphrase of at least 8 characters.');
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const secret = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(pass, salt), new TextEncoder().encode(text));
    Object.assign(info, { salt: toBase64(salt), iv: toBase64(iv) });
    text = toBase64(new Uint8Array(secret));
  }
  const id = String(Date.now());
  info.parts = Math.ceil(text.length / PART);
  info.size = new Blob([text]).size;
  for (let i = 0; i < info.parts; i++) await fb.F.setDoc(partDoc(id, i), { data: text.slice(i * PART, (i + 1) * PART) });
  await fb.F.setDoc(backupDoc(id), info); // written last, so only complete backups are listed
  await put('meta', { key: 'lastCloud', value: info.created });
  for (const old of (await list()).slice(10)) await erase(old.id, old.parts);
}

const list = async () => (await fb.F.getDocs(backups())).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.id - a.id);
const readParts = (id, count) => Promise.all(Array.from({ length: count }, async (_, i) => (await fb.F.getDoc(partDoc(id, i))).data().data));
async function erase(id, count) {
  await fb.F.deleteDoc(backupDoc(id));
  for (let i = 0; i < count; i++) await fb.F.deleteDoc(partDoc(id, i));
}

async function showList() {
  const rows = await list();
  $('cloudList').innerHTML = rows.map(b => `<li class="task">${new Date(b.created).toLocaleString('en-GB')}
    <small>${Math.ceil(b.size / 1024)} KB, ${b.items} items${b.encrypted ? ', passphrase protected' : ''}</small>
    <div class="actions"><button data-restore="${esc(b.id)}">Restore this backup</button><button data-erase="${esc(b.id)}">Delete this backup</button></div></li>`).join('') || '<li>No cloud backups yet.</li>';
}

async function restoreOne(id) {
  const info = (await fb.F.getDoc(backupDoc(id))).data();
  let text = (await readParts(id, info.parts)).join('');
  if (info.encrypted) {
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(info.iv) },
        await keyFrom($('passphrase').value, fromBase64(info.salt)), fromBase64(text));
      text = new TextDecoder().decode(plain);
    } catch { throw new Error('Type the passphrase used for this backup, then tap Restore again.'); }
  }
  showPreview(JSON.parse(text));
}

async function remove(id) {
  const info = (await fb.F.getDoc(backupDoc(id))).data();
  const parts = await readParts(id, info.parts); // kept for Undo
  await erase(id, info.parts);
  await showList();
  app.toast('Cloud backup deleted', async () => {
    for (let i = 0; i < parts.length; i++) await fb.F.setDoc(partDoc(id, i), { data: parts[i] });
    await fb.F.setDoc(backupDoc(id), info);
    await showList();
  });
}

export async function renderCloud() {
  const u = fb?.auth.currentUser;
  const online = navigator.onLine;
  $('cloudOpen').hidden = Boolean(fb);
  $('signedOut').hidden = !fb || Boolean(u);
  $('unverified').hidden = !u || u.emailVerified;
  $('signedIn').hidden = !u?.emailVerified;
  const [last, auto] = await Promise.all([get('meta', 'lastCloud'), get('meta', 'autoBackup')]);
  $('cloudStatus').textContent = !online ? 'You are offline. Local data is safe. Connect to back up.'
    : busy ? 'Working…' : !u ? 'Sign in to back up.'
    : !u.emailVerified ? `Verify ${u.email} using the link we emailed (check spam).`
    : `✓ Signed in as ${u.email}. Last cloud backup: ${last ? new Date(last.value).toLocaleString('en-GB') : 'none yet'}.`;
  $('auto').checked = Boolean(auto?.on);
  $('auto').disabled = $('protect').checked; // a passphrase is never saved, so it cannot run silently
  for (const b of document.querySelectorAll('#cloud button')) b.disabled = busy || !online;
}

// Runs one cloud action with a loading state and a plain-language error.
async function run(work, done) {
  if (busy) return;
  busy = true;
  try {
    await renderCloud();
    await load();
    await work();
    if (done) app.toast(done);
  } catch (e) {
    app.toast(MESSAGES[e.code] ?? (e.code ? `The cloud request failed (${e.code}).` : e.message));
  } finally {
    busy = false;
    await renderCloud();
  }
}

export function initCloud(helpers) {
  app = helpers;
  const fields = () => [$('email').value.trim(), $('password').value];
  $('cloudOpen').onclick = () => run(async () => {});
  $('signIn').onclick = () => run(async () => { await fb.A.signInWithEmailAndPassword(fb.auth, ...fields()); $('password').value = ''; }, 'Signed in');
  $('create').onclick = () => run(async () => {
    if ($('password').value.length < 8) throw new Error('Use a password of at least 8 characters.');
    const { user: u } = await fb.A.createUserWithEmailAndPassword(fb.auth, ...fields());
    await fb.A.sendEmailVerification(u);
    $('password').value = '';
  }, 'Account created. Open the verification email we sent you.');
  $('forgot').onclick = () => run(() => fb.A.sendPasswordResetEmail(fb.auth, fields()[0]), 'If that account exists, a reset email is on its way.');
  $('resend').onclick = () => run(() => fb.A.sendEmailVerification(fb.auth.currentUser), 'Verification email sent');
  $('verified').onclick = () => run(async () => { await fb.auth.currentUser.reload(); await fb.auth.currentUser.getIdToken(true); });
  for (const b of document.querySelectorAll('[data-signout]')) b.onclick = () => run(async () => { await fb.A.signOut(fb.auth); $('cloudList').replaceChildren(); }, 'Signed out');
  $('backupNow').onclick = () => run(async () => { await upload(); await app.render(); }, `Backup saved to your account, ${new Date().toLocaleString('en-GB')}`);
  $('showBackups').onclick = () => run(showList);
  $('cloudList').onclick = e => {
    const { restore, erase: gone } = e.target.dataset;
    if (restore) run(() => restoreOne(restore));
    if (gone) run(() => remove(gone));
  };
  $('auto').onchange = async () => {
    await put('meta', { key: 'autoBackup', on: $('auto').checked });
    app.toast($('auto').checked ? 'Auto backup on' : 'Auto backup off');
  };
  $('protect').onchange = async () => {
    if ($('protect').checked) await put('meta', { key: 'autoBackup', on: false });
    await renderCloud();
  };
  addEventListener('online', renderCloud);
  addEventListener('offline', renderCloud);
  renderCloud();
}

// Once a day, on opening, if the person turned it on. Never blocks the app.
export async function autoBackup() {
  const [auto, last] = await Promise.all([get('meta', 'autoBackup'), get('meta', 'lastCloud')]);
  if (!auto?.on || !navigator.onLine || (last && todayKey(new Date(last.value)) === todayKey())) return;
  await run(async () => {
    if (!fb.auth.currentUser?.emailVerified) return;
    await upload();
    await app.render();
    app.toast('Daily cloud backup saved');
  });
}
