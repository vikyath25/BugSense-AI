const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { protect } = require('../middleware/auth');

const router = express.Router();

/**
 * Generate a signed JWT for an authenticated user.
 * @param {import('mongoose').Document} user
 * @returns {string}
 */
const generateToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET environment variable is not configured');
  }

  return jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRE || '7d' }
  );
};

/**
 * Strip sensitive fields and return standardized user payload.
 * @param {import('mongoose').Document} user
 */
const formatUserResponse = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  createdAt: user.createdAt,
});

/**
 * @route   POST /api/auth/register
 * @desc    Register a new user and return JWT + user details
 * @access  Public
 */
router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide name, email, and password',
      });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const existingUser = await User.findOne({ email: normalizedEmail });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists',
      });
    }

    const userPayload = {
      name: String(name).trim(),
      email: normalizedEmail,
      password: String(password),
    };

    if (role !== undefined) {
      if (!User.USER_ROLES.includes(role)) {
        return res.status(400).json({
          success: false,
          message: `Invalid role. Allowed roles: ${User.USER_ROLES.join(', ')}`,
        });
      }
      userPayload.role = role;
    }

    const user = await User.create(userPayload);
    const token = generateToken(user);

    const io = req.app.get('io');
    if (io && ['Developer', 'Tester'].includes(user.role)) {
      io.emit('team_updated');
    }

    return res.status(201).json({
      success: true,
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((err) => err.message);
      return res.status(400).json({
        success: false,
        message: messages.join(', '),
      });
    }

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists',
      });
    }

    return next(error);
  }
});

/**
 * @route   POST /api/auth/login
 * @desc    Authenticate user with email & password and return JWT + user details
 * @access  Public
 */
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both email and password',
      });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    const isMatch = await user.matchPassword(String(password));
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      token,
      user: formatUserResponse(user),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   GET /api/auth/team
 * @desc    List all registered Developer and Tester accounts
 * @access  Private
 */
router.get('/team', protect, async (req, res, next) => {
  try {
    const members = await User.find({ role: { $in: ['Developer', 'Tester'] } })
      .select('_id name email role')
      .sort({ role: 1, name: 1 });

    return res.status(200).json({
      success: true,
      members,
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   GET /api/auth/developers
 * @desc    List all registered developer accounts available for issue assignment
 * @access  Private
 */
router.get('/developers', protect, async (req, res, next) => {
  try {
    const developers = await User.find({ role: 'Developer' })
      .select('_id name email role')
      .sort({ name: 1 });

    return res.status(200).json({
      success: true,
      developers,
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
