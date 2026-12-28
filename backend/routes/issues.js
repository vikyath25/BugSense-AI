const express = require('express');
const mongoose = require('mongoose');
const Issue = require('../models/Issue');
const Project = require('../models/Project');
const { protect, authorize } = require('../middleware/auth');
const { getEmbedding, findDuplicate } = require('../services/duplicateDetector');
const { ollamaVerifyIssue } = require('../services/ollamaTriage');
const { autoAssignByRole, getTargetRoleForStatus } = require('../services/autoAssigner');
const { emitIssueCreated, emitIssueUpdated, emitIssueDeleted } = require('../services/socketEmitter');

const router = express.Router();

// Protect all issue management routes with JWT verification
router.use(protect);

/**
 * Strip the 384-d embedding vector from a Mongoose Issue document for lean API/Socket payloads.
 * @param {import('mongoose').Document} issueDoc
 */
const serializeIssue = (issueDoc) => {
  const obj = typeof issueDoc.toObject === 'function' ? issueDoc.toObject() : { ...issueDoc };
  delete obj.embedding;
  return obj;
};

/**
 * @route   POST /api/issues/check-duplicate
 * @desc    Generate an embedding for text and check for semantic duplicates within a project
 * @access  Private
 */
router.post('/check-duplicate', async (req, res, next) => {
  try {
    const { projectId, text } = req.body;

    if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
      return res.status(400).json({
        success: false,
        message: 'A valid projectId is required',
      });
    }

    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Non-empty text is required for duplicate detection',
      });
    }

    const embedding = await getEmbedding(text);
    const result = await findDuplicate(projectId, embedding, Issue);

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/issues/triage
 * @desc    Analyze a raw error using local Ollama LLM and return structured triage JSON
 * @access  Private
 */
router.post('/triage', async (req, res, next) => {
  try {
    const { rawError } = req.body;

    if (!rawError || typeof rawError !== 'string' || !rawError.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Non-empty rawError is required for AI triage',
      });
    }

    const triageResult = await ollamaTriage.ollamaTriage(rawError);

    return res.status(200).json({
      success: true,
      ...triageResult,
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/issues
 * @desc    Create a new issue, generate & store its 384-d embedding, and broadcast via Socket.IO
 * @access  Private
 */
router.post('/', async (req, res, next) => {
  try {
    const {
      projectId,
      title,
      description,
      rawError,
      severity,
      status,
      possibleCause,
      debuggingSteps,
      tags,
      source,
      assignee,
      reporter,
    } = req.body;

    if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
      return res.status(400).json({
        success: false,
        message: 'A valid projectId is required',
      });
    }

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Issue title is required',
      });
    }

    const project = await Project.findById(projectId).select('_id');
    if (!project) {
      return res.status(404).json({
        success: false,
        message: 'Project not found',
      });
    }

    const embeddingInput = [title, description, rawError]
      .filter((part) => typeof part === 'string' && part.trim())
      .join('\n')
      .trim();

    const embedding = await getEmbedding(embeddingInput);

    if (assignee && req.user.role !== 'Admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied: only Admins can manually assign Developers or Testers',
      });
    }

    if (status === 'Resolved' && req.user.role !== 'Admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied: only Admin or the assigned Tester can mark a bug as Resolved',
      });
    }

    let resolvedAssignee = assignee || null;
    if (!resolvedAssignee) {
      const targetRole = getTargetRoleForStatus(status || 'Open');
      const autoMember = await autoAssignByRole({
        role: targetRole,
        projectId,
        IssueModel: Issue,
      });
      resolvedAssignee = autoMember ? autoMember._id : null;
    }

    const issue = await Issue.create({
      projectId,
      title: title.trim(),
      description: typeof description === 'string' ? description.trim() : '',
      rawError: typeof rawError === 'string' ? rawError : '',
      severity,
      status,
      possibleCause: typeof possibleCause === 'string' ? possibleCause.trim() : '',
      debuggingSteps: Array.isArray(debuggingSteps) ? debuggingSteps : [],
      tags: Array.isArray(tags) ? tags : [],
      embedding,
      source: source || 'Manual',
      assignee: resolvedAssignee,
      reporter: reporter || (req.user ? req.user._id : null),
    });

    await issue.populate([
      { path: 'assignee', select: 'name email role' },
      { path: 'reporter', select: 'name email role' },
    ]);

    const issuePayload = serializeIssue(issue);

    const io = req.app.get('io');
    if (io) {
      emitIssueCreated(io, issuePayload);
    }

    return res.status(201).json({
      success: true,
      issue: issuePayload,
    });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((err) => err.message);
      return res.status(400).json({
        success: false,
        message: messages.join(', '),
      });
    }

    return next(error);
  }
});

