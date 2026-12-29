const axios = require('axios');

const rawOllamaUrl = (process.env.OLLAMA_URL || 'http://localhost:11434').replace(/\/+$/, '');
const OLLAMA_ENDPOINT = rawOllamaUrl.endsWith('/api/generate')
  ? rawOllamaUrl
  : `${rawOllamaUrl}/api/generate`;
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2:latest';
const VALID_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];

/**
 * Build safe fallback triage metadata when Ollama is unavailable or returns invalid JSON.
 * @param {string} rawError
 */
const buildFallbackTriage = (rawError) => {
  const rawText = String(rawError || '');
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const errorLine =
    lines.find((line) => !line.startsWith('Endpoint:')) || lines[0];

  const title = errorLine
    ? errorLine.slice(0, 120)
    : 'Unhandled Runtime Error';

  const lower = rawText.toLowerCase();
  let severity = 'Medium';
  let possibleCause = 'Unexpected exception or invalid state encountered during execution.';
  let tags = ['runtime-error', 'auto-triaged'];

  if (/(minor|cosmetic|non-blocking|tooltip|notice|warning|optional|deprecated)/i.test(lower)) {
    severity = 'Low';
    possibleCause = 'Optional UI formatting or non-blocking configuration value was omitted.';
    tags = ['ui-formatting', 'low-impact'];
  } else if (/(critical|fatal|security|hmac|jwt|signingsecret|secret_key|payment|checkout|database|mongo)/i.test(lower)) {
    severity = 'Critical';
    possibleCause = 'Missing critical configuration, secret key, or failure in a core auth/payment/database path.';
    tags = ['critical-path', 'security-payment'];
  } else if (/(rangeerror|concurrency|lock conflict|timeout|econnrefused|enotfound|referenceerror|syntaxerror)/i.test(lower)) {
    severity = 'High';
    possibleCause = 'Unhandled runtime reference, parsing failure, or concurrency/connection fault.';
    tags = ['high-priority', 'runtime-exception'];
  }

  return {
    title,
    description: `Automated triage generated from stack trace analysis (${severity} severity).`,
    severity,
    possibleCause,
    debuggingSteps: [
      'Inspect the full stack trace and identify the failing module and line number.',
      'Check recent code or configuration changes near the affected execution path.',
      'Reproduce the issue locally with sample request/input payloads.',
    ],
    tags,
  };
};

/**
 * Extract and validate JSON fields from raw LLM output.
 * @param {string} rawResponse
 * @param {string} rawError
 */
const parseAndNormalizeTriage = (rawResponse, rawError) => {
  const fallback = buildFallbackTriage(rawError);

  if (!rawResponse || typeof rawResponse !== 'string') {
    return fallback;
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawResponse);
  } catch (err) {
    const jsonMatch = rawResponse.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        parsed = JSON.parse(jsonMatch[0]);
      } catch (innerErr) {
        return fallback;
      }
    } else {
      return fallback;
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return fallback;
  }

  const normalizedSeverity = VALID_SEVERITIES.find(
    (level) => level.toLowerCase() === String(parsed.severity || '').trim().toLowerCase()
  );

  const debuggingSteps = Array.isArray(parsed.debuggingSteps)
    ? parsed.debuggingSteps
        .map((step) => String(step).trim())
        .filter(Boolean)
        .slice(0, 4)
    : [];

  const tags = Array.isArray(parsed.tags)
    ? parsed.tags
        .map((tag) => String(tag).trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 4)
    : [];

  return {
    title:
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim().slice(0, 250)
        : fallback.title,
    description:
      typeof parsed.description === 'string' && parsed.description.trim()
        ? parsed.description.trim()
        : fallback.description,
    severity: normalizedSeverity || fallback.severity,
    possibleCause:
      typeof parsed.possibleCause === 'string' && parsed.possibleCause.trim()
        ? parsed.possibleCause.trim()
        : fallback.possibleCause,
    debuggingSteps: debuggingSteps.length > 0 ? debuggingSteps : fallback.debuggingSteps,
    tags: tags.length > 0 ? tags : fallback.tags,
  };
};

/**
 * Analyze a raw error string using a local Ollama LLM and return structured triage data.
 * @param {string} rawError
 * @returns {Promise<{
 *   title: string,
 *   description: string,
 *   severity: 'Low'|'Medium'|'High'|'Critical',
 *   possibleCause: string,
 *   debuggingSteps: string[],
 *   tags: string[]
 * }>}
 */
