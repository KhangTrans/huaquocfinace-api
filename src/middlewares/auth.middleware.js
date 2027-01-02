const jwt = require('jsonwebtoken');
const userModel = require('../models/user.model');

async function verifyAndAttachUser(token, req, res, next) {
  try {
    if (!token) {
      return res.status(401).json({ message: 'Vui lòng đăng nhập' });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret');
    const user = await userModel.findByIdWithEmployee(payload.userId);

    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'Tài khoản không tồn tại hoặc đã bị khóa' });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn' });
  }
}

/**
 * Xác thực JWT qua header Authorization: Bearer <token>
 */
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  return verifyAndAttachUser(token, req, res, next);
}

/**
 * Xác thực JWT qua query ?token=... hoặc header Authorization (dùng cho SSE EventSource)
 */
function requireAuthQueryOrHeader(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const headerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const token = req.query.token ? String(req.query.token) : headerToken;
  return verifyAndAttachUser(token, req, res, next);
}

/**
 * Phân quyền: Chỉ Quản lý (MANAGER)
 */
function requireManager(req, res, next) {
  if (req.user?.role !== 'MANAGER') {
    return res.status(403).json({ message: 'Chỉ quản lý mới có quyền thực hiện thao tác này' });
  }
  next();
}

/**
 * Phân quyền: Chỉ Nhân viên có hồ sơ Employee gắn kèm
 */
function requireEmployee(req, res, next) {
  if (!req.user?.employee) {
    return res.status(403).json({ message: 'Chỉ tài khoản nhân viên mới được thực hiện thao tác này' });
  }
  next();
}

/**
 * Phân quyền: Chặn nhân viên Live (LIVE_STAFF) truy cập các phân hệ hồ sơ / hoa hồng / thống kê
 */
function disallowLiveStaff(req, res, next) {
  if (req.user?.role === 'LIVE_STAFF') {
    return res.status(403).json({ message: 'Tài khoản nhân viên Live không có quyền truy cập mục này' });
  }
  next();
}

module.exports = {
  requireAuth,
  requireAuthQueryOrHeader,
  requireManager,
  requireEmployee,
  disallowLiveStaff,
};
