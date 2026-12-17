import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { eventSchema } from '../src/utils/event-schema';
import {
  getEventCalendarUid as eventUid,
  isInAggregatedEventListings,
  type CalendarIdentity,
} from '../src/utils/event-calendar';

const getEventCalendarUid = (data: CalendarIdentity) => eventUid({ id: 'test', data });

const root = new URL('../src/content/event/', import.meta.url);
const paths = readdirSync(root).flatMap((group) =>
  readdirSync(new URL(`${group}/`, root))
    .filter((file) => file.endsWith('.json'))
    .map((file) => join(group, file))
);
const events = paths.map((path) => JSON.parse(readFileSync(new URL(path, root), 'utf8')));
const meetup = (date: string) =>
  events.find((event) => event.slug === 'space-coast-devs-monthly-meetup' && event.start.startsWith(date));

test('November 18 and December 16 occurrences have distinct UIDs', () => {
  assert.ok(meetup('2026-11-18'));
  assert.ok(meetup('2026-12-16'));
  assert.notEqual(getEventCalendarUid(meetup('2026-11-18')), getEventCalendarUid(meetup('2026-12-16')));
});

test('rescheduling, renaming, and changing URL presentation do not change provider identity', () => {
  const event = meetup('2026-11-18');
  const rescheduled = { ...event, start: '2026-11-19T18:00:00-05:00', title: 'New title', slug: 'new-slug' };
  assert.equal(getEventCalendarUid(event), getEventCalendarUid(rescheduled));
  assert.equal(
    getEventCalendarUid({ sourceUrl: 'https://www.eventbrite.com/e/old-title-tickets-123?ref=old' }),
    getEventCalendarUid({ sourceUrl: 'https://eventbrite.com/e/new-title-tickets-123/' })
  );
});

test('importer identities produce the same UIDs as legacy provider URLs', () => {
  const cases = [
    ['meetup', '316189327', 'https://www.meetup.com/space-coast-devs/events/316189327/'],
    ['eventbrite', '123', 'https://eventbrite.com/e/old-title-tickets-123/'],
    ['luma', 'abc', 'https://lu.ma/abc'],
  ] as const;
  for (const [provider, id, sourceUrl] of cases) {
    const legacyUid = getEventCalendarUid({ sourceUrl });
    const sourceIdentity = { provider, id };
    assert.equal(getEventCalendarUid({ sourceUrl, sourceIdentity }), legacyUid);
    assert.equal(getEventCalendarUid({ sourceUrl: 'https://example.com/new-url', sourceIdentity }), legacyUid);
  }
});

test('a historical override takes precedence over imported provider identity', () => {
  const data = { sourceUrl: 'https://www.meetup.com/space-coast-devs/events/315633028/' };
  const id = 'space-coast-devs/2026-08-19-space-coast-devs-monthly-meetup';
  const uid = eventUid({ id, data });
  assert.notEqual(uid, getEventCalendarUid(data));
  assert.equal(eventUid({ id, data: { ...data, sourceIdentity: { provider: 'meetup', id: '315633028' } } }), uid);
});

test('same ID across providers is not the same calendar event', () => {
  assert.notEqual(
    getEventCalendarUid({ sourceUrl: 'https://www.meetup.com/group/events/123/' }),
    getEventCalendarUid({ sourceUrl: 'https://www.eventbrite.com/e/title-tickets-123' })
  );
});

test('aggregate exclusion survives importer metadata and URL changes but is occurrence- and provider-specific', () => {
  const id = '2004500909179';
  const sourceUrl = `https://eventbrite.com/e/renamed-tickets-${id}/?utm_source=refresh`;
  assert.equal(isInAggregatedEventListings({ sourceUrl }), false);
  assert.equal(
    isInAggregatedEventListings({
      sourceUrl: 'https://eventbrite.com/new-url-format',
      sourceIdentity: { provider: 'eventbrite', id },
      calendarId: 'manual-uid-override',
    }),
    false
  );
  assert.equal(isInAggregatedEventListings({ sourceUrl: `https://meetup.com/group/events/${id}` }), true);
  assert.equal(
    isInAggregatedEventListings({ sourceUrl: 'https://eventbrite.com/e/other-tickets-2004500909180' }),
    true
  );
  assert.equal(
    isInAggregatedEventListings({ sourceUrl: 'https://example.com/manual-event', calendarId: 'manual' }),
    true
  );
  assert.equal(isInAggregatedEventListings(meetup('2026-12-16')), true);
});

test('explicit IDs survive file/date/title/URL changes and distinguish ambiguous listings', () => {
  const event = { ...events[0], calendarId: 'unchanged-record-identity' };
  assert.equal(
    getEventCalendarUid(event),
    getEventCalendarUid({ ...event, start: '2027-01-01', sourceUrl: 'https://example.com/new', slug: 'renamed' })
  );
  assert.notEqual(
    getEventCalendarUid({ sourceUrl: event.sourceUrl, calendarId: 'first' }),
    getEventCalendarUid({ sourceUrl: event.sourceUrl, calendarId: 'second' })
  );
});

test('every existing record keeps an independent UID; new ambiguous records fail the regression', () => {
  const uids = events.map((data, index) => eventUid({ id: paths[index].replace(/\.json$/, ''), data }));
  assert.equal(new Set(uids).size, events.length);
  assert.ok(uids.every((uid) => Buffer.byteLength(`UID:${uid}`) <= 75));
});

test('unrecognized source requires explicit immutable identity instead of mutable dates', () => {
  assert.throws(() => getEventCalendarUid({ sourceUrl: 'https://example.com/' }), /calendarId/);
});

test('the event collection schema preserves manual calendar IDs for unknown providers', () => {
  const sample = {
    ...meetup('2026-11-18'),
    sourceUrl: 'https://example.org/manual-event',
    calendarId: 'local-demo-17',
  };
  const data = eventSchema.parse(sample);
  assert.equal(data.calendarId, sample.calendarId);
  assert.equal(getEventCalendarUid(data), getEventCalendarUid(sample));
  assert.equal(eventSchema.safeParse({ ...sample, calendarId: '' }).success, false);
});
