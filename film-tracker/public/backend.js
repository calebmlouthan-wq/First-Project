// Everything that talks to the outside: Firebase (sign-in + each person's data), Gmail, TMDB.
// The page imports only this module, so a test can swap it for a fake.
import cfg from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.14.1/';
const GMAIL = 'https://www.googleapis.com/auth/gmail.readonly';
let fb = null, auth = null, fs = null, me = null;

export const configured = () => !!(cfg.firebase?.apiKey && !/YOUR_/.test(cfg.firebase.apiKey) && cfg.googleClientId && !/YOUR_/.test(cfg.googleClientId));

// Sign-in. onUser gets {uid, email, name} or null.
export async function start(onUser) {
  const [app, a, f] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]);
  fb = { ...a, ...f };
  const inst = app.initializeApp(cfg.firebase);
  auth = a.getAuth(inst);
  fs = f.initializeFirestore(inst, { localCache: f.persistentLocalCache() }); // works offline, syncs when back
  a.onAuthStateChanged(auth, u => { me = u; onUser(u && { uid: u.uid, email: u.email || '', name: u.displayName || '' }) });
}
export const signIn = () => fb.signInWithPopup(auth, new fb.GoogleAuthProvider());
// Email + password, for people without a Google account (e.g. AOL)
export const signUpEmail = (email, pass) => fb.createUserWithEmailAndPassword(auth, email, pass);
export const signInEmail = (email, pass) => fb.signInWithEmailAndPassword(auth, email, pass);
export const resetPassword = email => fb.sendPasswordResetEmail(auth, email);
export const signOut = () => { tok = null; return fb.signOut(auth) };

// One person's data, all under users/<uid>/ (firestore.rules lets only that person in).
//   meta/prefs  {favs, settings}     meta/mail {cancelled, cancelIds, at}
//   orders/<gmail message id> {o: parsed order | null, m: membership receipt | null}
//   manual/<id> movie added by hand
const p = (...s) => ['users', me.uid, ...s].join('/');
export async function loadAll() {
  const { getDoc, getDocs, doc, collection } = fb;
  const [prefs, mail, orders, manual] = await Promise.all([getDoc(doc(fs, p('meta', 'prefs'))), getDoc(doc(fs, p('meta', 'mail'))),
    getDocs(collection(fs, p('orders'))), getDocs(collection(fs, p('manual')))]);
  return { prefs: prefs.exists() ? prefs.data() : null, mail: mail.exists() ? mail.data() : null,
    orders: Object.fromEntries(orders.docs.map(d => [d.id, d.data()])), manual: manual.docs.map(d => d.data()) };
}
const put = (path, v) => fb.setDoc(fb.doc(fs, path), JSON.parse(JSON.stringify(v))); // drops undefined, which Firestore refuses
export const savePrefs = v => put(p('meta', 'prefs'), v);
export const saveMail = v => put(p('meta', 'mail'), v);
export const saveOrder = (id, v) => put(p('orders', id), v);
export const saveManual = m => put(p('manual', m.id), m);
export const delManual = id => fb.deleteDoc(fb.doc(fs, p('manual', id)));

// Gmail, read-only, straight from the browser. The token lives in memory only.
let tok = null;
const loadScript = src => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok();
  const s = Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => no(new Error('Could not load Google sign-in')) }); document.head.append(s) });
// Must run from a click: Google opens a small window the first time.
export async function connectGmail() {
  if (tok && tok.exp > Date.now()) return;
  await loadScript('https://accounts.google.com/gsi/client');
  await new Promise((ok, no) => google.accounts.oauth2.initTokenClient({
    client_id: cfg.googleClientId, scope: GMAIL, hint: me?.email,
    callback: r => r.error ? no(new Error(r.error_description || r.error)) : (tok = { v: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000 }, ok()),
    error_callback: e => no(new Error(e.message || e.type || 'Gmail window closed')),
  }).requestAccessToken({ prompt: '' }));
}
async function gget(path) {
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, { headers: { Authorization: 'Bearer ' + tok.v } });
  if (r.status === 401) { tok = null; throw new Error('Gmail sign-in expired. Press Refresh again.') }
  if (!r.ok) throw new Error(`Gmail said ${r.status}`);
  return r.json();
}
export async function listMail(q) {
  const out = []; let pageToken = '';
  do { const j = await gget(`messages?maxResults=100&q=${encodeURIComponent(q)}${pageToken ? '&pageToken=' + pageToken : ''}`);
    out.push(...(j.messages || []).map(m => m.id)); pageToken = j.nextPageToken || '' } while (pageToken);
  return out;
}
export const mailBody = async id => mailText((await gget(`messages/${id}?format=full`)).payload);

