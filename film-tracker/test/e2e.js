// End-to-end test of Film Tracker with a fake backend (no Google, no network).
// Run: (cd public && python3 -m http.server 8766) & node test/e2e.js
const { chromium } = require('playwright');
const fs = require('fs');
const tpl = (o) => `
 Order Number:
https://click.email.amctheatres.com/?qs=x
${o.order}

 Order Date: ${o.orderDate}

 Ticket Confirmation#:

https://click.email.amctheatres.com/?qs=y
0750095119

 ${o.title}

 ${o.time} ${o.date}

 ${o.theatre}

 The listed showtime is when trailers and additional content begin. The movie will start 25-30 minutes after the listed showtime.

 ${o.format ? o.format + '\n' : ''} (${o.rating})

 Auditorium: ${o.aud}

 Reserved Seats: ${o.seat}

 Ticket: 1 Adult; $13.89

 1 AMC Stubs A-List Savings: -$13.89

 Ticket Total: $0.00

 Waived Convenience Fee:$2.69

 We've got you covered.

 ${o.theatre}

 8030 Renaissance Parkway

 Durham, NC 27713
`;
const S = 'AMC Southpoint 17', D = 'AMC Durham 15';
const emails = {
  t1: tpl({ order: '1200000001', orderDate: '12/5/2026', title: 'Behemoth!', time: '6:35 PM', date: '12/9/2026', theatre: S, format: 'MacGuffins', rating: 'R', aud: '14', seat: 'E5' }),
  t2: tpl({ order: '1200000002', orderDate: '11/10/2026', title: 'Dune: Part Two Reissue (2026)', time: '7:00 PM', date: '11/14/2026', theatre: S, format: 'IMAX', rating: 'PG-13', aud: '1', seat: 'H10' }),
  t3: tpl({ order: '1200000003', orderDate: '11/10/2026', title: 'Dune: Part One Reissue (2026)', time: '2:00 PM', date: '11/14/2026', theatre: S, format: 'IMAX', rating: 'PG-13', aud: '1', seat: 'H11' }),
  t4: tpl({ order: '1200000004', orderDate: '11/25/2026', title: 'Focker-In-Law', time: '9:30 PM', date: '11/29/2026', theatre: D, format: 'Dolby Cinema', rating: 'PG-13', aud: '3', seat: 'D7' }),
  // logged in the sheet on 9/4 but the show was 9/5 -> second-pass match
  t5: tpl({ order: '1200000005', orderDate: '9/1/2026', title: 'Akira', time: '11:00 AM', date: '9/5/2026', theatre: S, format: 'IMAX', rating: 'R', aud: '1', seat: 'J9' }),
  // cancelled order: must not attach to anything
  t6: tpl({ order: '1200000006', orderDate: '12/1/2026', title: 'Hershey', time: '4:00 PM', date: '12/1/2026', theatre: D, format: '', rating: 'PG', aud: '9', seat: 'A1' }),
  t7: tpl({ order: '1200000007', orderDate: '12/1/2026', title: 'Hershey', time: '8:00 PM', date: '12/1/2026', theatre: S, format: '', rating: 'PG', aud: '14', seat: 'B2' }),
  t8: 'A-List Membership: $25.99\n Membership Total: $27.87\n Order Date: 7/31/2026', // not a ticket
};
const friendMail = {
  f1: tpl({ order: '2200000001', orderDate: '10/30/2026', title: 'Wicked: For Good', time: '1:00 PM', date: '11/1/2026', theatre: 'AMC Lincoln Square 13', format: 'IMAX', rating: 'PG', aud: '1', seat: 'M12' }),
  f2: tpl({ order: '2200000002', orderDate: '12/1/2026', title: 'Zootopia 2', time: '10:15 PM', date: '12/2/2026', theatre: 'AMC Lincoln Square 13', format: '', rating: 'PG', aud: '7', seat: 'C3' }),
  f3: tpl({ order: '2200000003', orderDate: '12/8/2026', title: 'Avatar: Fire and Ash', time: '7:00 PM', date: '12/20/2026', theatre: 'AMC Lincoln Square 13', format: 'IMAX', rating: 'PG-13', aud: '1', seat: 'N10' }),
};
const cancelMail = { c1: 'Your reservation for order 1200000006 has been cancelled.' };