const ollamaTriage = async (rawError) => {
  const errorText = typeof rawError === 'string' ? rawError.trim() : String(rawError || '').trim();
  if (!errorText) {
    return buildFallbackTriage('');
  }

  const prompt = `You are a senior software reliability engineer triaging a production error.
Analyze the following raw error / stack trace and respond ONLY with a valid JSON object matching this exact schema:
{
  "title": "Concise, descriptive bug title (string)",
  "description": "Clear summary of what went wrong and its impact (string)",
  "severity": "Low | Medium | High | Critical",
  "possibleCause": "Likely root technical cause (string)",
  "debuggingSteps": ["3 to 4 short actionable debugging steps"],
  "tags": ["2 to 4 short lowercase technical tags"]
}

Constraints:
- "severity" MUST be strictly one of: "Low", "Medium", "High", "Critical".
- "debuggingSteps" MUST be an array of 3 to 4 short strings.
- "tags" MUST be an array of 2 to 4 technical strings.
- Output strictly valid JSON with no markdown or extra commentary.

Raw Error:
${errorText}`;

  try {
    const response = await axios.post(
      OLLAMA_ENDPOINT,
      {
        model: OLLAMA_MODEL,
        prompt,
        format: 'json',
        stream: false,
        keep_alive: '30m',
        options: {
          temperature: 0.2,
          num_predict: 260,
        },
      },
      {
        timeout: 25000,
        headers: {
          'Content-Type': 'application/json',
        },
      }
    );

    const modelOutput = response.data && response.data.response;
    return parseAndNormalizeTriage(modelOutput, errorText);
  } catch (error) {
    console.error('[Ollama Triage Error] Falling back to defaults:', error.message);
    return buildFallbackTriage(errorText);
  }
};

/**
 * Generate a QA verification checklist and pass/reopen decision for an issue in Testing.
 * If testOutput shows unresolved errors or Ollama recommends Reopen, solved=false is returned
 * so the bug is blocked from Resolved and routed back to a Developer.
 *
 * @param {object} issue
 * @param {string} [testOutput]
 */
const ollamaVerifyIssue = async (issue, testOutput = '') => {
  const normalizedOutput = typeof testOutput === 'string' ? testOutput.trim() : '';
  const failurePattern = /(error|exception|typeerror|referenceerror|syntaxerror|failed|fail|crash|timeout|undefined|cannot read|is not defined|500)/i;
  const hasExplicitFailure = normalizedOutput.length > 0 && failurePattern.test(normalizedOutput);

  const fallback = hasExplicitFailure
    ? {
        solved: false,
        summary: `Verification failed: observed unresolved error output for "${issue.title || 'issue'}". Returning to Developer.`,
        testCases: [
          'Fix the failing exception reported in the test output.',
          'Add regression test coverage before re-submitting to Testing.',
        ],
        recommendedAction: 'Reopen',
      }
    : {
        solved: true,
        summary: `Verify fix for "${issue.title || 'issue'}" by reproducing the failing input and confirming clean execution.`,
        testCases: [
          'Re-run the failing request/script with the original input payload and verify no exception is thrown.',
          'Test boundary/null/undefined inputs around the modified code path.',
          'Confirm logs and downstream side effects complete cleanly.',
        ],
        recommendedAction: 'Resolve',
      };

  const prompt = `You are a strict QA engineer verifying a bug fix in the Testing phase.
Given this bug report and optional observed test output, respond ONLY with a valid JSON object:
{
  "solved": true,
  "summary": "1-sentence QA verification summary",
  "testCases": ["2 to 3 concrete verification steps"],
  "recommendedAction": "Resolve | Reopen"
}

Rules:
- If Observed Test Output is provided and contains any error, exception, failure, or non-passing behavior, you MUST set "solved": false and "recommendedAction": "Reopen".
- If Observed Test Output shows a clean/passing result (or no failing output is reported and the fix checks out), set "solved": true and "recommendedAction": "Resolve".

Bug Title: ${issue.title || ''}
Description: ${issue.description || ''}
Possible Cause: ${issue.possibleCause || ''}
Original Raw Error: ${String(issue.rawError || '').slice(0, 500)}
Observed Test Output: ${normalizedOutput || 'None provided (verify against checklist)'}`;

  try {
    const response = await axios.post(
      OLLAMA_ENDPOINT,
      {
        model: OLLAMA_MODEL,
        prompt,
        format: 'json',
        stream: false,
        keep_alive: '30m',
        options: {
          temperature: 0.2,
          num_predict: 220,
        },
      },
      {
        timeout: 25000,
        headers: { 'Content-Type': 'application/json' },
      }
    );

    const rawOut = response.data && response.data.response;
    const parsed = typeof rawOut === 'string' ? JSON.parse(rawOut) : null;
    if (!parsed || typeof parsed !== 'object') {
      return fallback;
    }

    const testCases = Array.isArray(parsed.testCases)
      ? parsed.testCases.map((t) => String(t).trim()).filter(Boolean).slice(0, 4)
      : [];

    const aiSaysReopen =
      hasExplicitFailure ||
      parsed.solved === false ||
      String(parsed.recommendedAction || '').toLowerCase() === 'reopen';

    return {
      solved: !aiSaysReopen,
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : fallback.summary,
      testCases: testCases.length > 0 ? testCases : fallback.testCases,
      recommendedAction: aiSaysReopen ? 'Reopen' : 'Resolve',
    };
  } catch (error) {
    console.error('[Ollama QA Verify Error] Falling back to defaults:', error.message);
    return fallback;
  }
};

ollamaTriage.ollamaTriage = ollamaTriage;
ollamaTriage.ollamaVerifyIssue = ollamaVerifyIssue;
module.exports = ollamaTriage;