/**
 * @route   GET /api/issues/:projectId
 * @desc    Fetch all issues for a project along with aggregated status & severity analytics
 * @access  Private
 */
router.get('/:projectId', async (req, res, next) => {
  try {
    const { projectId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(projectId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid projectId parameter',
      });
    }

    const issueFilter =
      req.user.role === 'Admin'
        ? { projectId }
        : { projectId, assignee: req.user._id };

    const issues = await Issue.find(issueFilter)
      .select('-embedding')
      .populate('assignee', 'name email role')
      .populate('reporter', 'name email role')
      .populate('comments.userId', 'name email role')
      .sort({ createdAt: -1 });

    const byStatus = Issue.ISSUE_STATUSES.reduce((acc, key) => {
      acc[key] = 0;
      return acc;
    }, {});

    const bySeverity = Issue.ISSUE_SEVERITIES.reduce((acc, key) => {
      acc[key] = 0;
      return acc;
    }, {});

    for (const issue of issues) {
      if (Object.prototype.hasOwnProperty.call(byStatus, issue.status)) {
        byStatus[issue.status] += 1;
      }
      if (Object.prototype.hasOwnProperty.call(bySeverity, issue.severity)) {
        bySeverity[issue.severity] += 1;
      }
    }

    return res.status(200).json({
      success: true,
      total: issues.length,
      analytics: {
        byStatus,
        bySeverity,
      },
      issues,
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   PATCH /api/issues/:id/status
 * @desc    Update issue status and/or assignee and broadcast issue_updated to the project room
 * @access  Private
 */
router.patch('/:id/status', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, assignee, solved } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid issue id parameter',
      });
    }

    if (status === undefined && assignee === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Provide at least status or assignee to update',
      });
    }

    const existingIssue = await Issue.findById(id)
      .populate('assignee', 'role')
      .select('status assignee projectId qaStatus');

    if (!existingIssue) {
      return res.status(404).json({
        success: false,
        message: 'Issue not found',
      });
    }

    const previousAssigneeId = existingIssue.assignee?._id || existingIssue.assignee || null;

    // Non-Admins can only update issues assigned to themselves
    if (
      req.user.role !== 'Admin' &&
      String(previousAssigneeId || '') !== String(req.user._id)
    ) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you can only update issues assigned to you',
      });
    }

    const updates = {};

    if (status !== undefined) {
      if (!Issue.ISSUE_STATUSES.includes(status)) {
        return res.status(400).json({
          success: false,
          message: `Invalid status. Allowed statuses: ${Issue.ISSUE_STATUSES.join(', ')}`,
        });
      }

      // If in Testing and marked not solved (or QA already failed), never move to Resolved — bounce back to Developer
      if (existingIssue.status === 'Testing' && solved === false) {
        updates.status = 'In Progress';
        updates.qaStatus = 'Failed';
      } else if (status === 'Resolved') {
        const isRespectiveTester =
          req.user.role === 'Tester' &&
          String(previousAssigneeId || '') === String(req.user._id);

        if (req.user.role !== 'Admin' && !isRespectiveTester) {
          return res.status(403).json({
            success: false,
            message: 'Access denied: only Admin or the assigned Tester can mark a bug as Resolved',
          });
        }

        if (existingIssue.status === 'Testing' && existingIssue.qaStatus === 'Failed') {
          return res.status(400).json({
            success: false,
            message: 'Bug failed QA verification and cannot be moved to Resolved. Return it to a Developer first.',
          });
        }

        updates.status = 'Resolved';
        updates.qaStatus = 'Passed';
      } else {
        updates.status = status;
        if (status === 'Testing') {
          updates.qaStatus = 'Pending';
        } else if (existingIssue.status === 'Testing' && (status === 'In Progress' || status === 'Open')) {
          updates.qaStatus = 'Failed';
        }
      }
    }

    const effectiveStatus = updates.status || existingIssue.status;

    if (assignee !== undefined) {
      if (req.user.role !== 'Admin') {
        return res.status(403).json({
          success: false,
          message: 'Access denied: only Admins can manually change Developers or Testers',
        });
      }
      if (assignee !== null && !mongoose.Types.ObjectId.isValid(assignee)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid assignee user id',
        });
      }
      updates.assignee = assignee;
    } else if (updates.status !== undefined) {
      const targetRole = getTargetRoleForStatus(effectiveStatus);
      if (targetRole && existingIssue.assignee?.role !== targetRole) {
        const routedMember = await autoAssignByRole({
          role: targetRole,
          projectId: existingIssue.projectId,
          IssueModel: Issue,
        });
        updates.assignee = routedMember ? routedMember._id : null;
      }
    }

    const updatedIssue = await Issue.findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true,
    })
      .select('-embedding')
      .populate('assignee', 'name email role')
      .populate('reporter', 'name email role');

    if (!updatedIssue) {
      return res.status(404).json({
        success: false,
        message: 'Issue not found',
      });
    }

    const io = req.app.get('io');
    if (io) {
      emitIssueUpdated(io, updatedIssue, previousAssigneeId);
    }

    return res.status(200).json({
      success: true,
      issue: updatedIssue,
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/issues/:id/ai-verify
 * @desc    Generate AI QA verification test cases for an issue in Testing
 * @access  Private (Admin or assigned Tester/Developer)
 */
router.post('/:id/ai-verify', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { testOutput } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid issue id parameter',
      });
    }

    const issue = await Issue.findById(id)
      .populate('assignee', 'role')
      .select('title description possibleCause rawError assignee status projectId qaStatus');
    if (!issue) {
      return res.status(404).json({
        success: false,
        message: 'Issue not found',
      });
    }

    const previousAssigneeId = issue.assignee?._id || issue.assignee || null;

    if (
      req.user.role !== 'Admin' &&
      String(previousAssigneeId || '') !== String(req.user._id)
    ) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you can only verify issues assigned to you',
      });
    }

    const verification = await ollamaVerifyIssue(issue, testOutput);
    const io = req.app.get('io');

    // If bug is NOT solved in Testing, block Resolved and automatically hand back to Developer
    if (!verification.solved || verification.recommendedAction === 'Reopen') {
      const devAssignee =
        issue.assignee?.role === 'Developer'
          ? issue.assignee
          : await autoAssignByRole({
              role: 'Developer',
              projectId: issue.projectId,
              IssueModel: Issue,
            });

      const reopenedIssue = await Issue.findByIdAndUpdate(
        id,
        {
          status: 'In Progress',
          qaStatus: 'Failed',
          assignee: devAssignee ? devAssignee._id : null,
        },
        { new: true, runValidators: true }
      )
        .select('-embedding')
        .populate('assignee', 'name email role')
        .populate('reporter', 'name email role');

      if (io && reopenedIssue) {
        emitIssueUpdated(io, reopenedIssue, previousAssigneeId);
      }

      return res.status(200).json({
        success: true,
        autoReopened: true,
        verification,
        issue: reopenedIssue,
      });
    }

    const passedIssue = await Issue.findByIdAndUpdate(
      id,
      { qaStatus: 'Passed' },
      { new: true, runValidators: true }
    )
      .select('-embedding')
      .populate('assignee', 'name email role')
      .populate('reporter', 'name email role');

    if (io && passedIssue) {
      emitIssueUpdated(io, passedIssue, previousAssigneeId);
    }

    return res.status(200).json({
      success: true,
      autoReopened: false,
      verification,
      issue: passedIssue,
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   DELETE /api/issues/:id
 * @desc    Delete a Resolved issue (Admin only) and broadcast issue_deleted to the project room
 * @access  Private (Admin only)
 */
router.delete('/:id', authorize('Admin'), async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid issue id parameter',
      });
    }

    const issue = await Issue.findById(id).select('_id projectId status assignee');
    if (!issue) {
      return res.status(404).json({
        success: false,
        message: 'Issue not found',
      });
    }

    if (issue.status !== 'Resolved') {
      return res.status(400).json({
        success: false,
        message: 'Only Resolved issues can be deleted',
      });
    }

    await Issue.findByIdAndDelete(id);

    const io = req.app.get('io');
    if (io) {
      emitIssueDeleted(io, {
        _id: issue._id,
        projectId: issue.projectId,
        assigneeId: issue.assignee,
      });
    }

    return res.status(200).json({
      success: true,
      deletedId: String(issue._id),
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
