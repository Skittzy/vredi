const http = require('node:http');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = [
  ...(config.watchFolders || []),
  path.resolve(__dirname, '..', 'shared'),
];
const previous = config.server.enhanceMiddleware;

// Development only: reuse the approved Expo tunnel for the phone's API calls.
// Only the pipeline routes are forwarded, always to the local backend.
config.server.enhanceMiddleware = (metro, server) => {
  const next = previous ? previous(metro, server) : metro;
  let active = 0;
  let recent = [];
  return (req, res, done) => {
    const route = req.url?.split('?')[0];
    let upstreamPath = {
      '/vredi-api/scan': '/api/scan',
      '/vredi-api/answer': '/api/answer',
      '/vredi-api/answer/photo': '/api/answer/photo',
      '/vredi-api/health': '/api/health',
    }[route];
    if (!upstreamPath && route?.startsWith('/vredi-api/debug/traces/')) {
      upstreamPath = route.replace('/vredi-api/', '/api/');
    }
    if (!upstreamPath) return next(req, res, done);
    const fail = (status, message) => {
      if (res.destroyed || res.headersSent) return;
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'pipeline_unavailable', message }));
    };
    const isPipelineRequest = route === '/vredi-api/scan'
      || route === '/vredi-api/answer'
      || route === '/vredi-api/answer/photo';
    if (req.method !== (isPipelineRequest ? 'POST' : 'GET')) return fail(405, 'Method not allowed');
    recent = recent.filter(time => Date.now() - time < 300_000);
    if (isPipelineRequest && (active >= 2 || recent.length >= 30)) {
      return fail(429, 'Премногу барања. Почекај малку и пробај повторно.');
    }
    const hasPhoto = route === '/vredi-api/scan' || route === '/vredi-api/answer/photo';
    const maxBytes = hasPhoto ? 10.5 * 1024 * 1024 : 64 * 1024;
    if (Number(req.headers['content-length']) > maxBytes) return fail(413, 'Барањето е преголемо.');
    if (isPipelineRequest) { active += 1; recent.push(Date.now()); }
    let released = false;
    const release = () => { if (!released && isPipelineRequest) active -= 1; released = true; };
    const upstream = http.request({
      hostname: '127.0.0.1',
      port: Number(process.env.VREDI_API_PORT || 8000),
      path: upstreamPath,
      method: req.method,
      headers: {
        'Content-Type': req.headers['content-type'] || 'application/octet-stream',
        ...(req.headers['x-vredi-debug'] ? { 'X-Vredi-Debug': req.headers['x-vredi-debug'] } : {}),
        ...(req.headers['x-vredi-trace-id'] ? { 'X-Vredi-Trace-Id': req.headers['x-vredi-trace-id'] } : {}),
      },
    }, response => {
      res.writeHead(response.statusCode || 502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.pipe(res);
      response.on('end', release);
      response.on('error', () => { release(); res.destroy(); });
    });
    upstream.setTimeout(185_000, () => upstream.destroy(new Error('Pipeline timeout')));
    upstream.on('error', () => { release(); fail(502, 'Нема врска со анализата. Пробај повторно.'); });
    req.on('aborted', () => { release(); upstream.destroy(); });
    res.on('close', () => { release(); upstream.destroy(); });
    let bytes = 0;
    req.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > maxBytes) { fail(413, 'Барањето е преголемо.'); upstream.destroy(); }
    });
    req.pipe(upstream);
  };
};

module.exports = config;
