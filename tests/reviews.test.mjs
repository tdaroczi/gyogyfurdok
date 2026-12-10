import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../scripts/check-reviews.mjs';

const bath = { id: 'szechenyi-gyogyfurdo', name: 'Széchenyi Gyógyfürdő', lat: 47.5184, lon: 19.0825 };
const date = '2026-12-10';
const review = (kid, rating, extra = {}) => ({ kid, signature: kid, payload: {
    sub: 'geo:47.5184,19.0825?q=Sz%C3%A9chenyi%20Thermal%20Bath', iat: 1700000000, rating, ...extra
} });

test('Name and proximity must match; imported records must be personally relicensed', () => {
    const result = summarize(bath, [review('A', 100),
        review('B', 100, { sub: 'geo:47.5184,19.0825?q=Kávézó' }),
        review('C', 0, { sub: 'geo:47.1184,19.0825?q=Széchenyi Thermal Bath' }),
        review('D', 25, { metadata: { license: 'CC-BY-NC-4.0' } }),
        review('E', 25, { metadata: { original_url: 'https://example.test/review' } }),
        review('F', 75, { metadata: { client_id: 'https://mangrove.reviews/import', original_url: 'https://example.test/review2', is_personal_experience: true } })
    ], date);
    assert.equal(result.sampleCount, 2);
    assert.equal(result.status, 'limited_sample');
    assert.equal(result.summary, null);
});

test('A single author is counted once; signed edits and score zero are supported', () => {
    const edit = review('A', 0, { sub: 'urn:maresi:test', action: 'edit', iat: 1700000050 });
    edit.original_sub = review('A', 100).payload.sub;
    const result = summarize(bath, [review('A', 100), edit, review('B', 100), review('C', 80)], date);
    assert.equal(result.status, 'verified');
    assert.equal(result.averageOutOf5, 3);
    assert.equal(result.ratedCount, 3);
    assert.match(result.summary, /3 pontozó közül 2/);
    assert.equal(result.credits.length, 3);
});

test('An empty provider response is not a zero-star rating', () => {
    const empty = summarize(bath, [], date);
    assert.equal(empty.status, 'no_match');
    assert.equal(empty.sampleCount, 0);
    assert.equal(empty.averageOutOf5, null);
});
