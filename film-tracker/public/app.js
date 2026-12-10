import * as B from './backend.js';
/* global parseOrder, parseMembership */

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = n => (n < 0 ? '−$' : '$') + Math.abs(n).toFixed(2);
const norm = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '');
const num = s => parseFloat(String(s).replace(/[^\d.]/g, '')) || 0;
const r2 = n => Math.round(n * 100) / 100;
const monthKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const toD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) };
const nice = s => toD(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const isoOf = s => { const [m, d, y] = s.split('/'); return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` }; // email "12/9/2026"
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };
const say = s => { $('status').textContent = s };

// The signed-in person's data (backend.js keeps the lasting copy under users/<their id>/)
let settings = {}, mail = {}, orders = {}, favs = {}, manual = [];
const reset = () => { settings = {}; mail = { cancelled: [], cancelIds: [], at: 0 }; orders = {}; favs = {}; manual = [] };
reset();
let movies = (() => { try { return JSON.parse(localStorage.getItem('ft.films')) || {} } catch { return {} } })(); // film info is the same for everyone
let list = [], shown = [];

// Each AMC order email that isn't cancelled and whose show has started is a movie seen.
const live = () => { const c = new Set(mail.cancelled); return Object.values(orders).map(x => x.o).filter(e => e && !c.has(e.order)) };
const fromMail = () => live().filter(e => isoOf(e.date) <= todayIso())
  .map(e => ({ title: e.title, date: isoOf(e.date), format: e.format || 'Standard', ticket: e.saved, fee: e.fee, total: r2(e.saved + e.fee), mail: e }));
const upcoming = () => live().filter(e => isoOf(e.date) > todayIso()).length;
const allRows = () => [...fromMail(), ...manual.map(m => ({ ...m, manual: true }))];
// A-List cost from membership receipt emails: first charge date, latest amount.
function detected() {
  const ms = Object.values(orders).map(x => x.m).filter(Boolean).map(m => ({ ...m, iso: isoOf(m.date) })).sort((a, b) => a.iso.localeCompare(b.iso));
  return ms.length ? { price: ms[ms.length - 1].total, since: ms[0].iso } : {};
}
const audKey = e => e.theatre + '|' + e.auditorium;
const genresOf = r => movies[norm(r.title)]?.genres || [];
const TOD = ['Morning', 'Afternoon', 'Evening', 'Late night'];
const todOf = r => { const t = r.mail?.time?.match(/(\d+):\d+ ([AP])/); if (!t) return '';
  const h = t[1] % 12 + (t[2] === 'P' ? 12 : 0); return TOD[h < 12 ? 0 : h < 17 ? 1 : h < 21 ? 2 : 3] };
const SPECIAL = /early access|screen unseen|sunrise|premium|q&a|anniversary|encore|reissue|series|\(re\d+\)/i;
function monthsBetween(a, b) { // charges from a up to b, counting the first
  if (b < a) return 0;
  const lastDay = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate(); // billed on the 31st -> last day of short months
  return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + (b.getDate() >= Math.min(a.getDate(), lastDay) ? 1 : 0);
}
console.assert(monthsBetween(new Date(2026, 6, 31), new Date(2026, 8, 30)) === 3 && monthsBetween(new Date(2026, 6, 31), new Date(2026, 8, 29)) === 2
  && monthsBetween(new Date(2026, 6, 31), new Date(2026, 11, 10)) === 5 && monthsBetween(new Date(2026, 7, 1), new Date(2026, 6, 1)) === 0, 'monthsBetween self-check');

function hue(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h }
function posterHTML(r) {
  const m = movies[norm(r.title)];
  if (m?.poster && /^https:\/\//.test(m.poster)) return `<img class="poster" src="${esc(m.poster)}" alt="${esc(r.title)} poster" loading="lazy">`;
  const h = hue(r.title);
  return `<div class="fall" style="background:linear-gradient(160deg,hsl(${h} 60% 35%),hsl(${(h + 40) % 360} 70% 15%))">${esc(r.title)}</div>`;
}

function render() {
  const rows = shown = allRows(), now = new Date();
  const det = detected(), first = rows.reduce((m, r) => (!m || r.date < m ? r.date : m), '');
  const price = settings.price ?? det.price ?? null, since = settings.since || det.since || first || todayIso();
  if (document.activeElement !== $('price')) $('price').value = price ?? '';
  if (document.activeElement !== $('since')) $('since').value = since;
  $('sync').textContent = mail.at ? 'Refresh' : 'Connect Gmail';
  const gross = rows.reduce((s, r) => s + r.total, 0);
  const months = monthsBetween(toD(since), now), cost = months * (price || 0), net = gross - cost;
  $('net').textContent = rows.length ? usd(net) : '—'; $('net').classList.toggle('neg', net < 0);
  $('netline').textContent = !rows.length ? (mail.at ? 'No AMC movies found yet. Add one by hand, or check it’s the Gmail you book with.' : 'AMC emails in Gmail? Press “Connect Gmail”. Otherwise press “Add a movie” after each show.')
    : price == null ? `${usd(gross)} in tickets + fees saved. Enter your monthly A-List cost to see what you really saved.`
    : `${usd(gross)} in tickets + fees saved − ${usd(cost)} membership (${months} mo × ${usd(price)})`;
  $('costbar').style.width = gross ? Math.min(100, cost / gross * 100) + '%' : '0';
  $('cnt').textContent = rows.length;
  const times = {}; for (const r of rows) times[norm(r.title)] = (times[norm(r.title)] || 0) + 1;
  const best = rows.reduce((b, r) => (!b || r.total > b.total ? r : b), null);
  const daysIn = Math.max(1, Math.round((now - toD(since)) / 864e5));
  $('stats').innerHTML = [
    ['Avg ticket value', rows.length ? usd(rows.reduce((s, r) => s + r.ticket, 0) / rows.length) : '—'],
    ['Real cost per movie', rows.length ? usd(cost / rows.length) : '—'],
    ['Fees waived', usd(rows.reduce((s, r) => s + r.fee, 0))],
    ['Different films', Object.keys(times).length],
    ['A movie every', rows.length ? (daysIn / rows.length).toFixed(1) + ' days' : '—'],
    ['Biggest save', best ? usd(best.total) : '—', best && best.title],
    ...(upcoming() ? [['Coming up', upcoming() + ' booked']] : []),
  ].map(([k, v, s]) => `<div class="stat"><span class="lbl">${k}</span><b>${esc(v)}</b>${s ? `<span class="lbl">${esc(s)}</span>` : ''}</div>`).join('');

  // filter options come from the data; keep what's picked
  for (const r of rows) { r.genres = genresOf(r); r.tod = todOf(r) }
  const fill = (id, vals, label = v => v) => { const v = $(id).value;
    // set .value, not a selected attribute: the attribute would become the form's reset default
    $(id).innerHTML = '<option value="">All</option>' + vals.map(x => `<option value="${esc(x)}">${esc(label(x))}</option>`).join('');
    $(id).value = vals.includes(v) ? v : '' };
  const uniq = a => [...new Set(a.filter(Boolean))].sort();
  const pickTh = $('f-theatre').value;
  fill('f-theatre', uniq(rows.map(r => r.mail?.theatre)));
  fill('f-aud', uniq(rows.filter(r => r.mail && (!pickTh || r.mail.theatre === pickTh)).map(r => audKey(r.mail))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    k => { const [t, a] = k.split('|'); return `Aud ${a}${pickTh ? '' : ' · ' + t}${favs[k]?.fav ? ' ★' : ''}` });
  fill('f-genre', uniq(rows.flatMap(r => r.genres)), g => g[0].toUpperCase() + g.slice(1));
  fill('f-format', uniq(rows.map(r => r.format)));
  fill('f-rating', uniq(rows.map(r => r.mail?.rating)));
  fill('f-month', uniq(rows.map(r => r.date.slice(0, 7))).reverse(), k => toD(k + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
  fill('f-tod', TOD.filter(t => rows.some(r => r.tod === t)));
  const F = id => $(id).value, q = $('q').value.trim().toLowerCase();
  list = rows.filter(r => (!q || [r.title, r.format, r.mail?.theatre, r.mail?.seats, r.mail && 'aud ' + r.mail.auditorium, r.mail?.rating, ...r.genres].filter(Boolean).join(' ').toLowerCase().includes(q))
    && (!F('f-theatre') || r.mail?.theatre === F('f-theatre')) && (!F('f-aud') || (r.mail && audKey(r.mail) === F('f-aud')))
    && (!F('f-genre') || r.genres.includes(F('f-genre'))) && (!F('f-format') || r.format === F('f-format'))
    && (!F('f-rating') || r.mail?.rating === F('f-rating')) && (!F('f-month') || r.date.startsWith(F('f-month')))
    && (!F('f-tod') || r.tod === F('f-tod')) && (!$('f-fav').checked || (r.mail && favs[audKey(r.mail)]?.fav))
    && (!$('f-rep').checked || times[norm(r.title)] > 1) && (!$('f-early').checked || SPECIAL.test(r.title)));
  const sorts = { new: (a, b) => b.date.localeCompare(a.date), old: (a, b) => a.date.localeCompare(b.date), saved: (a, b) => b.total - a.total,
    title: (a, b) => a.title.localeCompare(b.title), aud: (a, b) => (a.mail ? audKey(a.mail) : '~').localeCompare(b.mail ? audKey(b.mail) : '~', undefined, { numeric: true }) };
  list.sort(sorts[F('sort')] || sorts.new);
  $('count').textContent = `${list.length} of ${rows.length} movies · ${usd(list.reduce((s, r) => s + r.total, 0))} saved`;
  const nth = {}; // which viewing this is, oldest = 1st
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) r.nth = nth[norm(r.title)] = (nth[norm(r.title)] || 0) + 1;
  $('grid').innerHTML = list.length ? list.map((r, i) => `<button class="card" data-i="${i}">
    ${times[norm(r.title)] > 1 ? `<span class="rep">Viewing ${r.nth} of ${times[norm(r.title)]}</span>` : ''}
    <div class="pwrap">${posterHTML(r)}</div><div class="meta"><strong>${esc(r.title)}</strong><span>${nice(r.date)}${r.mail?.time ? ' · ' + esc(r.mail.time) : ''}</span><br>
    ${r.mail ? `<span>${esc(r.mail.theatre)} · Aud ${esc(r.mail.auditorium)}${favs[audKey(r.mail)]?.fav ? ' ★' : ''}</span><br>` : ''}
    ${r.format ? `<span class="tag">${esc(r.format)}</span>` : ''}${r.mail?.rating ? `<span class="tag">${esc(r.mail.rating)}</span>` : ''}
    ${r.genres.length ? `<span class="genre">${esc(r.genres.join(' · '))}</span>` : ''}<div class="sv">Saved ${usd(r.total)}</div></div></button>`).join('')
    : `<div class="empty">${rows.length ? 'No match.' : 'No movies yet.'}</div>`;

  const auds = {};
  for (const r of rows) if (r.mail) { const k = audKey(r.mail); (auds[k] ||= { e: r.mail, n: 0, fmts: new Set() }).n++; auds[k].fmts.add(r.format) }
  const audList = Object.entries(auds).sort((a, b) => b[1].n - a[1].n);
  $('auds').innerHTML = audList.map(([k, a]) => `<div class="aud">
    <button class="star" data-k="${esc(k)}" aria-pressed="${!!favs[k]?.fav}" aria-label="Favorite auditorium ${esc(a.e.auditorium)}">★</button>
    <div><b>Auditorium ${esc(a.e.auditorium)} · ${a.n} visit${a.n > 1 ? 's' : ''}</b><span class="lbl">${esc(a.e.theatre)} · ${esc([...a.fmts].filter(Boolean).join(', '))}</span></div>
    <input data-k="${esc(k)}" value="${esc(favs[k]?.note || '')}" placeholder="Screen size, notes" aria-label="Notes for auditorium ${esc(a.e.auditorium)}"></div>`).join('')
    || '<div class="empty">No AMC emails read yet.</div>';
  const th = {}; for (const [, a] of audList) th[a.e.theatre] = (th[a.e.theatre] || 0) + a.n;
  const topTh = Object.entries(th).sort((a, b) => b[1] - a[1])[0];
  if (audList.length) $('stats').insertAdjacentHTML('beforeend', `<div class="stat"><span class="lbl">Top auditorium</span><b>Aud ${esc(audList[0][1].e.auditorium)} (${audList[0][1].n}×)</b><span class="lbl">${esc(audList[0][1].e.theatre)}</span></div>
    <div class="stat"><span class="lbl">Top theatre</span><b>${esc(topTh[0])}</b><span class="lbl">${topTh[1]} visits</span></div>`);

  const bym = {};
  for (const r of rows) { const k = r.date.slice(0, 7); bym[k] = (bym[k] || 0) + r.total }
  const keys = Object.keys(bym).sort().reverse(), max = Math.max(1, ...Object.values(bym));
  $('months').innerHTML = keys.map(k => `<div><span>${toD(k + '-01').toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</span><i style="width:${bym[k] / max * 100}%"></i><span>${usd(bym[k])}</span></div>`).join('')
    || '<div class="empty">Nothing yet.</div>';
}

function openDetail(r) {
  const m = movies[norm(r.title)] || {};
  const e = r.mail || {}, fav = e.theatre && favs[audKey(e)];
  const rows = [['Seen', nice(r.date) + (e.time ? ' · ' + e.time : '')], ['Theatre', e.theatre], ['Address', e.address],
    ['Auditorium', e.auditorium && e.auditorium + (fav?.fav ? ' ★ favorite' : '')], ['Screen notes', fav?.note], ['Seats', e.seats],
    ['Format', (r.format || '') + (e.format && e.format !== r.format ? ` (${e.format})` : '')], ['Rating', e.rating], ['Tickets', e.tickets],
    ['Ticket saved', usd(r.ticket)], ['Fee saved', usd(r.fee)], ['Total saved', usd(r.total)],
    ['Genre', (r.genres || []).join(', ')], ['Time of day', r.tod],
    ['Order #', e.order], ['Booked', e.orderDate], ['Film', m.name], ['Released', m.year]].filter(x => x[1]);
  const all = shown.filter(x => norm(x.title) === norm(r.title));
  if (all.length > 1) rows.push(['All viewings', all.map(x => nice(x.date) + (x.format ? ' · ' + x.format : '')).join(', ')]);
  $('dlg').innerHTML = `<div class="dl"><div class="pwrap">${posterHTML(r)}</div><div class="in"><h2>${esc(r.title)}</h2>
   ${m.plot ? `<p>${esc(m.plot)}</p>` : ''}<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
   ${m.url && /^https:\/\//.test(m.url) ? `<p><a href="${esc(m.url)}" target="_blank" rel="noopener">More on TMDB</a></p>` : ''}
   ${r.manual ? '<p><button class="ghost del">Remove this movie</button></p>' : ''}</div></div>
   <button class="x" aria-label="Close">✕</button>`;
  $('dlg').querySelector('.x').onclick = () => $('dlg').close();
  const del = $('dlg').querySelector('.del');
  if (del) del.onclick = () => { manual = manual.filter(x => x.id !== r.id); B.delManual(r.id).catch(saveErr); $('dlg').close(); render() };
  $('dlg').showModal();
}
document.addEventListener('click', e => { const c = e.target.closest('.card'); if (c) openDetail(list[+c.dataset.i]) });
$('dlg').addEventListener('click', e => { if (e.target === $('dlg')) $('dlg').close() });
$('find').addEventListener('input', render);
$('find').addEventListener('submit', e => e.preventDefault());
$('find').addEventListener('reset', () => setTimeout(render)); // after the form clears

const saveErr = () => say('Could not save just now. It will be saved when you’re back online.');
let prefTimer;
const savePrefs = () => { clearTimeout(prefTimer); prefTimer = setTimeout(() => B.savePrefs({ favs, settings }).catch(saveErr), 600) };
$('auds').addEventListener('click', e => { const b = e.target.closest('.star'); if (!b) return;
  const k = b.dataset.k; favs[k] = { ...favs[k], fav: !favs[k]?.fav }; render(); savePrefs() });
// keep typed notes in favs as they're typed so a re-render can't wipe them; save on change
$('auds').addEventListener('input', e => { const k = e.target.dataset.k; if (k && e.target.tagName === 'INPUT') favs[k] = { ...favs[k], note: e.target.value } });
$('auds').addEventListener('change', e => { const k = e.target.dataset.k; if (!k || e.target.tagName !== 'INPUT') return;
  favs[k] = { ...favs[k], note: e.target.value.trim() }; savePrefs() });
$('price').onchange = () => { const v = parseFloat($('price').value); settings.price = isNaN(v) || v < 0 ? null : v; savePrefs(); render() };
$('since').onchange = () => { settings.since = $('since').value || null; savePrefs(); render() };

// Read the person's AMC emails. Each email is read once; what it says is kept in their account.
async function readAll(ids, each) {
  let i = 0, done = 0;
  const work = async () => { while (i < ids.length) { const id = ids[i++]; each(id, await B.mailBody(id)); say(`Reading AMC emails… ${++done} of ${ids.length}`) } };
  await Promise.all([work(), work(), work(), work()]);
}
async function sync() {
  $('sync').disabled = true; let msg = '';
  try {
    say('Connecting to Gmail…'); await B.connectGmail();
    say('Looking for AMC emails…');
    const ids = await B.listMail('from:email.amctheatres.com subject:"Order Number"');
    await readAll(ids.filter(id => !(id in orders)), (id, b) => { orders[id] = { o: parseOrder(b), m: parseMembership(b) }; B.saveOrder(id, orders[id]).catch(saveErr) });
    // shortcut: a cancel email counts if any 10-digit number in it is a known order number; recheck if AMC changes wording
    const known = new Set(live().map(e => e.order));
    const cids = await B.listMail('from:email.amctheatres.com (cancel OR cancelled OR canceled OR refund) -subject:"Order Number"');
    await readAll(cids.filter(id => !mail.cancelIds.includes(id)), (id, b) => {
      for (const n of b.match(/\b\d{10}\b/g) || []) if (known.has(n) && !mail.cancelled.includes(n)) mail.cancelled.push(n);
      mail.cancelIds.push(id) });
    mail.at = Date.now(); B.saveMail(mail).catch(saveErr);
    msg = `Found ${Object.values(orders).filter(x => x.o).length} AMC orders in your Gmail.`;
  } catch (e) { msg = 'Gmail: ' + (e.message || e) }
  finally { say(msg + ` · ${new Date().toLocaleString()}`); $('sync').disabled = false; render(); films() }
}
$('sync').onclick = sync;

// Posters and film info, fetched once per title for everyone using this browser.
let filming = false;
async function films() {
  if (filming) return; filming = true;
  try {
    const todo = [...new Set(allRows().map(r => r.title))].filter(t => !movies[norm(t)]);
    for (const t of todo) {
      try { const info = await B.filmInfo(t); if (!info) break; movies[norm(t)] = info } catch { break } // no key or TMDB down: try again next visit
      try { localStorage.setItem('ft.films', JSON.stringify(movies)) } catch {}
      render();
    }
  } finally { filming = false }
}

// Add a movie by hand, or from a pasted AMC email
let showing = null;
$('add').onclick = () => {
  $('dlg').innerHTML = `<form class="addf" id="addf"><h2>Add a movie</h2>
    <label class="lbl">Paste an AMC order email (optional)<textarea id="a-paste" placeholder="Paste the whole email text here, then press Fill in"></textarea></label>
    <div class="row"><button type="button" class="ghost" id="a-fill">Fill in from email</button><span id="a-msg" class="lbl" role="status"></span></div>
    <div class="fgrid">
      <label class="wide">Title<input id="a-title" list="a-titles" autocomplete="off" required><datalist id="a-titles"></datalist></label>
      <label>Date seen<input id="a-date" type="date" required></label>
      <label>Showtime<input id="a-time" placeholder="7:00 PM"></label>
      <label>Theatre<input id="a-theatre" placeholder="AMC …"></label>
      <label>Auditorium<input id="a-aud"></label>
      <label>Seats<input id="a-seats"></label>
      <label>Format<input id="a-format" placeholder="IMAX, Dolby…"></label>
      <label>Ticket saved ($)<input id="a-ticket" type="number" step="0.01" min="0"></label>
      <label>Fee saved ($)<input id="a-fee" type="number" step="0.01" min="0"></label>
    </div>
    <div class="row"><button>Save movie</button><button type="button" class="ghost" id="a-cancel">Cancel</button></div></form>`;
  let parsed = null; const v = id => $(id).value.trim();
  // most people go to the same theatre and pay about the same: start from their last movie
  const last = [...allRows()].sort((a, b) => b.date.localeCompare(a.date))[0];
  $('a-date').value = todayIso();
  if (last) { $('a-theatre').value = last.mail?.theatre || ''; $('a-format').value = last.format === 'Standard' ? '' : last.format || ''; $('a-ticket').value = last.ticket || ''; $('a-fee').value = last.fee || '' }
  (showing ||= B.nowShowing().catch(() => [])).then(ts => { $('a-titles') && ($('a-titles').innerHTML = ts.map(t => `<option value="${esc(t)}">`).join('')) });
  $('a-cancel').onclick = () => $('dlg').close();
  $('a-fill').onclick = () => {
    parsed = parseOrder($('a-paste').value);
    if (!parsed) { $('a-msg').textContent = 'Couldn’t read that. Paste the full AMC order email, or fill in the boxes.'; $('a-msg').classList.add('err'); return }
    $('a-msg').classList.remove('err'); $('a-msg').textContent = 'Filled in. Check it, then save.';
    for (const [id, x] of [['a-title', parsed.title], ['a-date', isoOf(parsed.date)], ['a-time', parsed.time], ['a-theatre', parsed.theatre], ['a-aud', parsed.auditorium],
      ['a-seats', parsed.seats], ['a-format', parsed.format], ['a-ticket', parsed.saved], ['a-fee', parsed.fee]]) $(id).value = x ?? '';
  };
  $('addf').onsubmit = e => { e.preventDefault();
    const ticket = num($('a-ticket').value), fee = num($('a-fee').value);
    const mailOf = v('a-theatre') && v('a-aud') ? { ...(parsed || {}), order: '', title: v('a-title'), time: v('a-time'), theatre: v('a-theatre'), auditorium: v('a-aud'), seats: v('a-seats'),
      format: v('a-format'), rating: parsed?.rating || '', address: parsed?.address || '', tickets: parsed?.tickets || '' } : null;
    const m = { id: Date.now().toString(36), title: v('a-title'), date: v('a-date'), format: v('a-format'), ticket, fee, total: r2(ticket + fee), mail: mailOf };
    manual.push(m); B.saveManual(m).catch(saveErr); $('dlg').close(); render(); films(); say(`Added ${m.title}.`) };
  $('dlg').showModal(); $('a-paste').focus();
};

// Install on phones and computers (Chrome/Edge offer this; on iPhone use Share → Add to Home Screen)
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('install').hidden = false });
$('install').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; $('install').hidden = true };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// Email sign-in: one form, three buttons
const AUTH_ERR = { 'auth/invalid-credential': 'Wrong email or password.', 'auth/wrong-password': 'Wrong email or password.', 'auth/user-not-found': 'No account with that email. Press Create account.',
  'auth/email-already-in-use': 'That email already has an account. Press Sign in.', 'auth/weak-password': 'Password needs at least 6 characters.',
  'auth/invalid-email': 'That email doesn’t look right.', 'auth/missing-password': 'Type a password.', 'auth/too-many-requests': 'Too many tries. Wait a few minutes.',
  'auth/operation-not-allowed': 'Email sign-in isn’t turned on for this app yet.' };
const emsg = (s, bad) => { $('e-msg').textContent = s; $('e-msg').classList.toggle('err', !!bad) };
const eauth = (f, done) => { const m = $('e-mail').value.trim(), pw = $('e-pass').value;
  if (!$('e-mail').checkValidity()) return emsg('Type your email first.', true);
  emsg('One moment…'); return f(m, pw).then(() => emsg(done || ''), e => emsg(AUTH_ERR[e.code] || 'Could not sign in: ' + (e.message || e), true)) };
$('ef').onsubmit = e => { e.preventDefault(); eauth(B.signInEmail) };
$('e-new').onclick = () => { if ($('e-pass').value.length < 6) return emsg('Pick a password with at least 6 characters.', true); eauth(B.signUpEmail) };
$('e-reset').onclick = () => eauth(m => B.resetPassword(m), 'Check your email for a link to set a new password.');
$('signin').onclick = () => B.signIn().catch(e => { if (!/popup-closed|cancelled/.test(e.code || '')) alertGate('Sign-in failed: ' + (e.message || e)) });
$('signout').onclick = () => B.signOut();
const alertGate = s => { $('setup').hidden = false; $('setup').textContent = s };

if (!B.configured()) { $('setup').hidden = false; $('signin').disabled = true; $('ef').hidden = true }
else B.start(async u => {
  reset(); $('dlg').open && $('dlg').close();
  document.body.classList.toggle('out', !u);
  if (!u) { render(); $('who').textContent = ''; say(''); return } // wipe the last person's movies off the page
  $('who').textContent = 'Signed in as ' + (u.email || u.name);
  render(); say('Loading your movies…');
  try {
    const d = await B.loadAll();
    orders = d.orders || {}; manual = d.manual || [];
    if (d.prefs) { favs = { ...(d.prefs.favs || {}) }; settings = { ...(d.prefs.settings || {}) } }
    if (d.mail) mail = { cancelled: [], cancelIds: [], at: 0, ...d.mail };
    say(mail.at ? `Last checked Gmail ${new Date(mail.at).toLocaleString()}. Press Refresh for new movies.` : 'AMC emails in Gmail? Press “Connect Gmail”. Otherwise press “Add a movie” after each show.');
  } catch (e) { say('Could not load your movies: ' + (e.message || e)) }
  render(); films();
}).catch(e => alertGate('Could not start: ' + (e.message || e)));
