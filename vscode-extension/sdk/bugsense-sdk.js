const http = require('http');
const https = require('https');
const { URL } = require('url');

/**
 * Embedded zero-dependency BugSense AI SDK used inside the VS Code extension
 * and compatible with both standalone Node.js scripts and Express apps.
 *
 * @param {object} config
 * @param {string} config.apiUrl - BugSense backend URL (e.g. http://localhost:5000)
 * @param {string} config.projectApiKey - Project SDK API key from Admin Profile Dashboard
 */
const initBugSense = ({ apiUrl, projectApiKey } = {}) => {
  if (!apiUrl) {
    throw new Error('[BugSense SDK] apiUrl is required');
  }
  if (!projectApiKey) {
    throw new Error('[BugSense SDK] projectApiKey is required');
  }

  const baseUrl = String(apiUrl).replace(/\/+$/, '');
  const ingestUrl = new URL(`${baseUrl}/api/sdk/ingest`);

  const postJson = (payload, timeoutMs = 30000) =>
    new Promise((resolve, reject) => {
      const body = JSON.stringify(payload);
      const transport = ingestUrl.protocol === 'https:' ? https : http;

      const req = transport.request(
        {
          hostname: ingestUrl.hostname,
          port: ingestUrl.port || (ingestUrl.protocol === 'https:' ? 443 : 80),
          path: `${ingestUrl.pathname}${ingestUrl.search}`,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
          },
          timeout: timeoutMs,
        },
        (res) => {
          let raw = '';
          res.on('data', (chunk) => {
            raw += chunk;
          });
          res.on('end', () => {
            try {
              const parsed = raw ? JSON.parse(raw) : {};
              if (res.statusCode >= 200 && res.statusCode < 300) {
                resolve(parsed);
              } else {
                reject(new Error(parsed.message || `HTTP ${res.statusCode}`));
              }
            } catch (err) {
              reject(new Error(`Invalid JSON response (HTTP ${res.statusCode})`));
            }
          });
        }
      );

      req.on('timeout', () => {
        req.destroy(new Error(`timeout of ${timeoutMs}ms exceeded`));
      });
      req.on('error', reject);
      req.write(body);
      req.end();
    });

  const captureException = async ({ rawError, route = 'vscode:runtime', method = 'NODE' }) => {
    return postJson({
      projectApiKey,
      rawError,
      route,
      method,
    });
  };

  const errorHandler = (err, req, res, next) => {
    const rawError = err?.stack || err?.message || String(err);
    captureException({
      rawError,
      route: req?.originalUrl || req?.url || '/',
      method: req?.method || 'UNKNOWN',
    }).catch((e) => {
      console.error('[BugSense SDK] Failed to ingest error:', e.message);
    });
    next(err);
  };

  return {
    captureException,
    errorHandler,
  };
};

module.exports = { initBugSense };
