const mongoose = require('mongoose');

const appLogSchema = new mongoose.Schema(
  {
    // Event name (e.g. 'BLUETOOTH_CONNECTION_ERROR', 'USER_LOGIN')
    event: {
      type: String,
      trim: true,
      required: [true, 'Event is required'],
      index: true,
    },

    // User identifier (numeric ID, string ID, authenticated ObjectId, or null)
    user_id: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      index: true,
    },

    // Full third-party error JSON object/array
    error: {
      type: mongoose.Schema.Types.Mixed,
      required: [true, 'Error JSON is required'],
      default: {},
    },

    // Network metadata
    ipAddress: {
      type: String,
      trim: true,
    },
    userAgent: {
      type: String,
      trim: true,
    },

    // Explicit timestamp recorded by client device
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// High performance compound indexes for developer querying & debugging
appLogSchema.index({ event: 1, timestamp: -1 });
appLogSchema.index({ user_id: 1, timestamp: -1 });

// TTL index: auto-delete logs older than 30 days to prevent disk bloat (30 days = 2592000 seconds)
appLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

const AppLog = mongoose.model('AppLog', appLogSchema);

module.exports = AppLog;

