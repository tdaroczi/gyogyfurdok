import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getStore } from '@netlify/blobs';
import diary from '../netlify/functions/diary.mjs';
import { startBlobs } from './naplo-local.mjs';

const origin = 'https://pelda.netlify.app';
const endpoint = origin + '/.netlify/functions/diary';
const context = { deploy: { context: 'deploy-preview', id: 'preview-1', published: false }, ip: 'test-browser' };
const bathId = 'kecskemeti-furdo';
let directory, blobs;

before(async () => {
    directory = await mkdtemp(join(tmpdir(), 'naplo-teszt-'));
    blobs = await startBlobs(directory);
});
after(async () => {
    await blobs?.stop();
    if (directory) await rm(directory, { recursive: true, force: true });
});

async function request(command, cookie, options = {}) {
    const headers = { origin, 'content-type': 'application/json', ...options.headers };
    if (cookie) headers.cookie = cookie;
    const input = new Request(endpoint, { method: command ? 'POST' : 'GET', headers,
        body: command ? JSON.stringify(command) : undefined });
    const response = await diary(input, options.context || context);
    assert.match(response.headers.get('cache-control'), /no-store/);
    const setCookie = response.headers.get('set-cookie');
    return { status: response.status, data: await response.json(), cookie: setCookie?.split(';')[0], setCookie };
}

test('külön fiókok, két eszköz, párhuzamos mentés, ismétlés és kijelentkezés', async () => {
    assert.deepEqual((await request()).data, { signedIn: false, visits: [] });
    const first = await request({ action: 'register' });
    assert.equal(first.status, 201);
    assert.match(first.data.code, /^(?:[A-F0-9]{4}-){7}[A-F0-9]{4}$/);
    assert.match(first.setCookie, /HttpOnly; SameSite=Strict; Max-Age=\d+; Secure/);
    const second = await request({ action: 'register' });
    assert.equal(second.status, 201);
    assert.notEqual(first.data.code, second.data.code);
    const laptop = await request({ action: 'login', code: first.data.code.toLowerCase().replaceAll('-', ' ') });
    assert.equal(laptop.status, 200);
    assert.notEqual(laptop.cookie, first.cookie);
    const visit = { bathId, date: '2025-03-15' };
    const laterVisit = { bathId, date: '2025-05-01' };
    const results = await Promise.all([
        request({ action: 'add', ...visit }, first.cookie),
        request({ action: 'add', ...laterVisit }, laptop.cookie)
    ]);
    assert.deepEqual(results.map(r => r.status), [200, 200]);
    assert.equal((await request({ action: 'add', ...visit }, first.cookie)).status, 200);
    assert.deepEqual((await request(null, laptop.cookie)).data, { signedIn: true, visits: [laterVisit, visit] });
    assert.deepEqual((await request(null, second.cookie)).data, { signedIn: true, visits: [] });
    assert.equal((await request({ action: 'remove', ...visit }, second.cookie)).status, 200);
    assert.deepEqual((await request(null, first.cookie)).data.visits, [laterVisit, visit]);
    assert.equal((await request({ action: 'remove', ...laterVisit }, laptop.cookie)).status, 200);
    assert.deepEqual((await request(null, first.cookie)).data.visits, [visit]);
    assert.equal((await request({ action: 'logout' }, first.cookie)).status, 200);
    assert.deepEqual((await request(null, first.cookie)).data, { signedIn: false, visits: [] });
    assert.deepEqual((await request(null, laptop.cookie)).data.visits, [visit]);
});

test('hibás kérés, jogosultság, dátum és előnézeti/éles elkülönítés', async () => {
    const account = await request({ action: 'register' });
    assert.equal(account.status, 201);
    assert.equal((await request({ action: 'login', code: 'nincs ilyen kód' })).status, 401);
    assert.equal((await request({ action: 'register' }, account.cookie)).status, 409);
    assert.equal((await request({ action: 'add', bathId, date: '2025-01-01' })).status, 401);
    for (const date of ['2025-02-29', '2025-04-31', '2999-02-01', 'ma']) {
        assert.equal((await request({ action: 'add', bathId, date }, account.cookie)).status, 400);
    }
    assert.equal((await request({ action: 'add', bathId: 'nincs-ilyen', date: '2024-02-29' }, account.cookie)).status, 400);
    assert.equal((await request({ action: 'add', bathId, date: '2024-02-29' }, account.cookie)).status, 200);
    assert.equal((await request({ action: 'remove', bathId, date: '2024-02-29' }, account.cookie,
        { headers: { origin: 'https://masik.example' } })).status, 403);
    const production = { ...context, deploy: { context: 'production', published: true, id: 'published' } };
    assert.deepEqual((await request(null, account.cookie, { context: production })).data, { signedIn: false, visits: [] });
    assert.equal((await request({ action: 'login', code: account.data.code }, null, { context: production })).status, 401);

    const prod = await request({ action: 'register' }, null, { context: production });
    const draft = { ...context, deploy: { context: 'production', published: false, id: 'draft' } };
    assert.equal((await request({ action: 'login', code: prod.data.code }, null, { context: draft })).status, 401);
    // Expiration is enforced independently of whether a client retains its old cookie.
    const token = prod.cookie.split('=')[1];
    const sessionKey = 'sessions/' + createHash('sha256').update('session\0' + token).digest('hex');
    const store = getStore({ name: 'diary-production', consistency: 'strong' });
    const session = await store.get(sessionKey, { type: 'json' });
    await store.setJSON(sessionKey, { ...session, expires: Date.now() - 1 });
    assert.equal((await request(null, prod.cookie, { context: production })).data.signedIn, false);
});

test('új fiókok óránként korlátozva vannak', async () => {
    const options = { context: { ...context, ip: 'separate-registration-test' } };
    for (let i = 0; i < 8; i++) assert.equal((await request({ action: 'register' }, null, options)).status, 201);
    assert.equal((await request({ action: 'register' }, null, options)).status, 429);
});
