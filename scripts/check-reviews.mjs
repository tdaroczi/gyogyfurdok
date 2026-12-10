import { readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dataFile = name => fileURLToPath(new URL('../data/' + name, import.meta.url));
const licenseUrl = 'https://creativecommons.org/licenses/by/4.0/';
const namesByBath = {
    'szechenyi-gyogyfurdo': ['Széchenyi Thermal Bath'],
    'gellert-gyogyfurdo': ['Gellért Thermal Bath'],
    'barlang-es-gyogyfurdo-ellipsum': ['Miskolctapolca Cave Bath and Aquatherapy']
};

function nameKey(name) {
    return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function geoSubject(bath) {
    return `geo:${bath.lat},${bath.lon}?${new URLSearchParams({ q: bath.name, u: '500' })}`;
}

function sourcePage(subject) {
    return 'https://mangrove.reviews/search?' + new URLSearchParams({ sub: subject });
}

function geoBounds(bath) {
    const dLat = 0.5 / 110.6;
    const dLon = 0.5 / (111.32 * Math.cos(bath.lat * Math.PI / 180));
    return [bath.lon - dLon, bath.lat - dLat, bath.lon + dLon, bath.lat + dLat]
        .map(n => n.toFixed(6)).join(',');
}

function readSubject(record) {
    const subject = record.original_sub || record.payload.sub;
    if (!subject?.startsWith('geo:')) return null;
    const url = new URL(subject);
    const [lat, lon] = url.pathname.split(';')[0].split(',').map(Number);
    const name = url.searchParams.get('q');
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { subject, lat, lon, name };
}

function matchesBath(bath, subject) {
    const metres = Math.hypot((bath.lat - subject.lat) * 110600,
        (bath.lon - subject.lon) * 111320 * Math.cos(bath.lat * Math.PI / 180));
    const names = [bath.name, ...(namesByBath[bath.id] || [])];
    return metres <= 500 && names.some(name => nameKey(name) === nameKey(subject.name));
}

function allowedReview(payload) {
    const meta = payload.metadata || {};
    const license = meta.license || payload.license;
    // Mangrove's terms default to CC BY 4.0. Include personal imports made by
    // the reviewer in Mangrove's own importer. Third-party feeds may differ.
    const imported = meta.original_url || meta.source || payload.original_url;
    const personalImport = meta.client_id === 'https://mangrove.reviews/import' && meta.is_personal_experience === true;
    return (!imported || personalImport) && (!license || ['CC-BY-4.0', 'CC BY 4.0', licenseUrl].includes(license));
}

export function summarize(bath, reviews, date) {
    const entries = new Map();
    for (const record of reviews) {
        const p = record.payload;
        if (!p || (p.action && p.action !== 'edit') || !record.kid || !record.signature) continue;
        const subject = readSubject(record);
        if (!subject || !matchesBath(bath, subject) || !allowedReview(p)) continue;
        const rating = Number.isInteger(p.rating) && p.rating >= 0 && p.rating <= 100 ? p.rating : null;
        if (rating === null && !p.opinion?.trim()) continue;
        if (!Number.isSafeInteger(p.iat) || p.iat <= 0 || p.iat * 1000 > Date.parse(date + 'T23:59:59Z')) continue;
        const authorId = record.did || record.kid;
        const current = entries.get(authorId);
        if (!current || p.iat > current.p.iat) entries.set(authorId, { p, rating, signature: record.signature, subject: subject.subject });
    }
    const matched = [...entries.values()].sort((a, b) => b.p.iat - a.p.iat);
    const rated = matched.filter(row => row.rating !== null);
    const average = rated.length ? Math.round(rated.reduce((sum, row) => sum + row.rating, 0) / rated.length / 2) / 10 : null;
    let summary = null;
    if (rated.length >= 3) {
        const high = rated.filter(row => row.rating >= 80).length;
        summary = `${rated.length} pontozó közül ${high} adott legalább 4 pontot az ötfokú skálára átszámítva.`;
    }
    return {
        status: matched.length === 0 ? 'no_match' : rated.length < 3 ? 'limited_sample' : 'verified',
        checkedAt: date, sourceUrl: sourcePage(matched[0]?.subject || geoSubject(bath)),
        sampleCount: matched.length, ratedCount: rated.length, averageOutOf5: average,
        latestReviewAt: matched.length ? new Date(matched[0].p.iat * 1000).toISOString().slice(0, 10) : null,
        summary,
        credits: matched.map(({ p, signature }) => ({
            author: p.metadata?.nickname || 'Mangrove-közreműködő',
            url: 'https://api.mangrove.reviews/review/' + encodeURIComponent(signature)
        }))
    };
}

async function getNearby(bath) {
    const all = [];
    for (let offset = 0; ; offset += 100) {
        const url = new URL('https://api.mangrove.reviews/reviews');
        url.search = new URLSearchParams({ bbox: geoBounds(bath), limit: '100', offset: String(offset), latest_edits_only: 'true' });
        let response = await fetch(url, { signal: AbortSignal.timeout(20000) });
        if (response.status === 429 || response.status >= 500) {
            await pause(1500);
            response = await fetch(url, { signal: AbortSignal.timeout(20000) });
        }
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const data = await response.json();
        if (!Array.isArray(data.reviews)) throw new Error('Hiányzó értékelési lista');
        if (offset > 0 && data.reviews.length && all.some(row => row.signature === data.reviews[0].signature)) {
            throw new Error('Az API megismételte az előző oldalt');
        }
        all.push(...data.reviews);
        if (data.reviews.length < 100) return all;
    }
}

async function run() {
    const baths = JSON.parse(await readFile(dataFile('baths.json'), 'utf8'));
    const out = dataFile('reviews.json');
    let previous = {};
    try { previous = JSON.parse(await readFile(out, 'utf8')).baths; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const date = new Date().toISOString().slice(0, 10);
    const report = { checkedAt: date, provider: 'Mangrove', licenseUrl, baths: {} };
    let failed = 0;
    for (const bath of baths) {
        try {
            report.baths[bath.id] = summarize(bath, await getNearby(bath), date);
        } catch (error) {
            const old = previous[bath.id];
            const lastSuccess = old?.status === 'check_failed' ? old.lastSuccess : old;
            report.baths[bath.id] = { status: 'check_failed', checkedAt: date, sourceUrl: sourcePage(geoSubject(bath)),
                sampleCount: null, ratedCount: null, averageOutOf5: null, latestReviewAt: null, summary: null, credits: [],
                ...(lastSuccess && { lastSuccess }) };
            failed++;
            console.error(bath.id + ': ' + error.message);
        }
        await pause(200);
    }
    const temp = out + '.' + randomUUID() + '.tmp';
    await writeFile(temp, JSON.stringify(report, null, 2) + '\n');
    await rename(temp, out);
    console.log(Object.entries(report.baths).reduce((counts, [, entry]) => {
        counts[entry.status] = (counts[entry.status] || 0) + 1;
        return counts;
    }, {}));
    if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();
