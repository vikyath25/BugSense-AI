const mongoose = require('mongoose');

const ISSUE_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];
const ISSUE_STATUSES = ['Open', 'In Progress', 'Testing', 'Resolved'];
const ISSUE_SOURCES = ['Manual', 'SDK-Auto'];

const commentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Comment author is required'],
    },
    text: {
      type: String,
      required: [true, 'Comment text is required'],
      trim: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const issueSchema = new mongoose.Schema(
  {
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: [true, 'Project ID is required'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Issue title is required'],
      trim: true,
      maxlength: [250, 'Title cannot exceed 250 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    rawError: {
      type: String,
      default: '',
    },
    severity: {
      type: String,
      enum: {
        values: ISSUE_SEVERITIES,
        message: 'Severity must be Low, Medium, High, or Critical',
      },
      default: 'Medium',
    },
    status: {
      type: String,
      enum: {
        values: ISSUE_STATUSES,
        message: 'Status must be Open, In Progress, Testing, or Resolved',
      },
      default: 'Open',
    },
    possibleCause: {
      type: String,
      default: '',
      trim: true,
    },
    debuggingSteps: {
      type: [String],
      default: [],
    },
    tags: {
      type: [String],
      default: [],
    },
    embedding: {
      type: [Number],
      default: [],
      validate: {
        validator: (vector) => vector.length === 0 || vector.length === 384,
        message: 'Embedding must be either empty or a 384-dimensional vector',
      },
    },
    source: {
      type: String,
      enum: {
        values: ISSUE_SOURCES,
        message: 'Source must be Manual or SDK-Auto',
      },
      default: 'Manual',
    },
    qaStatus: {
      type: String,
      enum: ['Pending', 'Passed', 'Failed'],
      default: 'Pending',
    },
    assignee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    comments: {
      type: [commentSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Issue', issueSchema);
module.exports.ISSUE_SEVERITIES = ISSUE_SEVERITIES;
module.exports.ISSUE_STATUSES = ISSUE_STATUSES;
module.exports.ISSUE_SOURCES = ISSUE_SOURCES;