// Gmail message payload -> plain text: the text/plain part, else the HTML part with tags turned into line breaks.
const b64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
export function mailText(payload) {
  const parts = []; const walk = x => { if (!x) return; if (x.parts) x.parts.forEach(walk); else if (x.body?.data) parts.push(x) }; walk(payload);
  const plain = parts.find(x => x.mimeType === 'text/plain'); if (plain) return b64(plain.body.data);
  const html = parts.find(x => x.mimeType === 'text/html'); if (!html) return '';
  const d = new DOMParser().parseFromString(b64(html.body.data).replace(/<(br|\/p|\/div|\/tr|\/td|\/h\d|\/li|\/table)\b[^>]*>/gi, '$&\n'), 'text/html');
  d.querySelectorAll('style,script,head').forEach(x => x.remove());
  return (d.body?.textContent || '').replace(/[ \t ]+/g, ' ');
}

// Posters + film info from TMDB. AMC titles carry event words; strip them to find the film.
export const cleanTitle = t => t
  .replace(/^AMC Screen Unseen \((.+)\)$/i, '$1').replace(/^Sunrise Screening - /i, '')
  .replace(/\s*-\s*Early Access.*$/i, '').replace(/:?\s*(Premium )?Early Access$/i, '')
  .replace(/:?\s*(\d+(st|nd|rd|th) Anniversary|Reissue|Encore|Re-?release)\b.*$/i, '').replace(/\s*\(\d{4}\)$/, '')
  .replace(/^Disney'?s /i, '').replace(/\bHOPE\b/, 'Hope').replace(/[:\s-]+$/, '').trim();
let genreNames = null;
async function tget(path) {
  const r = await fetch('https://api.themoviedb.org/3/' + path, { headers: { Authorization: 'Bearer ' + cfg.tmdbToken } });
  if (!r.ok) throw new Error('TMDB ' + r.status);
  return r.json();
}
// Titles in theatres now and soon, to suggest while someone types a movie name
export async function nowShowing() {
  if (!cfg.tmdbToken || /YOUR_/.test(cfg.tmdbToken)) return [];
  const lists = await Promise.all(['now_playing', 'upcoming'].map(l => tget(`movie/${l}?language=en-US&region=US`).catch(() => ({}))));
  return [...new Set(lists.flatMap(j => (j.results || []).map(m => m.title)))];
}
export async function filmInfo(title) {
  if (!cfg.tmdbToken || /YOUR_/.test(cfg.tmdbToken)) return null;
  genreNames ||= Object.fromEntries((await tget('genre/movie/list?language=en-US')).genres.map(g => [g.id, g.name]));
  const name = cleanTitle(title);
  const res = (await tget(`search/movie?query=${encodeURIComponent(name)}&include_adult=false&language=en-US`)).results || [];
  const lc = name.toLowerCase();
  const m = res.find(x => x.title.toLowerCase() === lc) || res[0]; // TMDB ranks by popularity: first exact title wins
  if (!m) return { miss: true };
  return { name: m.title, year: (m.release_date || '').slice(0, 4), plot: m.overview || '', url: 'https://www.themoviedb.org/movie/' + m.id,
    poster: m.poster_path ? 'https://image.tmdb.org/t/p/w500' + m.poster_path : '', genres: (m.genre_ids || []).map(g => (genreNames[g] || '').toLowerCase()).filter(Boolean) };
}
