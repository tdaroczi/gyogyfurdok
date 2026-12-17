import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const load = name => readFile(new URL('../' + name, import.meta.url), 'utf8');
const script = await load('js/bath-info.js');
const info = runInNewContext(script + '\nbathInfo;', { Intl, URL, Date });
const today = new Date().toISOString().slice(0, 10);

test('An expired tariff or a failed check cannot be presented as current', () => {
    const field = { value: 'Felnőtt 3 000 Ft', status: 'verified', verifiedAt: today };
    assert.ok(info.current(field));
    assert.ok(!info.current({ ...field, status: 'unavailable' }));
    assert.ok(!info.current({ ...field, validThrough: '2000-12-01' }));
    assert.ok(!info.current({ ...field, verifiedAt: '2000-12-01' }));
});

test('Single, failed and stale review samples have no sortable guest rating', () => {
    const feedback = { status: 'verified', checkedAt: today, ratedCount: 3, averageOutOf5: 4.5 };
    assert.equal(info.reviewScore({ feedback }), 4.5);
    for (const delta of [{status: 'limited_sample'}, {status: 'check_failed'}, {checkedAt: '2000-12-01'}]) {
        assert.equal(info.reviewScore({ feedback: { ...feedback, ...delta } }), null);
    }
});

test('Every catalogue entry has one profile, two operation checks and one review check', async () => {
    const data = async file => JSON.parse(await load('data/' + file + '.json'));
    const baths = await data('baths');
    const ids = baths.map(row => row.id).sort();
    assert.equal(new Set(ids).size, ids.length);
    const [operations, reviews, profiles] = await Promise.all(['operations', 'reviews', 'profiles'].map(data));
    for (const rows of [operations.records, reviews.baths, profiles.records]) {
        assert.deepEqual(Object.keys(rows).sort(), ids);
    }
    const statuses = ['verified', 'changed', 'uncertain', 'unavailable', 'missing_source'];
    for (const id of ids) {
        for (const field of Object.values(operations.records[id])) assert.ok(statuses.includes(field.status), id);
        assert.ok(profiles.records[id].summary?.trim(), id);
        assert.ok(reviews.baths[id].checkedAt, id);
    }
});

test('Ünnepi adat a meghirdetett napokon érvényes, sikertelen ellenőrzéskor a rendes ár nem lép a helyére', () => {
    const base = { value: 'Rendes nyitvatartás', status: 'verified', verifiedAt: today };
    const holiday = { value: 'Ünnepi nyitvatartás', validFrom: '2026-12-18', validThrough: '2027-01-06', status: 'verified', verifiedAt: today };
    const bath = { operations: { hours: { ...base, periods: [holiday] } } };
    const active = day => info.operation(bath, 'hours', day);
    assert.equal(active('2026-12-17').value, base.value);
    assert.equal(active('2026-12-18'), holiday);
    assert.equal(active('2027-01-06'), holiday);
    assert.equal(active('2027-01-07').value, base.value);
    assert.equal(info.current(holiday, '2026-12-17'), false);
    holiday.status = 'unavailable';
    assert.equal(info.current(active('2026-12-25'), '2026-12-25'), false);
});

test('Az igazolt időszaki felnőtt napijegy saját ársablonnal rendezhető', () => {
    const period = { validFrom: today, value: 'Felnőtt jegy 8 000 Ft.', amountHuf: 8000,
        dayTicketTemplate: 'Felnőtt jegy {ár} Ft.', status: 'verified', verifiedAt: today };
    const bath = { operations: { price: { periods: [period] } } };
    assert.equal(info.dayTicketPrice(bath), 8000);
    period.value = 'Diákjegy 8 000 Ft.';
    assert.equal(info.dayTicketPrice(bath), null);
});
