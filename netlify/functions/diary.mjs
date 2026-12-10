import { createHash, randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import baths from '../../data/baths.json' with { type: 'json' };

const bathIds = new Set(baths.map(bath => bath.id));
const sessionSeconds = 30 * 24 * 60 * 60;
const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' });
const codePattern = /^[A-F0-9]{32}$/;
const tokenPattern = /^[a-f0-9]{64}$/;

export const config = {
    rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 90 }
};

function digest(purpose, value) {
    return createHash('sha256').update(purpose).update('\0').update(value).digest('hex');
}

function storeName(deploy) {
    if (deploy?.context === 'production' && deploy.published === true) return 'diary-production';
    if (deploy?.context === 'dev') return 'diary-local';
    if (!deploy?.id) throw new Error('Missing deploy context');
    // Build previews and unpublished manual deploys never open the production store.
    const preview = deploy.context === 'deploy-preview' && /^\d+$/.test(process.env.REVIEW_ID || '')
        ? 'pr-' + process.env.REVIEW_ID : deploy.id;
    return 'diary-preview-' + digest('deploy', preview).slice(0, 24);
}

function json(data, status = 200, cookie) {
    const headers = {
        'Cache-Control': 'private, no-store',
        'Netlify-CDN-Cache-Control': 'no-store',
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff'
    };
    if (cookie) headers['Set-Cookie'] = cookie;
    return new Response(JSON.stringify(data), { status, headers });
}

function fail(error, status) {
    return json({ error }, status);
}

function sessionCookie(name, token, age, secure) {
    return name + '=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age + (secure ? '; Secure' : '');
}

async function startSession(store, account, cookieName, secure) {
    const token = randomBytes(32).toString('hex');
    await store.setJSON('sessions/' + digest('session', token), {
        account, expires: Date.now() + sessionSeconds * 1000
    });
    return sessionCookie(cookieName, token, sessionSeconds, secure);
}

// A single counter per IP also bounds registrations from a caller that continually signs out.
async function allowRegistration(store, ip) {
    const key = 'registration-limit/' + digest('registration', ip);
    const previous = await store.getWithMetadata(key, { type: 'json' });
    const windowStart = Math.floor(Date.now() / 3600000);
    const count = previous?.data.windowStart === windowStart ? previous.data.count : 0;
    if (count >= 8) return false;
    const condition = previous ? { onlyIfMatch: previous.etag } : { onlyIfNew: true };
    const result = await store.setJSON(key, { windowStart, count: count + 1 }, condition);
    return result.modified;
}

function validDate(value) {
    if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) ||
            value < '0001-01-01' || value > localDay.format(new Date())) return false;
    const parsed = new Date(value + 'T12:00:00Z');
    return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

async function handle(request, context) {
    const url = new URL(request.url);
    const local = context.deploy?.context === 'dev' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    const secure = !local || url.protocol === 'https:';
    const name = secure ? '__Host-furdonaplo' : 'furdonaplo-local';

    if (!['GET', 'POST'].includes(request.method)) return fail('Ez a művelet nem támogatott.', 405);
    let command;
    if (request.method === 'POST') {
        if (request.headers.get('origin') !== url.origin) return fail('A kérést az alkalmazás oldaláról indítsd.', 403);
        if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
            return fail('JSON formátumú kérés szükséges.', 415);
        }
        if (Number(request.headers.get('content-length')) > 2048) return fail('Túl hosszú kérés.', 413);
        const body = await request.text();
        if (body.length > 2048) return fail('Túl hosszú kérés.', 413);
        try { command = JSON.parse(body); } catch { return fail('Hibás kérés.', 400); }
        if (!command || typeof command.action !== 'string') return fail('Hiányzó művelet.', 400);
    }

    const store = getStore({ name: storeName(context.deploy), consistency: 'strong' });
    const raw = (request.headers.get('cookie') || '').split(';')
        .map(part => part.trim()).find(part => part.startsWith(name + '='))?.slice(name.length + 1);
    const key = raw && tokenPattern.test(raw) ? 'sessions/' + digest('session', raw) : null;
    const record = key ? await store.get(key, { type: 'json' }) : null;
    const account = record && record.expires > Date.now() ? record.account : null;
    if (record && !account) await store.delete(key);

    if (request.method === 'GET') {
        if (!account) return json({ signedIn: false, visits: [] });
        const prefix = 'visits/' + account + '/';
        const { blobs } = await store.list({ prefix });
        const visits = blobs.map(blob => {
            const [date, bathId] = blob.key.slice(prefix.length).split('/');
            return { bathId, date };
        }).sort((a, b) => b.date.localeCompare(a.date) || a.bathId.localeCompare(b.bathId));
        return json({ signedIn: true, visits });
    }

    if (command.action === 'logout') {
        if (key) await store.delete(key);
        return json({ signedIn: false }, 200, sessionCookie(name, '', 0, secure));
    }

    if (command.action === 'register') {
        if (account) return fail('Már be vagy jelentkezve.', 409);
        if (!await allowRegistration(store, context.ip || 'unavailable')) {
            return fail('Túl sok fióklétrehozási kérés. Próbáld újra később.', 429);
        }
        const secret = randomBytes(16).toString('hex').toUpperCase();
        const accountKey = digest('account', secret);
        const created = await store.set('accounts/' + accountKey, '1', { onlyIfNew: true });
        if (!created.modified) throw new Error('Account initialization failed');
        const cookie = await startSession(store, accountKey, name, secure);
        return json({ code: secret.match(/.{4}/g).join('-') }, 201, cookie);
    }

    if (command.action === 'login') {
        const code = typeof command.code === 'string' ? command.code.replace(/[\s-]/g, '').toUpperCase() : '';
        const accountKey = digest('account', code);
        if (!codePattern.test(code) || !await store.get('accounts/' + accountKey)) {
            return fail('A megadott belépőkód érvénytelen.', 401);
        }
        if (key) await store.delete(key);
        const cookie = await startSession(store, accountKey, name, secure);
        return json({ signedIn: true }, 200, cookie);
    }

    if (!account) return fail('A napló módosításához jelentkezz be.', 401);
    if (!['add', 'remove'].includes(command.action)) return fail('Ismeretlen művelet.', 400);
    if (!bathIds.has(command.bathId) || !validDate(command.date)) {
        return fail('Válassz ismert fürdőt és valós, legfeljebb mai dátumot.', 400);
    }
    const visitKey = 'visits/' + account + '/' + command.date + '/' + command.bathId;
    if (command.action === 'add') {
        await store.set(visitKey, '1', { onlyIfNew: true });
    } else {
        await store.delete(visitKey);
    }
    return json({ saved: true });
}

export default async function diary(request, context) {
    try {
        return await handle(request, context);
    } catch {
        // Account, date, session and recovery credentials must stay out of request logs.
        console.error('diary_request_failed', context.requestId || '');
        return fail('A napló jelenleg nem érhető el. Kérlek, próbáld újra.', 503);
    }
}
