const mongoose = require('mongoose');
const appLogRepository = require('../repositories/appLog.repository');
const ApiError = require('../utils/apiError');
const logger = require('../utils/logger');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const MAX_BATCH_LOGS = 200;

class AppLogService {
  /**
   * Helper to format a single log entry with event, user_id, full third-party error JSON, and network metadata
   */
  prepareLogEntry(entry, req) {
    const forwarded = req.headers ? req.headers['x-forwarded-for'] : null;
    const ipAddress = (forwarded ? forwarded.split(',')[0].trim() : req.socket?.remoteAddress) || req.ip || null;
    const userAgent = req.headers ? req.headers['user-agent'] : null;

    let resolvedUserId = null;
    if (entry.user_id !== undefined && entry.user_id !== null && entry.user_id !== '') {
      resolvedUserId = entry.user_id;
    } else if (req.user && req.user._id) {
      resolvedUserId = req.user._id;
    }

    if (resolvedUserId === null) {
      throw ApiError.badRequest('user_id is required');
    }

    let timestamp = new Date();
    if (entry.timestamp !== undefined && entry.timestamp !== null && entry.timestamp !== '') {
      const parsedDate = new Date(entry.timestamp);
      if (!Number.isNaN(parsedDate.getTime())) {
        timestamp = parsedDate;
      }
    }

    const event =
      entry.event !== undefined && entry.event !== null && String(entry.event).trim() !== ''
        ? String(entry.event).trim()
        : null;

    return {
      user_id: resolvedUserId,
      event,
      error: entry.error !== undefined ? entry.error : null,
      ipAddress,
      userAgent,
      timestamp,
    };
  }

  /**
   * Record mobile app log(s) - Supports single { user_id, event?, error? }, { logs: [...] }, or top-level array [...]
   * @param {Object} req Express request
   * @param {Object|Array} payload Ingested JSON payload
   */
  async recordLog(req, payload) {
    const batchItems = Array.isArray(payload)
      ? payload
      : payload && Array.isArray(payload.logs)
        ? payload.logs
        : null;

    // 1. Batch ingestion: [ ... ] or { logs: [ ... ] }
    if (batchItems !== null) {
      if (batchItems.length === 0) {
        throw ApiError.badRequest('Logs array cannot be empty');
      }
      if (batchItems.length > MAX_BATCH_LOGS) {
        throw ApiError.badRequest(`Cannot upload more than ${MAX_BATCH_LOGS} log entries in a single request`);
      }

      const preparedBatch = batchItems.map((item) => this.prepareLogEntry(item, req));
      const created = await appLogRepository.createBatch(preparedBatch);

      logger.debug(`Ingested batch of ${created.length} mobile application logs`);
      return {
        count: created.length,
        logs: created,
      };
    }

    // 2. Single log ingestion
    const preparedEntry = this.prepareLogEntry(payload, req);
    const created = await appLogRepository.create(preparedEntry);

    logger.debug(`Ingested mobile application log [${created.event || 'APP_LOG'}] for user_id=${created.user_id}`);
    return created;
  }

  /**
   * Query and filter application logs for developer debugging
   */
  async getLogs(query = {}) {
    const filter = {};

    if (query.event) {
      filter.event = query.event.trim();
    }

    if (query.user_id) {
      const uid = query.user_id.trim();
      if (/^\d+$/.test(uid)) {
        filter.user_id = { $in: [uid, Number(uid)] };
      } else if (OBJECT_ID_REGEX.test(uid)) {
        filter.user_id = { $in: [uid, new mongoose.Types.ObjectId(uid)] };
      } else {
        filter.user_id = uid;
      }
    }

    if (query.search) {
      const searchRegex = { $regex: query.search.trim(), $options: 'i' };
      filter.$or = [
        { event: searchRegex },
        { 'error.message': searchRegex },
        { 'error.code': searchRegex },
      ];
    }

    if (query.fromDate || query.toDate) {
      filter.timestamp = {};
      if (query.fromDate) {
        const start = new Date(query.fromDate);
        start.setHours(0, 0, 0, 0);
        filter.timestamp.$gte = start;
      }
      if (query.toDate) {
        const end = new Date(query.toDate);
        end.setHours(23, 59, 59, 999);
        filter.timestamp.$lte = end;
      }
    }

    const page = parseInt(query.page || '1', 10);
    const limit = parseInt(query.limit || '50', 10);
    const skip = (page - 1) * limit;

    const [logs, totalRecords, stats] = await Promise.all([
      appLogRepository.findLogs(filter, { skip, limit, sort: { timestamp: -1 } }),
      appLogRepository.countLogs(filter),
      appLogRepository.getLogStats(),
    ]);

    const totalPages = Math.ceil(totalRecords / limit) || 1;

    return {
      stats,
      pagination: {
        totalRecords,
        totalPages,
        currentPage: page,
        limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      logs,
    };
  }

  /**
   * Get single application log detail by ID
   */
  async getLogById(id) {
    const log = await appLogRepository.findById(id);
    if (!log) {
      throw ApiError.notFound('Application log entry not found');
    }
    return log;
  }

  /**
   * Clear older application logs
   */
  async clearLogs(days = 30) {
    const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const result = await appLogRepository.deleteOlderThan(cutoffDate);
    logger.info(`Cleared ${result.deletedCount} application logs older than ${days} days`);
    return {
      deletedCount: result.deletedCount,
      cutoffDate,
    };
  }
}

module.exports = new AppLogService();

