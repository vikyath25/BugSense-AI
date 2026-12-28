const express = require('express');
const { initBugSense } = require('../sdk/bugsense-sdk');

const app = express();
const PORT = process.env.PORT || 4000;

// Initialize BugSense AI SDK (replace placeholder with your project's apiKey from the UI)
const bugSense = initBugSense({
  apiUrl: process.env.BUGSENSE_API_URL || 'http://localhost:5000',
  projectApiKey:
    process.env.BUGSENSE_PROJECT_API_KEY || 'bs_your_project_api_key_here',
});

app.use(express.json());

app.get('/', (req, res) => {
  res.send(`
    <h2>BugSense AI Demo Target App</h2>
    <p>Trigger an intentional error to test automatic SDK ingestion:</p>
    <ul>
      <li><a href="/api/checkout">GET /api/checkout</a> (TypeError)</li>
      <li><a href="/api/auth-check">GET /api/auth-check</a> (ReferenceError)</li>
    </ul>
  `);
});

// Intentional Buggy Route 1: TypeError: Cannot read properties of undefined (reading 'price')
app.get('/api/checkout', (req, res) => {
  const cartItem = undefined;
  const total = cartItem.price;
  res.json({ total });
});

// Intentional Buggy Route 2: ReferenceError: jwtSecretKey is not defined
app.get('/api/auth-check', (req, res) => {
  // eslint-disable-next-line no-undef
  const configured = Boolean(jwtSecretKey);
  res.json({ configured });
});

// Register BugSense SDK error handler after all application routes
app.use(bugSense.errorHandler);

// Final Express error response after BugSense captures the error
app.use((err, req, res, next) => {
  res.status(500).json({
    success: false,
    error: err.message || 'Internal Server Error',
    capturedBy: 'BugSense AI SDK',
  });
});

app.listen(PORT, () => {
  console.log(`[Demo Target App] Running on http://localhost:${PORT}`);
});
