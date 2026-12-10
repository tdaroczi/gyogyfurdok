import { BlobsServer } from '@netlify/blobs/server';
import { setEnvironmentContext } from '@netlify/blobs';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import diary from '../netlify/functions/diary.mjs';

export async function startBlobs(directory) {
    const token = randomBytes(32).toString('hex');
    const storage = new BlobsServer({ directory, token, logger() {} });
    const { address } = await storage.start();
    setEnvironmentContext({ edgeURL: address, uncachedEdgeURL: address, siteID: 'local-diary', token });
    return storage;
}

// Browser QA runs the production handler against the official, isolated file-backed Blobs service.
async function startLocal() {
    const directory = process.env.DIARY_TEST_DIR || await mkdtemp(join(tmpdir(), 'gyogyfurdok-naplo-'));
    const storage = await startBlobs(directory);
    const root = new URL('../', import.meta.url);
    const types = { js: 'text/javascript', css: 'text/css', html: 'text/html', json: 'application/json', jpg: 'image/jpeg' };
    const server = createServer(async (req, res) => {
        try {
            const origin = 'http://127.0.0.1:' + server.address().port;
            const url = new URL(req.url, origin);
            if (url.pathname === '/.netlify/functions/diary') {
                const data = [];
                for await (const chunk of req) data.push(chunk);
                const request = new Request(url, { method: req.method, headers: req.headers,
                    body: req.method === 'POST' ? Buffer.concat(data) : undefined });
                const result = await diary(request, { deploy: { context: 'dev' }, ip: 'loopback' });
                res.writeHead(result.status, Object.fromEntries(result.headers));
                res.end(await result.text());
                return;
            }
            const asset = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
            if (asset !== 'index.html' && !/^assets\/[a-z0-9-]+\.jpg$/.test(asset) && !/^(?:css|js|data)\/[\w.-]+\.(?:css|js|json)$/.test(asset)) {
                res.writeHead(404).end();
                return;
            }
            const file = await readFile(new URL(asset, root));
            res.writeHead(200, { 'Content-Type': types[asset.split('.').at(-1)] });
            res.end(file);
        } catch { res.writeHead(404).end(); }
    });
    server.listen(Number(process.env.PORT || 8083), '127.0.0.1', () => {
        console.log('Helyi fürdőnapló: http://127.0.0.1:' + server.address().port + '/');
    });
    const stop = async () => { server.closeAllConnections(); server.close(); await storage.stop(); };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fileURLToPath(pathToFileURL(process.argv[1]))) {
    await startLocal();
}
