// Download posters + info from Wikipedia into posters/ and movies.json.
// Run: NODE_USE_ENV_PROXY=1 node amc-log/fetch-posters.js < titles.txt   (one sheet title per line)
// movies.json is keyed by norm(title), the same key index.html uses.
const fs = require('fs'), path = require('path');
const dir = __dirname, out = path.join(dir, 'movies.json');
const movies = JSON.parse(fs.readFileSync(out, 'utf8'));
const norm = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '');

// Sheet names that aren't the Wikipedia page name.
const OVERRIDE = {
  spidermanbrandnewday: 'Spider-Man: Brand New Day', spidermanbrandnewbrandnewday: 'Spider-Man: Brand New Day',
  minionsandmonsters: 'Minions & Monsters', moana: 'Moana (2026 film)', muppetstreasureisland: 'Muppet Treasure Island',
  yourname10thanniversary: 'Your Name', lalaland10thanniversary: 'La La Land', coyotevsacme: 'Coyote vs. Acme',
  akira: 'Akira (1988 film)', cars20thanniversary: 'Cars (film)', avengersendgameencore: 'Avengers: Endgame',
  thenightmarebeforechristmas: 'The Nightmare Before Christmas', fridaythe13thwelcometohorrorwoodseries: 'Friday the 13th (1980 film)',
  dunepartonereissue2026: 'Dune (2021 film)',
  duneparttworeissue2026: 'Dune: Part Two', sunrisescreeningthehungergamessunriseonthereaping: 'The Hunger Games: Sunrise on the Reaping',
  fockerinlaw: 'Focker-in-Law', behemoth: 'Behemoth!', toystory5: 'Toy Story 5',
};
const clean = t => t
  .replace(/^AMC Screen Unseen \((.+)\)$/i, '$1').replace(/^Sunrise Screening - /i, '')
  .replace(/\s*-\s*Early Access.*$/i, '').replace(/:?\s*(Premium )?Early Access$/i, '')
  .replace(/\bHOPE\b/, 'Hope').replace(/Ebeneizer/i, 'Ebenezer').trim();

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url) { // Wikimedia rate-limits bursts: wait and retry on 429
  for (let i = 0; ; i++) {
    await sleep(1500);
    const r = await fetch(url, { headers: { 'User-Agent': 'amc-log-poster-fetch/1.0' } });
    if (r.status !== 429 || i === 5) return r;
    await sleep(5000 * 2 ** i);
  }
}
async function summary(page) {
  const r = await get('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(page.replace(/ /g, '_')));
  if (!r.ok) return null;
  const j = await r.json();
  const isFilm = /film|movie/i.test((j.description || '') + ' ' + (j.extract || '').slice(0, 300));
  return j.type === 'standard' && isFilm ? j : null;
}
const info = s => ({ year: (s.description || '').match(/\b(19|20)\d\d\b/)?.[0] || '', plot: s.extract || '',
  url: s.content_urls?.desktop?.page || '', wiki: s.title });

(async () => {
  const titles = [...new Set(fs.readFileSync(0, 'utf8').split('\n').map(s => s.trim()).filter(Boolean))];
  const byWiki = {}; // two sheet names for one film share one download
  for (const title of titles) {
    const key = norm(title);
    if (movies[key]?.poster && fs.existsSync(path.join(dir, movies[key].poster))) continue;
    const name = OVERRIDE[key] || clean(title);
    const tries = OVERRIDE[key] ? [name] : [`${name} (2026 film)`, `${name} (film)`, name];
    let s = null;
    for (const t of tries) if ((s = await summary(t))) break;
    if (!s) { console.log('miss  ', title); continue }
    if (byWiki[s.title]) { movies[key] = byWiki[s.title]; console.log('same  ', title); continue }
    const src = s.thumbnail ? s.thumbnail.source.replace(/\/\d+px-/, '/500px-') : s.originalimage?.source;
    if (!src) { movies[key] = info(s); console.log('noimg ', title, '->', s.title); continue }
    const img = await get(src);
    if (!img.ok) { console.log('miss  ', title, 'image', img.status); continue }
    const ext = (src.match(/\.(jpe?g|png|webp|gif)$/i) || [, 'jpg'])[1].toLowerCase();
    const file = 'posters/' + norm(s.title) + '.' + ext;
    fs.writeFileSync(path.join(dir, file), Buffer.from(await img.arrayBuffer()));
    movies[key] = byWiki[s.title] = { ...info(s), poster: file };
    fs.writeFileSync(out, JSON.stringify(movies, null, 1) + '\n');
    console.log('ok    ', title, '->', s.title);
  }
  fs.writeFileSync(out, JSON.stringify(movies, null, 1) + '\n');
})();
