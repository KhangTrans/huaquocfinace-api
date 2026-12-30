const express = require('express');
const prisma = require('../config/prisma');
const { requireAuth, requireManager } = require('../middleware/auth');
const { toVNDateString, calculateSessionPay } = require('../utils/time');
const { saveSelfieDataUrl } = require('../utils/photo');
const { publishAttendanceEvent } = require('../config/redis');

const router = express.Router();

router.use(requireAuth);

// Lấy phiên đang mở hiện tại của nhân viên
router.get('/current', async (req, res, next) => {
  try {
    if (!req.user.employee) {
      return res.json({ openSession: null });
    }
    const openSession = await prisma.attendanceSession.findFirst({
      where: { employeeId: req.user.employee.id, status: 'OPEN' },
      orderBy: { checkInAt: 'desc' },
    });
    res.json({ openSession });
  } catch (err) {
    next(err);
  }
});

// Nhân viên Check-in (cho phép nhiều lần/ngày, chỉ cần phiên trước đã check-out)
router.post('/check-in', async (req, res, next) => {
  try {
    const employee = req.user.employee;
    if (!employee) {
      return res.status(400).json({ message: 'Tài khoản quản lý không cần chấm công' });
    }

    const existingOpen = await prisma.attendanceSession.findFirst({
      where: { employeeId: employee.id, status: 'OPEN' },
    });
    if (existingOpen) {
      return res.status(400).json({
        message: 'Bạn đang trong một phiên làm việc. Vui lòng Check-out trước khi Check-in lại.',
        openSession: existingOpen,
      });
    }

    const { photo, note } = req.body || {};
    if (!photo) {
      return res.status(400).json({ message: 'Vui lòng chụp ảnh selfie trực tiếp để Check-in' });
    }

    let checkInPhoto;
    try {
      checkInPhoto = await saveSelfieDataUrl(photo, employee.id, 'in');
    } catch (e) {
      return res.status(400).json({ message: e.message });
    }

    const now = new Date();
    const workDate = toVNDateString(now);
    const session = await prisma.attendanceSession.create({
      data: {
        employeeId: employee.id,
        workDate,
        checkInAt: now,
        hourlyRateSnapshot: employee.hourlyRate,
        status: 'OPEN',
        checkInPhoto,
        note: note || null,
      },
    });

    // Phát thông báo Realtime tới Admin qua Redis Pub/Sub
    publishAttendanceEvent({
      type: 'CHECK_IN',
      sessionId: session.id,
      employeeId: employee.id,
      employeeName: employee.fullName,
      workDate,
      timestamp: now.toISOString(),
      photo: checkInPhoto,
      message: `${employee.fullName} vừa Check-in vào ca làm`,
    }).catch(() => {});

    res.status(201).json({ message: 'Check-in thành công', session });
  } catch (err) {
    next(err);
  }
});

// Nhân viên Check-out
router.post('/check-out', async (req, res, next) => {
  try {
    const employee = req.user.employee;
    if (!employee) {
      return res.status(400).json({ message: 'Tài khoản quản lý không cần chấm công' });
    }

    const openSession = await prisma.attendanceSession.findFirst({
      where: { employeeId: employee.id, status: 'OPEN' },
      orderBy: { checkInAt: 'desc' },
    });
    if (!openSession) {
      return res.status(400).json({ message: 'Bạn chưa Check-in nên không thể Check-out' });
    }

    const { photo, note } = req.body || {};
    if (!photo) {
      return res.status(400).json({ message: 'Vui lòng chụp ảnh selfie trực tiếp để Check-out' });
    }

    let checkOutPhoto;
    try {
      checkOutPhoto = await saveSelfieDataUrl(photo, employee.id, 'out');
    } catch (e) {
      return res.status(400).json({ message: e.message });
    }

    const now = new Date();
    const { durationMinutes, earnedAmount } = calculateSessionPay(
      openSession.checkInAt,
      now,
      openSession.hourlyRateSnapshot
    );

    const updated = await prisma.attendanceSession.update({
      where: { id: openSession.id },
      data: {
        checkOutAt: now,
        durationMinutes,
        earnedAmount,
        status: 'COMPLETED',
        checkOutPhoto,
        note: note !== undefined ? note : openSession.note,
      },
    });

    // Phát thông báo Realtime tới Admin qua Redis Pub/Sub
    publishAttendanceEvent({
      type: 'CHECK_OUT',
      sessionId: updated.id,
      employeeId: employee.id,
      employeeName: employee.fullName,
      workDate: updated.workDate,
      timestamp: now.toISOString(),
      durationMinutes,
      earnedAmount,
      photo: checkOutPhoto,
      message: `${employee.fullName} vừa Check-out (${durationMinutes} phút)`,
    }).catch(() => {});

    res.json({ message: 'Check-out thành công', session: updated });
  } catch (err) {
    next(err);
  }
});

