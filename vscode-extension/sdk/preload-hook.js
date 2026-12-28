const path = require('path');
const { initBugSense } = require('./bugsense-sdk');

const apiUrl = process.env.BUGSENSE_API_URL || 'http://localhost:5000';
const projectApiKey = process.env.BUGSENSE_PROJECT_API_KEY;
const sourceFile = process.env.BUGSENSE_SOURCE_FILE || process.argv[1] || 'script.js';
const fileLabel = path.basename(sourceFile);

if (projectApiKey) {
  const bugSense = initBugSense({ apiUrl, projectApiKey });
  let reporting = false;

  const reportAndExit = async (err, origin) => {
    if (reporting) return;
    reporting = true;

    const rawError = err && err.stack ? err.stack : String(err);
    console.error(`\n[BugSense AI] Intercepted ${origin} in ${fileLabel}:`);
    console.error(rawError);

    try {
      const result = await bugSense.captureException({
        rawError,
        route: fileLabel,
        method: origin === 'unhandledRejection' ? 'PROMISE' : 'RUNTIME',
      });
      console.log(`__BUGSENSE_RESULT__:${JSON.stringify(result)}`);
    } catch (reportErr) {
      console.error(`[BugSense AI] Ingestion failed: ${reportErr.message}`);
      console.log(`__BUGSENSE_RESULT__:${JSON.stringify({ status: 'error', message: reportErr.message })}`);
    }

    process.exit(1);
  };

  process.on('uncaughtException', (err) => {
    reportAndExit(err, 'uncaughtException');
  });

  process.on('unhandledRejection', (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    reportAndExit(err, 'unhandledRejection');
  });
}