const films = { 'Behemoth!': { name: 'Behemoth!', year: '2026', plot: 'A sea story.', url: 'https://www.themoviedb.org/movie/1', poster: 'https://image.tmdb.org/t/p/w500/b.jpg', genres: ['horror', 'thriller'] },
  'Akira': { name: 'Akira', year: '1988', plot: 'Neo-Tokyo.', url: 'https://www.themoviedb.org/movie/2', poster: 'https://image.tmdb.org/t/p/w500/a.jpg', genres: ['animation', 'science fiction'] } };
const fake = fs.readFileSync(__dirname + '/fake-backend.js', 'utf8');
const store = {};

async function page(browser, { user, mail = {}, cancels = {} }) {
  const p = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
  const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) || m.type() === 'assert') errs.push(m.type() + ': ' + m.text()) });
  await p.exposeFunction('__w', (k, v) => { if (v === null) delete store[k]; else store[k] = v });
  await p.addInitScript(f => { window.__fake = { ...f, calls: [] } }, { user, store, mail, cancels, films });
  await p.route('**/backend.js', r => r.fulfill({ contentType: 'text/javascript', body: fake }));
  await p.route(/image\.tmdb\.org|fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await p.goto('http://localhost:8766/');
  return { p, errs };
}
const status = p => p.textContent('#status');
const until = (p, re) => p.waitForFunction(r => new RegExp(r).test(document.getElementById('status').textContent), re.source, { timeout: 10000 });

