const express = require('express');
const Project = require('../models/Project');
const Issue = require('../models/Issue');
const { getEmbedding, findDuplicate } = require('../services/duplicateDetector');
const ollamaTriage = require('../services/ollamaTriage');
const { autoAssignByRole } = require('../services/autoAssigner');
const { emitIssueCreated } = require('../services/socketEmitter');

const router = express.Router();

const ACTIVE_DUPLICATE_STATUSES = ['Open', 'In Progress'];

/**
 * @route   POST /api/sdk/ingest
 * @desc    Ingest an automated runtime error from the BugSense SDK, deduplicate, triage, and emit live
 * @access  Public (authenticated via projectApiKey)
 */
router.post('/ingest', async (req, res, next) => {
  try {
    const { projectApiKey, rawError, route, method } = req.body;

    if (!projectApiKey || typeof projectApiKey !== 'string' || !projectApiKey.trim()) {
      return res.status(400).json({
        success: false,
        message: 'projectApiKey is required',
      });
    }

    if (!rawError || typeof rawError !== 'string' || !rawError.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Non-empty rawError is required',
      });
    }

    const project = await Project.findOne({ apiKey: projectApiKey.trim() }).select('_id name');
    if (!project) {
      return res.status(401).json({
        success: false,
        message: 'Invalid projectApiKey',
      });
    }

    const normalizedRawError = rawError.trim();
    const endpointHeader = [
      method ? String(method).toUpperCase().trim() : '',
      route ? String(route).trim() : '',
    ]
      .filter(Boolean)
      .join(' ');

    const triageInput = endpointHeader
      ? `Endpoint: ${endpointHeader}\n${normalizedRawError}`
      : normalizedRawError;

    // Strip framework boilerplate frames so distinct bugs in the same Express app are not conflated
    const appFrames = normalizedRawError
      .split(/\r?\n/)
      .filter((line) => !line.includes('node_modules') && !line.includes('node:internal'))
      .slice(0, 5)
      .join('\n')
      .trim();

    const embeddingText = [endpointHeader, appFrames || normalizedRawError]
      .filter(Boolean)
      .join('\n');

    // Generate 384-d semantic embedding and check for active duplicates
    const embedding = await getEmbedding(embeddingText);
    const duplicateCheck = await findDuplicate(project._id, embedding, Issue);

    if (
      duplicateCheck.isDuplicate &&
      duplicateCheck.matchedIssue &&
      ACTIVE_DUPLICATE_STATUSES.includes(duplicateCheck.matchedIssue.status)
    ) {
      return res.status(200).json({
        success: true,
        status: 'duplicate_skipped',
        matchedIssueId: duplicateCheck.matchedIssue._id,
        score: duplicateCheck.score,
      });
    }

    // Triage unseen or previously resolved error via local Ollama LLM
    const triage = await ollamaTriage(triageInput);

    // Auto-assign new Open bug to a real registered Developer
    const assignedDev = await autoAssignByRole({
      role: 'Developer',
      projectId: project._id,
      IssueModel: Issue,
    });

    const createdIssue = await Issue.create({
      projectId: project._id,
      title: triage.title,
      description: triage.description,
      rawError: triageInput,
      severity: triage.severity,
      status: 'Open',
      possibleCause: triage.possibleCause,
      debuggingSteps: triage.debuggingSteps,
      tags: triage.tags,
      embedding,
      source: 'SDK-Auto',
      assignee: assignedDev ? assignedDev._id : null,
    });

    await createdIssue.populate('assignee', 'name email role');

    const issuePayload = createdIssue.toObject();
    delete issuePayload.embedding;

    const io = req.app.get('io');
    if (io) {
      emitIssueCreated(io, issuePayload);
    }

    return res.status(201).json({
      success: true,
      status: 'created',
      issue: issuePayload,
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
