const {
  getRecentNotifications,
  getRedisStatus,
  subscribeAttendanceEvents,
} = require('../config/redis');

const notificationService = {
  async getRecent(limit = 25) {
    const notifications = await getRecentNotifications(limit);
    return {
      notifications,
      redis: getRedisStatus(),
    };
  },

  async getStreamInitPayload() {
    const recent = await getRecentNotifications(20);
    return {
      redis: getRedisStatus(),
      notifications: recent,
    };
  },

  subscribe(listener) {
    return subscribeAttendanceEvents(listener);
  },
};

module.exports = notificationService;
