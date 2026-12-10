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
