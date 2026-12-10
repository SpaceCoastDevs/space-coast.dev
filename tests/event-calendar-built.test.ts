import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../dist/events/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const uid = (calendar: string) => calendar.match(/^UID:(.+)\r?$/m)?.[1].trim();
const feed = read('events.ics');
const feedUids = [...feed.matchAll(/^UID:(.+)\r?$/gm)].map((match) => match[1].trim());
const source = new URL('../src/content/event/', import.meta.url);
const records = readdirSync(source).flatMap((group) =>
  readdirSync(new URL(`${group}/`, source))
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(readFileSync(new URL(`${group}/${file}`, source), 'utf8')))
);
const mirrorRecords = records.filter(
  ({ sourceUrl, sourceIdentity }) =>
    (sourceIdentity?.provider === 'eventbrite' && sourceIdentity.id === '2004500909179') ||
    /^https:\/\/(?:www\.)?eventbrite\.com\/e\/(?:[^/?]+-)?2004500909179\/?(?:[?#]|$)/.test(sourceUrl)
);
const mirrorPaths = new Set(mirrorRecords.map(({ start, slug }) => `${start.slice(0, 10)}/${slug}`));

test('built feed has unique occurrence UIDs', () => {
  assert.equal(feedUids.length, records.length - mirrorRecords.length);
  assert.equal(new Set(feedUids).size, feedUids.length);
});

test('November/December individual downloads match the same feed occurrence', () => {
  const values = ['2026-11-18', '2026-12-16'].map((date) => {
    const calendar = read(`${date}/space-coast-devs-monthly-meetup.ics`);
    const value = uid(calendar);
    assert.ok(value);
    const feedEvent = feed.split('BEGIN:VEVENT').find((event) => uid(event) === value);
    assert.ok(feedEvent);
    assert.equal(feedEvent.match(/^DTSTART:(.+)$/m)?.[1], calendar.match(/^DTSTART:(.+)$/m)?.[1]);
    return value;
  });
  assert.notEqual(values[0], values[1]);
});

const calendarProperty = (calendar: string, property: string) =>
  calendar
    .replace(/\r?\n[ \t]/g, '')
    .split(/\r?\n/)
    .find((line) => line.startsWith(`${property}:`))
    ?.slice(property.length + 1);

const anchorHref = (html: string, label: string) =>
  [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"[^>]*>([^<]*)<\/a>/g)].find((match) =>
    match[2].trim().endsWith(label)
  )?.[1];

test('exact December mirror is absent from aggregate but keeps its detail and individual download', () => {
  assert.equal(mirrorRecords.length, 1);
  const canonicalPath = '2026-12-16/space-coast-devs-monthly-meetup';
  const canonicalUid = uid(read(`${canonicalPath}.ics`));
  assert.equal(canonicalUid, 'e--r3jPIJ5Xg-FdHQyxJwrXUoURSY2Ib0jYHOQ6iAOU@space-coast.dev');
  assert.equal(feedUids.filter((value) => value === canonicalUid).length, 1);

  const [{ start, slug, sourceUrl }] = mirrorRecords;
  const path = `${start.slice(0, 10)}/${slug}`;
  const calendar = read(`${path}.ics`);
  const mirrorUid = uid(calendar);
  assert.ok(mirrorUid);
  assert.ok(!feedUids.includes(mirrorUid));
  assert.equal(calendarProperty(calendar, 'URL'), sourceUrl);

  const detail = read(`${path}/index.html`);
  const sourceHref = sourceUrl.replace(
    /[&"<>]/g,
    (character: string) =>
      ({
        '&': '&amp;',
        '"': '&quot;',
        '<': '&lt;',
        '>': '&gt;',
      })[character]!
  );
  assert.equal(anchorHref(detail, 'View event source'), sourceHref);
  assert.equal(anchorHref(detail, 'Add to calendar'), `/events/${path}.ics`);
  assert.equal(anchorHref(detail, 'All events'), '/events');
  assert.equal(
    anchorHref(read(`${canonicalPath}/index.html`), 'All events'),
    '/events#event-2026-12-16-space-coast-devs-monthly-meetup'
  );
});

test('every other individual ICS uses an identity from the feed', () => {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    for (const file of readdirSync(new URL(`${entry.name}/`, root))) {
      const path = `${entry.name}/${file}`;
      if (file.endsWith('.ics') && !mirrorPaths.has(path.slice(0, -4))) assert.ok(feedUids.includes(uid(read(path))!));
    }
  }
});

test('built daily list shows the canonical event but not the mirror', () => {
  const html = read('2026-12-16/index.html');
  assert.match(html, /\/events\/2026-12-16\/space-coast-devs-monthly-meetup/);
  assert.doesNotMatch(html, /\/events\/2026-12-16\/december-space-coast-devs-meetup/);
});
