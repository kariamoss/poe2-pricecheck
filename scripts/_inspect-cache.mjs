import { readFileSync } from 'node:fs';
const c = JSON.parse(readFileSync(new URL('../audit-reports/last-live-cache.json', import.meta.url), 'utf8'));
console.log('top keys:', Object.keys(c));
console.log('catalogs:', Array.isArray(c.catalogs) ? `array ${c.catalogs.length}` : typeof c.catalogs);
if (Array.isArray(c.catalogs)) {
  for (const cat of c.catalogs) {
    console.log(' catalog id:', cat.id, 'keys:', Object.keys(cat), cat.stats ? `stats=${cat.stats.length}` : '');
    if (cat.stats) console.log('   sample stat:', JSON.stringify(cat.stats[0]));
  }
}
console.log('samples:', Array.isArray(c.samples) ? `array ${c.samples.length}` : typeof c.samples);
if (Array.isArray(c.samples)) {
  for (const s of c.samples.slice(0, 5)) console.log(' sample:', s.category ?? s.id ?? Object.keys(s));
  const one = c.samples.find((s) => JSON.stringify(s).includes('Hate Thunder'));
  if (one) {
    console.log('--- Hate Thunder sample ---');
    console.log(JSON.stringify(one, null, 1).slice(0, 6000));
  }
}
console.log('fetchErrors:', JSON.stringify(c.fetchErrors));