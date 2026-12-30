// Checks the built site, not the source. Run through `npm test`, which builds
// first. CI runs it between the build and the deploy, so a failure here keeps
// the last good version live.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const read = (f) => readFileSync(join(site, f), 'utf8');
const pages = readdirSync(site).filter((f) => f.endsWith('.html'));
const home = read('index.html');
const main = home.slice(home.indexOf('<div class="wrap">'), home.indexOf('<footer>'));

const menu = (html, label) => {
  const m = html.match(new RegExp(`<details class="navmenu[^"]*"[^>]*><summary>${label}</summary>(.*?)</details>`, 's'));
  assert.ok(m, `no ${label} menu`);
  return [...m[1].matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((x) => [x[1], x[2]]);
};

test('every page has the maps dropdown and the collapsed planning menu', () => {
  for (const f of pages) {
    const html = read(f);
    assert.deepEqual(menu(html, 'Maps'), [
      ['map.html', 'Mexico City map'],
      ['riviera-map.html', 'Puerto Morelos map'],
    ], f);
    assert.deepEqual(menu(html, 'More').map((x) => x[1]).sort(), [
      'Costs', 'Decisions', 'Open questions', 'Taco votes', 'Taco walk', 'To do',
    ], f);
    assert.ok(!/<details class="navmenu[^>]*\sopen/.test(html), `${f} ships a menu open`);
  }
});

test('the planning pages are only in the menu, not in the top row', () => {
  const row = home.match(/<div class="navlinks">(.*?)<\/div>/s)[1];
  for (const f of ['costs', 'decisions', 'open-questions', 'tasks', 'results', 'tacos', 'map', 'riviera-map']) {
    assert.ok(!row.includes(`href="${f}.html"`), f);
  }
});

test('the home page leads with the eleven days', () => {
  const order = [...main.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ['calendar', 'places', 'weather', 'lodging', 'flights']);
  assert.equal([...main.matchAll(/class="day /g)].length, 11);
});

test('no money on the home page', () => {
  assert.ok(!/\$\s?\d|You owe|What it costs/.test(main));
});

test('both stays read as booked, with links and numbers', () => {
  const stays = main.slice(main.indexOf('id="lodging"'), main.indexOf('id="flights"'));
  assert.equal([...stays.matchAll(/class="tag ok">booked/g)].length, 2);
  assert.match(stays, /href="https:\/\/www\.airbnb\.com\/rooms\/881238784886784781"/);
  assert.match(stays, /href="https:\/\/www\.hyatt\.com\/dreams\/[^"]+"/);
  assert.match(stays, /href="tel:\+529988728888"/);
  assert.match(stays, /href="tel:\+18662373267"/);
});

test('the forecast covers every day at both stops and says when it was read', () => {
  const w = main.slice(main.indexOf('id="weather"'), main.indexOf('id="lodging"'));
  assert.equal([...w.matchAll(/class="wx"/g)].length, 2);
  assert.equal([...w.matchAll(/% chance of rain/g)].length, 12);
  assert.match(w, /Forecast from AccuWeather, read \w{3} \d+ \w{3}/);
  assert.equal([...w.matchAll(/href="https:\/\/www\.accuweather\.com\//g)].length, 2);
});

test('flights on the home page are folded shut', () => {
  const f = main.slice(main.indexOf('id="flights"'));
  assert.equal([...f.matchAll(/<details class="fold">/g)].length, 3);
  assert.ok(!/<details class="fold"[^>]*open/.test(f));
  assert.ok(!f.includes('<table'));
});

test('nothing says a booked thing is not booked', () => {
  for (const f of ['index.html', 'stays.html', 'itinerary.html', 'flights.html', 'map.html', 'riviera-map.html']) {
    assert.ok(!/(Jade|Casa KM)[^.<]{0,60}not booked|not booked yet|decided but not booked|partly paid|still have to book/i.test(read(f)), f);
  }
});

test('every internal link lands on a page and an anchor that exist', () => {
  for (const f of pages) {
    const html = read(f).replace(/<script\b.*?<\/script>/gs, '');
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      if (/^(https?:|tel:|mailto:|assets\/)/.test(href)) continue;
      const [path, hash] = href.split('#');
      const target = (path || f).split('?')[0];
      assert.ok(existsSync(join(site, target)), `${f} links to missing ${href}`);
      if (hash) assert.ok(read(target).includes(`id="${hash}"`), `${f} links to missing anchor ${href}`);
    }
  }
});

test('no build artefacts leaked into the copy', () => {
  for (const f of pages) {
    const text = read(f).replace(/<script\b.*?<\/script>/gs, '').replace(/<[^>]+>/g, ' ');
    assert.ok(!/\bundefined\b|\[object Object\]|\bNaN\b|\bnull\b/.test(text), f);
  }
});

test('arrival day goes straight from the airport to the house', () => {
  const html = read('itinerary.html');
  const day = html.slice(html.indexOf('id="2026-12-29"'), html.indexOf('id="2026-12-30"'));
  assert.match(day, /Straight from the airport to Casa KM/);
  assert.ok(!/late lunch near the house|16:00/.test(day));
  assert.match(main, /come straight from the airport/);
});

test('the taco map labels the Airbnb and Matthew\'s hostel', () => {
  const stays = JSON.parse(read('tacos.html').match(/"stays":(\[.*?\]),"colour"/)[1]);
  assert.deepEqual(stays.map((s) => [s.n, s.label]), [
    ['Casa KM', 'Our Airbnb'],
    ['Anys Hostal', "Matthew's hostel"],
  ]);
  for (const s of stays) assert.ok(s.lat && s.lon && s.addr && s.links, s.n);
});

test('locals tags name their source, on the taco page only', () => {
  const data = JSON.parse(read('tacos.html').match(/var DATA = (\{.*\});\n/)[1]);
  const chula = data.places.find((p) => p.n === 'Tacos La Chula');
  assert.ok(chula.local && !chula.approx);
  assert.match(chula.tags, /Recommended by Locals.*Source: Our driver.*Source: Friend in the city/);
  assert.deepEqual(data.places.filter((p) => p.local).map((p) => p.n).sort(),
    ['Tacos La Chula', 'Tacos La Once Mil', 'Taqueria Orinoco']);
  assert.ok(!read('map.html').includes('ptag--local'));
});

test('the taco page opens on the planned route and offers free roam', () => {
  const html = read('tacos.html');
  assert.match(html, /data-mode-set="route" aria-pressed="true">Planned route</);
  assert.match(html, /data-mode-set="roam" aria-pressed="false">Free roam</);
});

test('the city map offers the location button, off by default', () => {
  assert.match(read('map.html'), /id="tw-me" aria-pressed="false" hidden>Show where I am</);
  assert.match(read('map.html'), /id="tw-near" hidden>/);
  for (const f of ['map.html', 'riviera-map.html', 'tacos.html']) {
    for (const [, js] of read(f).matchAll(/<script>(.*?)<\/script>/gs)) new Function(js);
  }
});
