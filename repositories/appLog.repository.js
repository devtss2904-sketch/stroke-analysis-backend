const mongoose = require('mongoose');
const BaseRepository = require('./base.repository');
const AppLog = require('../models/appLog.model');
const User = require('../models/user.model');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const isObjectIdValue = (val) =>
  val instanceof mongoose.Types.ObjectId ||
  (typeof val === 'string' && OBJECT_ID_REGEX.test(val));

class AppLogRepository extends BaseRepository {
  constructor() {
    super(AppLog);
  }

  async createBatch(logs) {
    return this.model.insertMany(logs);
  }

  async findLogs(filter = {}, options = {}) {
    const { skip = 0, limit = 50, sort = { timestamp: -1 } } = options;
    const logs = await this.model
      .find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean();

    // Populate user_id only when it holds a valid MongoDB ObjectId (preserve numeric/string user_ids like 125)
    const objectIdStrings = [
      ...new Set(
        logs
          .filter((log) => isObjectIdValue(log.user_id))
          .map((log) => log.user_id.toString())
      ),
    ];

    if (objectIdStrings.length === 0) {
      return logs;
    }

    const users = await User.find(
      { _id: { $in: objectIdStrings } },
      'email phoneNumber firstName lastName authProvider'
    ).lean();

    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    return logs.map((log) => {
      if (isObjectIdValue(log.user_id)) {
        const matchedUser = userMap.get(log.user_id.toString());
        if (matchedUser) {
          return { ...log, user_id: matchedUser };
        }
      }
      return log;
    });
  }

  async countLogs(filter = {}) {
    return this.model.countDocuments(filter);
  }

  async deleteOlderThan(date) {
    return this.model.deleteMany({ timestamp: { $lt: date } });
  }

  async getLogStats() {
    return this.model.aggregate([
      {
        $group: {
          _id: '$event',
          count: { $sum: 1 },
          latestLog: { $max: '$timestamp' },
        },
      },
    ]);
  }
}

module.exports = new AppLogRepository();
