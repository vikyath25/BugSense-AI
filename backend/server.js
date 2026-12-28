require('dotenv').config();

const http = require('http');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');

const User = require('./models/User');
const { getAdminRoom, getUserRoom } = require('./services/socketEmitter');
const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const issueRoutes = require('./routes/issues');
const sdkRoutes = require('./routes/sdk');

const app = express();
const server = http.createServer(app);

const corsOptions = {
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  credentials: true,
};

const io = new Server(server, {
  cors: corsOptions,
});

// Expose Socket.IO instance to route handlers via req.app.get('io')
app.set('io', io);

// Global middleware
app.use(cors(corsOptions));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'BugSense AI Backend',
    timestamp: new Date().toISOString(),
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/issues', issueRoutes);
app.use('/api/sdk', sdkRoutes);

// 404 handler for unmatched routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('[Server Error]', err);

  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
});

// Authenticate Socket.IO connections with JWT so rooms are scoped per user & role
io.use(async (socket, next) => {
  try {
    const authToken =
      socket.handshake.auth?.token ||
      (socket.handshake.headers?.authorization?.startsWith('Bearer ')
        ? socket.handshake.headers.authorization.split(' ')[1]
        : null);

    if (!authToken || !process.env.JWT_SECRET) {
      return next(new Error('Unauthorized'));
    }

    const decoded = jwt.verify(authToken, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('_id role name');
    if (!user) {
      return next(new Error('Unauthorized'));
    }

    socket.user = user;
    return next();
  } catch (err) {
    return next(new Error('Unauthorized'));
  }
});

// Socket.IO connection & role-scoped project room management
io.on('connection', (socket) => {
  console.log(`[Socket.IO] Client connected: ${socket.id} (${socket.user.role})`);

  socket.on('join_project', (projectId) => {
    if (!projectId || typeof projectId !== 'string') {
      socket.emit('error', { message: 'Valid projectId is required to join a project room' });
      return;
    }

    const room = projectId.trim();
    if (!room) {
      socket.emit('error', { message: 'Valid projectId is required to join a project room' });
      return;
    }

    if (socket.user.role === 'Admin') {
      socket.join(getAdminRoom(room));
    }
    socket.join(getUserRoom(room, socket.user._id));
    console.log(`[Socket.IO] Socket ${socket.id} (${socket.user.role}) joined scoped rooms for project: ${room}`);
  });

  socket.on('leave_project', (projectId) => {
    if (typeof projectId === 'string' && projectId.trim()) {
      const room = projectId.trim();
      socket.leave(getAdminRoom(room));
      socket.leave(getUserRoom(room, socket.user._id));
      console.log(`[Socket.IO] Socket ${socket.id} left project rooms: ${room}`);
    }
  });

  socket.on('disconnect', (reason) => {
    console.log(`[Socket.IO] Client disconnected (${socket.id}): ${reason}`);
  });
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error('MONGO_URI environment variable is not defined');
    }

    await mongoose.connect(process.env.MONGO_URI);
    console.log('[MongoDB] Connected successfully');

    server.listen(PORT, () => {
      console.log(`[Server] BugSense AI backend listening on port ${PORT}`);

      // Warm up embedding model in the background to eliminate first-request latency
      const { getEmbedding } = require('./services/duplicateDetector');
      getEmbedding('warmup')
        .then(() => console.log('[Warmup] Embedding model ready'))
        .catch((err) => console.warn('[Warmup] Embedding warmup skipped:', err.message));
    });
  } catch (error) {
    console.error('[Startup Error] Failed to start BugSense AI backend:', error.message);
    process.exit(1);
  }
};

// Graceful shutdown
const shutdown = async (signal) => {
  console.log(`[Server] Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    await mongoose.connection.close();
    console.log('[MongoDB] Connection closed');
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

if (require.main === module) {
  startServer();
}

module.exports = { app, server, io, startServer };
