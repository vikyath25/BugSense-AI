const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const Issue = require('../models/Issue');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

/**
 * @route   GET /api/projects
 * @desc    List workspace projects without exposing SDK API keys
 * @access  Private
 */
router.get('/', async (req, res, next) => {
  try {
    const projects = await Project.find({})
      .select('-apiKey')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      projects,
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   GET /api/projects/admin/keys
 * @desc    Retrieve projects with their SDK API keys for Admin Profile Dashboard only
 * @access  Private (Admin only)
 */
router.get('/admin/keys', authorize('Admin'), async (req, res, next) => {
  try {
    const projects = await Project.find({
      $or: [{ createdBy: req.user._id }, { members: req.user._id }],
    })
      .select('name description apiKey createdAt')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      projects,
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/projects
 * @desc    Create a new project (Admin only) and return its generated SDK API key once
 * @access  Private (Admin only)
 */
router.post('/', authorize('Admin'), async (req, res, next) => {
  try {
    const { name, description } = req.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Project name is required',
      });
    }

    const project = await Project.create({
      name: name.trim(),
      description: typeof description === 'string' ? description.trim() : '',
      createdBy: req.user._id,
      members: [req.user._id],
    });

    const sanitizedProject = project.toObject();
    delete sanitizedProject.apiKey;

    const io = req.app.get('io');
    if (io) {
      io.emit('project_created', sanitizedProject);
    }

    return res.status(201).json({
      success: true,
      project,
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
 * @route   DELETE /api/projects/:id
 * @desc    Delete a project and all its issues (Admin only) and broadcast via Socket.IO
 * @access  Private (Admin only)
 */
router.delete('/:id', authorize('Admin'), async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid project ID',
      });
    }

    const project = await Project.findByIdAndDelete(id);
    if (!project) {
      return res.status(404).json({
        success: false,
        message: 'Project not found',
      });
    }

    await Issue.deleteMany({ projectId: project._id });

    const io = req.app.get('io');
    if (io) {
      io.emit('project_deleted', { _id: String(project._id) });
    }

    return res.status(200).json({
      success: true,
      deletedId: String(project._id),
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
