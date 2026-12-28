const axios = require('axios');

/**
 * Initialize the BugSense AI SDK for automatic Express error capture
 * and uncaught process exception reporting.
 *
 * @param {object} config
 * @param {string} config.apiUrl - Base URL of the BugSense AI backend (e.g. http://localhost:5000)
 * @param {string} config.projectApiKey - Project-specific API key from BugSense AI
 */
const initBugSense = ({ apiUrl, projectApiKey } = {}) => {
  if (!apiUrl) {
    throw new Error('[BugSense SDK] apiUrl is required');
  }
  if (!projectApiKey) {
    throw new Error('[BugSense SDK] projectApiKey is required');
  }

  const baseUrl = String(apiUrl).replace(/\/+$/, '');
  const ingestEndpoint = `${baseUrl}/api/sdk/ingest`;

  const sendReport = async ({ rawError, route, method }) => {
    try {
      await axios.post(
        ingestEndpoint,
        {
          projectApiKey,
          rawError,
          route,
          method,
        },
        {
          timeout: 30000,
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );
    } catch (reportErr) {
      console.error('[BugSense SDK] Failed to ingest error:', reportErr.message);
    }
  };

  /**
   * Express error-handling middleware that forwards captured exceptions
   * to BugSense AI and passes control to the next error handler.
   */
  const errorHandler = (err, req, res, next) => {
    const rawError = err?.stack || err?.message || String(err);

    sendReport({
      rawError,
      route: req?.originalUrl || req?.url || '/',
      method: req?.method || 'UNKNOWN',
    });

    next(err);
  };

  // Capture unhandled synchronous/async crashes at the Node.js process level
  process.on('uncaughtException', async (err) => {
    console.error('[BugSense SDK] Uncaught exception detected:', err);

    await sendReport({
      rawError: err?.stack || err?.message || String(err),
      route: 'process:uncaughtException',
      method: 'PROCESS',
    });

    process.exit(1);
  });

  return {
    errorHandler,
    captureException: sendReport,
  };
};

module.exports = { initBugSense };