(async () => {
  const browser = await chromium.launch();
  const fail = []; const check = (ok, msg) => { if (!ok) fail.push(msg); console.log((ok ? 'PASS ' : 'FAIL ') + msg) };
  const future = tpl({ order: '1200000009', orderDate: '12/8/2026', title: 'Avatar: Fire and Ash', time: '7:00 PM', date: '12/20/2099', theatre: S, format: 'IMAX', rating: 'PG-13', aud: '1', seat: 'N10' });
  const ownerMail = { ...emails, t9: future };

  // signed out
  const a = await page(browser, { user: null, mail: ownerMail, cancels: cancelMail });
  await a.p.waitForTimeout(200);
  check(await a.p.isVisible('#signin') && !(await a.p.isVisible('#grid')), 'signed out: only the sign-in screen');
  await a.p.evaluate(() => { window.__fake.user = { uid: 'u1', email: 'one@example.com' } });
  await a.p.click('#signin'); await until(a.p, /Connect Gmail/);
  check(await a.p.isVisible('#grid') && /one@example.com/.test(await a.p.textContent('#who')), 'after sign-in: app + who');
  check(await a.p.textContent('#sync') === 'Connect Gmail', 'first time: Connect Gmail button');
  await a.p.click('#sync'); await until(a.p, /AMC orders/);
  console.log('status:', await status(a.p));
  check(await a.p.textContent('#cnt') === '6', '6 past movies (cancelled + future left out)');
  check(/Coming up\s*1 booked/.test(await a.p.textContent('#stats')), 'future show under Coming up');
  check(/5 mo × \$27\.87/.test(await a.p.textContent('#netline')), 'cost found from membership email');
  check(Object.keys(store).filter(k => k.startsWith('users/u1/orders/')).length === Object.keys(ownerMail).length, 'each email saved once in own folder');
  check(store['users/u1/meta/mail']?.cancelled?.includes('1200000006'), 'cancel saved');
  await a.p.waitForTimeout(200);
  check(await a.p.locator('img.poster').count() === 2, 'posters from TMDB info');
  check((await a.p.$$eval('#f-genre option', o => o.map(x => x.value))).includes('horror'), 'genre filter from TMDB');
  await a.p.selectOption('#f-genre', 'horror'); check(/^1 of 6/.test(await a.p.textContent('#count')), 'genre filter works'); await a.p.click('button[type=reset]');
  await a.p.locator('.card', { hasText: 'Behemoth' }).click(); const d = await a.p.textContent('#dlg'); await a.p.click('.x');
  check(/Auditorium\s*14/.test(d) && /E5/.test(d) && /A sea story/.test(d) && /More on TMDB/.test(d), 'detail: auditorium, seat, plot, TMDB link');
  await a.p.locator('.star').first().click(); await a.p.locator('.aud input').first().fill('IMAX laser'); await a.p.locator('.aud input').first().press('Tab'); await a.p.waitForTimeout(800);
  check(Object.values(store['users/u1/meta/prefs']?.favs || {}).some(f => f.fav && f.note === 'IMAX laser'), 'favorite + note saved');
  await a.p.fill('#price', '25'); await a.p.press('#price', 'Tab'); await a.p.waitForTimeout(800);
  check(store['users/u1/meta/prefs'].settings.price === 25, 'price saved');
  check(a.errs.length === 0, 'no errors (owner) ' + a.errs);

  // same person, new device: no Gmail needed
  const b = await page(browser, { user: { uid: 'u1', email: 'one@example.com' } });
  await until(b.p, /Last checked Gmail/);
  check(await b.p.textContent('#cnt') === '6' && await b.p.inputValue('#price') === '25', 'new device: movies + price come back without Gmail');
  check(!(await b.p.evaluate(() => window.__fake.calls)).length && await b.p.textContent('#sync') === 'Refresh', 'no Gmail calls until Refresh');
  check(b.errs.length === 0, 'no errors (device 2) ' + b.errs);

  // another person
  const c = await page(browser, { user: { uid: 'u2', email: 'two@example.com' }, mail: { x1: emails.t5 } });
  await until(c.p, /Connect Gmail/); await c.p.click('#sync'); await until(c.p, /AMC orders/);
  check(await c.p.textContent('#cnt') === '1' && !/Behemoth/.test(await c.p.textContent('#grid')), 'second person sees only their movie');
  check(/Enter your monthly A-List cost/.test(await c.p.textContent('#netline')), 'asks second person for their cost');
  await c.p.click('#add'); await c.p.fill('#a-paste', emails.t4); await c.p.click('#a-fill');
  check(await c.p.inputValue('#a-aud') === '3', 'paste fills form');
  await c.p.click('#addf button:not([type])'); await c.p.waitForTimeout(100);
  check(await c.p.textContent('#cnt') === '2' && Object.keys(store).some(k => k.startsWith('users/u2/manual/')), 'hand-added movie saved in own folder');
  await c.p.locator('.card', { hasText: 'Focker' }).click(); await c.p.click('.del'); await c.p.waitForTimeout(100);
  check(!Object.keys(store).some(k => k.startsWith('users/u2/manual/')), 'remove deletes it');
  check(store['users/u1/meta/prefs'].settings.price === 25 && !Object.keys(store).some(k => k.startsWith('users/u1/manual/')), 'first person untouched');
  await c.p.click('#signout'); await c.p.waitForTimeout(100);
  check(await c.p.isVisible('#signin') && await c.p.textContent('#cnt') === '0', 'sign out hides everything');
  check(c.errs.length === 0, 'no errors (person 2) ' + c.errs);

  // email account (no Google, no Gmail) — e.g. AOL
  const m = await page(browser, { user: null });
  await m.p.waitForTimeout(200);
  await m.p.fill('#e-mail', 'mom@aol.com'); await m.p.fill('#e-pass', 'secret1'); await m.p.click('#ef button:not([type])');
  check(/Wrong email or password/.test(await m.p.textContent('#e-msg')), 'email sign-in before account: clear error');
  await m.p.fill('#e-pass', '123'); await m.p.click('#e-new'); check(/at least 6/.test(await m.p.textContent('#e-msg')), 'short password refused');
  await m.p.fill('#e-pass', 'secret1'); await m.p.click('#e-new'); await until(m.p, /Add a movie/);
  check(/mom@aol.com/.test(await m.p.textContent('#who')) && await m.p.isVisible('#grid'), 'create account with AOL email → in the app');
  await m.p.click('#add');
  check(await m.p.inputValue('#a-date') === await m.p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }), 'add form starts at today');
  await m.p.waitForTimeout(100);
  check((await m.p.$$eval('#a-titles option', o => o.map(x => x.value))).includes('Zootopia 2'), 'title suggestions from what is showing');
  await m.p.fill('#a-title', 'Zootopia 2'); await m.p.fill('#a-theatre', 'AMC Classic 12'); await m.p.fill('#a-aud', '4'); await m.p.fill('#a-ticket', '12.5'); await m.p.fill('#a-fee', '2');
  await m.p.click('#addf button:not([type])'); await m.p.waitForTimeout(100);
  await m.p.click('#add');
  check(await m.p.inputValue('#a-theatre') === 'AMC Classic 12' && await m.p.inputValue('#a-ticket') === '12.5', 'next add remembers theatre + savings');
  await m.p.click('#a-cancel');
  check(await m.p.textContent('#cnt') === '1' && /Aud 4/.test(await m.p.textContent('#stats')), 'her movie counts, auditorium tracked');
  check(Object.keys(store).some(k => k.startsWith('users/e-mom@aol.com/manual/')), 'saved in her own folder');
  await m.p.click('#signout'); await m.p.waitForTimeout(100);
  await m.p.fill('#e-mail', 'mom@aol.com'); await m.p.fill('#e-pass', 'secret1'); await m.p.click('#ef button:not([type])'); await until(m.p, /Add a movie/);
  check(await m.p.textContent('#cnt') === '1', 'sign back in → her movie is there');
  await m.p.click('#signout'); await m.p.waitForTimeout(100); await m.p.fill('#e-mail', 'mom@aol.com'); await m.p.click('#e-reset');
  check(/Check your email/.test(await m.p.textContent('#e-msg')), 'forgot password sends reset');
  check(m.errs.length === 0, 'no errors (email user) ' + m.errs);

  // real backend helpers: Gmail payload -> text, title cleanup
  const r = await browser.newPage();
  await r.route('**/config.js', x => x.fulfill({ contentType: 'text/javascript', body: 'export default {}' }));
  await r.goto('http://localhost:8766/');
  const res = await r.evaluate(async ({ plainMail }) => {
    const B = await import('./backend.js');
    const enc = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const html = '<html><head><style>p{}</style></head><body><table>' + plainMail.split('\n').map(l => `<tr><td>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</td></tr>`).join('') + '</table></body></html>';
    const plain = parseOrder(B.mailText({ parts: [{ mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/plain', body: { data: enc(plainMail) } }, { mimeType: 'text/html', body: { data: enc(html) } }] }] }));
    const fromHtml = parseOrder(B.mailText({ mimeType: 'text/html', body: { data: enc(html) } }));
    return { plain, fromHtml, clean: ['Dune: Part Two Reissue (2026)', 'Cars: 20th Anniversary', 'AMC Screen Unseen (I Play Rocky)', 'Avengers Endgame: Encore', 'HOPE Premium Early Access', "Disney's Hexed", 'The North: Early Access'].map(B.cleanTitle), configured: B.configured() };
  }, { plainMail: emails.t1 });
  check(res.plain?.auditorium === '14' && res.plain?.title === 'Behemoth!', 'Gmail text/plain part parses');
  check(res.fromHtml?.auditorium === '14' && res.fromHtml?.seats === 'E5' && res.fromHtml?.date === '12/9/2026', 'Gmail HTML-only email parses');
  console.log('clean:', res.clean);
  check(res.clean.join('|') === 'Dune: Part Two|Cars|I Play Rocky|Avengers Endgame|Hope|Hexed|The North', 'AMC titles cleaned for TMDB search');
  check(res.configured === false, 'unfilled config detected');

  // phone + install bits
  await a.p.setViewportSize({ width: 360, height: 800 });
  check(await a.p.evaluate(() => document.documentElement.scrollWidth) <= 360, 'no sideways scroll at 360px');
  await a.p.screenshot({ path: __dirname + '/phone.png' });
  const man = JSON.parse(fs.readFileSync(__dirname + '/../public/manifest.webmanifest', 'utf8'));
  check(man.name === 'Film Tracker' && man.display === 'standalone' && man.icons.length === 2, 'manifest: Film Tracker, standalone, icons');
  check(await a.p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())), 'service worker registered');
  check(fs.readFileSync(__dirname + '/../public/parse.js', 'utf8') === fs.readFileSync(__dirname + '/../../amc-log/parse.js', 'utf8'), 'parse.js matches amc-log copy');
  console.log(fail.length ? '\nFAILED: ' + fail.length : '\nALL PASS');
  await browser.close();
})();
