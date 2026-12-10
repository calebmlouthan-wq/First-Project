// Stand-in for public/backend.js in tests: same exports, in-memory data, no Google or network.
const S = window.__fake;
let onUser = null;
const pre = () => 'users/' + S.user.uid + '/';
export const configured = () => true;
export async function start(cb) { onUser = cb; setTimeout(() => cb(S.user)) }
export async function signIn() { onUser(S.user) }
export async function signOut() { S.user = null; onUser(null) }
export async function loadAll() {
  const b = pre(), orders = {}, manual = [];
  for (const k in S.store) { if (k.startsWith(b + 'orders/')) orders[k.slice(b.length + 7)] = S.store[k]; if (k.startsWith(b + 'manual/')) manual.push(S.store[k]) }
  return { prefs: S.store[b + 'meta/prefs'] || null, mail: S.store[b + 'meta/mail'] || null, orders, manual };
}
const put = (k, v) => { const x = JSON.parse(JSON.stringify(v)); S.store[pre() + k] = x; return window.__w(pre() + k, x) };
export const savePrefs = v => put('meta/prefs', v);
export const saveMail = v => put('meta/mail', v);
export const saveOrder = (id, v) => put('orders/' + id, v);
export const saveManual = m => put('manual/' + m.id, m);
export const delManual = id => { delete S.store[pre() + 'manual/' + id]; return window.__w(pre() + 'manual/' + id, null) };
export async function connectGmail() { S.calls.push('connect') }
export async function listMail(q) { S.calls.push('list'); return Object.keys(/cancel/.test(q) ? S.cancels : S.mail) }
export async function mailBody(id) { return S.mail[id] || S.cancels[id] }
export async function filmInfo(t) { return S.films[t] || { miss: true } }
// email accounts: S.accounts = {email: password}
const err = code => Object.assign(new Error(code), { code });
export async function signUpEmail(e, p) { S.accounts ||= {}; if (S.accounts[e]) throw err('auth/email-already-in-use'); if (p.length < 6) throw err('auth/weak-password');
  S.accounts[e] = p; S.user = { uid: 'e-' + e, email: e }; onUser(S.user) }
export async function signInEmail(e, p) { if ((S.accounts || {})[e] !== p) throw err('auth/invalid-credential'); S.user = { uid: 'e-' + e, email: e }; onUser(S.user) }
export async function resetPassword(e) { S.calls.push('reset:' + e) }
export async function nowShowing() { return ['Zootopia 2', 'Wicked: For Good'] }
