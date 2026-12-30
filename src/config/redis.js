const EventEmitter = require('events');
const crypto = require('crypto');
const Redis = require('ioredis');

const CHANNEL = 'hqf:attendance:events';
const RECENT_KEY = 'hqf:attendance:recent';
const MAX_RECENT = 30;

const localBus = new EventEmitter();
localBus.setMaxListeners(100);
const localRecent = [];

let pubClient = null;
let subClient = null;
let redisReady = false;
let initialized = false;

function resolveRedisUrl() {
  const direct = (process.env.REDIS_URL || '').trim();
  if (direct) return direct;

  const restUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const restToken = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (restUrl && restToken) {
    try {
      const host = new URL(restUrl).hostname;
      return `rediss://default:${restToken}@${host}:6379`;
    } catch {
      return '';
    }
  }
  return '';
}

function initRedis() {
  if (initialized) return;
  initialized = true;

  const redisUrl = resolveRedisUrl();
  if (!redisUrl) {
    console.log('[Notifications] REDIS_URL chưa cấu hình — đang chạy Pub/Sub in-memory fallback.');
    return;
  }

  const options = {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    retryStrategy(times) {
      if (times > 5) return null; // Dừng retry sau 5 lần để tránh spam log, fallback về in-memory
      return Math.min(times * 500, 3000);
    },
  };

  if (redisUrl.startsWith('rediss://')) {
    options.tls = { rejectUnauthorized: false };
  }

  try {
    pubClient = new Redis(redisUrl, options);
    subClient = new Redis(redisUrl, options);

    pubClient.on('ready', () => {
      redisReady = true;
      console.log('[Redis] Kết nối Publisher thành công');
    });

    pubClient.on('error', (err) => {
      redisReady = false;
      console.error('[Redis Publisher Error]', err.message);
    });

    subClient.on('ready', async () => {
      try {
        await subClient.subscribe(CHANNEL);
        console.log(`[Redis] Đã subscribe kênh ${CHANNEL}`);
      } catch (err) {
        console.error('[Redis Subscribe Error]', err.message);
      }
    });

    subClient.on('message', (channel, message) => {
      if (channel !== CHANNEL) return;
      try {
        const parsed = JSON.parse(message);
        localBus.emit('event', parsed);
      } catch {
        // Bỏ qua message không hợp lệ
      }
    });

    subClient.on('error', (err) => {
      console.error('[Redis Subscriber Error]', err.message);
    });
  } catch (err) {
    console.error('[Redis Init Error]', err.message);
    pubClient = null;
    subClient = null;
    redisReady = false;
  }
}

initRedis();

function getRedisStatus() {
  return {
    mode: pubClient && redisReady ? 'redis' : 'memory',
    connected: Boolean(pubClient && redisReady),
  };
}

/**
 * Phát sự kiện Check-in / Check-out qua Redis Pub/Sub (và lưu danh sách gần nhất)
 */
async function publishAttendanceEvent(payload) {
  const event = {
    id: crypto.randomBytes(8).toString('hex'),
    createdAt: new Date().toISOString(),
    ...payload,
  };

  // Luôn lưu 1 bản in-memory phòng khi Redis tạm ngắt
  localRecent.unshift(event);
  if (localRecent.length > MAX_RECENT) localRecent.length = MAX_RECENT;

  if (pubClient && redisReady) {
    try {
      const serialized = JSON.stringify(event);
      await Promise.all([
        pubClient.lpush(RECENT_KEY, serialized).then(() => pubClient.ltrim(RECENT_KEY, 0, MAX_RECENT - 1)),
        pubClient.publish(CHANNEL, serialized),
      ]);
      return event;
    } catch (err) {
      console.error('[Redis Publish Fallback]', err.message);
    }
  }

  // Fallback: phát trực tiếp qua EventEmitter nội bộ
  localBus.emit('event', event);
  return event;
}

/**
 * Đăng ký lắng nghe sự kiện realtime cho SSE Admin
 */
function subscribeAttendanceEvents(listener) {
  localBus.on('event', listener);
  return () => {
    localBus.off('event', listener);
  };
}

/**
 * Lấy danh sách thông báo gần nhất (ưu tiên từ Redis)
 */
async function getRecentNotifications(limit = 20) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), MAX_RECENT);

  if (pubClient && redisReady) {
    try {
      const rawList = await pubClient.lrange(RECENT_KEY, 0, safeLimit - 1);
      return rawList
        .map((item) => {
          try {
            return JSON.parse(item);
          } catch {
            return null;
          }
        })
        .filter(Boolean);
    } catch (err) {
      console.error('[Redis Read Fallback]', err.message);
    }
  }

  return localRecent.slice(0, safeLimit);
}

module.exports = {
  publishAttendanceEvent,
  subscribeAttendanceEvents,
  getRecentNotifications,
  getRedisStatus,
};
