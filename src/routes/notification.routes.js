const express = require('express');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const { requireAuth, requireManager } = require('../middleware/auth');
const {
  getRecentNotifications,
  getRedisStatus,
  subscribeAttendanceEvents,
} = require('../config/redis');

const router = express.Router();

// Lấy danh sách thông báo gần nhất (REST)
router.get('/recent', requireAuth, requireManager, async (req, res, next) => {
  try {
    const notifications = await getRecentNotifications(req.query.limit || 25);
    res.json({
      notifications,
      redis: getRedisStatus(),
    });
  } catch (err) {
    next(err);
  }
});

// Luồng thông báo Realtime qua Server-Sent Events (SSE) kết nối Redis Pub/Sub
// Hỗ trợ truyền JWT qua ?token=... vì EventSource trên trình duyệt không đặt được header Authorization
router.get('/stream', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const headerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const token = req.query.token ? String(req.query.token) : headerToken;

    if (!token) {
      return res.status(401).json({ message: 'Vui lòng đăng nhập' });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, role: true, isActive: true },
    });

    if (!user || !user.isActive || user.role !== 'MANAGER') {
      return res.status(403).json({ message: 'Chỉ quản lý mới có quyền nhận thông báo realtime' });
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const recent = await getRecentNotifications(20);
    res.write(
      `event: init\ndata: ${JSON.stringify({
        redis: getRedisStatus(),
        notifications: recent,
      })}\n\n`
    );

    const onEvent = (evt) => {
      res.write(`event: attendance\ndata: ${JSON.stringify(evt)}\n\n`);
    };

    const unsubscribe = subscribeAttendanceEvents(onEvent);

    // Heartbeat mỗi 25s để giữ kết nối SSE không bị Render/Cloudflare đóng
    const heartbeat = setInterval(() => {
      res.write(`: ping ${Date.now()}\n\n`);
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  } catch {
    return res.status(401).json({ message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn' });
  }
});

module.exports = router;