// Danh sách các phiên chấm công (có tổng hợp tổng phút & tổng tiền)
router.get('/', async (req, res, next) => {
  try {
    const { employeeId, from, to, unpaidOnly } = req.query;
    const where = {};

    if (req.user.role === 'EMPLOYEE') {
      where.employeeId = req.user.employee.id;
    } else if (employeeId) {
      where.employeeId = employeeId;
    }

    if (from || to) {
      where.workDate = {};
      if (from) where.workDate.gte = from;
      if (to) where.workDate.lte = to;
    }

    if (unpaidOnly === 'true') {
      where.payoutId = null;
    }

    const sessions = await prisma.attendanceSession.findMany({
      where,
      include: {
        employee: { select: { id: true, fullName: true, hourlyRate: true } },
        payout: { select: { id: true, payoutType: true, paidAt: true } },
      },
      orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }],
    });

    const summary = sessions.reduce(
      (acc, s) => {
        if (s.status !== 'OPEN') {
          acc.totalMinutes += s.durationMinutes;
          acc.totalEarned += s.earnedAmount;
          if (!s.payoutId) {
            acc.unpaidMinutes += s.durationMinutes;
            acc.unpaidEarned += s.earnedAmount;
          }
        }
        return acc;
      },
      { totalMinutes: 0, totalEarned: 0, unpaidMinutes: 0, unpaidEarned: 0 }
    );

    res.json({ sessions, summary });
  } catch (err) {
    next(err);
  }
});

// Quản lý chỉnh sửa giờ check-in / check-out (VD: nhân viên quên check-out)
router.patch('/:id', requireManager, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { checkInAt, checkOutAt, note } = req.body;

    const existing = await prisma.attendanceSession.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy phiên chấm công' });
    }
    if (existing.payoutId) {
      return res.status(400).json({ message: 'Phiên này đã được thanh toán lương, không thể sửa' });
    }

    const newCheckIn = checkInAt ? new Date(checkInAt) : existing.checkInAt;
    const newCheckOut = checkOutAt ? new Date(checkOutAt) : existing.checkOutAt;

    if (!newCheckOut) {
      return res.status(400).json({ message: 'Vui lòng cung cấp thời gian Check-out' });
    }

    const { durationMinutes, earnedAmount } = calculateSessionPay(
      newCheckIn,
      newCheckOut,
      existing.hourlyRateSnapshot
    );

    const updated = await prisma.attendanceSession.update({
      where: { id },
      data: {
        workDate: toVNDateString(newCheckIn),
        checkInAt: newCheckIn,
        checkOutAt: newCheckOut,
        durationMinutes,
        earnedAmount,
        status: 'ADJUSTED',
        note: note !== undefined ? note : existing.note,
      },
    });

    res.json({ message: 'Đã cập nhật phiên chấm công', session: updated });
  } catch (err) {
    if (err.message.includes('check-out')) {
      return res.status(400).json({ message: err.message });
    }
    next(err);
  }
});

module.exports = router;
