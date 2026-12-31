const attendanceModel = require('../models/attendance.model');
const { toVNDateString, calculateSessionPay } = require('../utils/time');
const { saveSelfieDataUrl } = require('../utils/photo');
const { publishAttendanceEvent } = require('../config/redis');
const AppError = require('../utils/appError');

const attendanceService = {
  async getCurrentSession(employee) {
    if (!employee) return { openSession: null };
    const openSession = await attendanceModel.findOpenByEmployee(employee.id);
    return { openSession };
  },

  async checkIn(employee, { photo, note }) {
    const existingOpen = await attendanceModel.findOpenByEmployee(employee.id);
    if (existingOpen) {
      throw new AppError(
        400,
        'Bạn đang trong một phiên làm việc. Vui lòng Check-out trước khi Check-in lại.',
        { extra: { openSession: existingOpen } }
      );
    }

    if (!photo) {
      throw new AppError(400, 'Vui lòng chụp ảnh selfie trực tiếp để Check-in');
    }

    let checkInPhoto;
    try {
      checkInPhoto = await saveSelfieDataUrl(photo, employee.id, 'in');
    } catch (e) {
      throw new AppError(400, e.message);
    }

    const now = new Date();
    const workDate = toVNDateString(now);
    const session = await attendanceModel.create({
      employeeId: employee.id,
      workDate,
      checkInAt: now,
      hourlyRateSnapshot: employee.hourlyRate,
      status: 'OPEN',
      checkInPhoto,
      note: note || null,
    });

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

    return { message: 'Check-in thành công', session };
  },

  async checkOut(employee, { photo, note }) {
    const openSession = await attendanceModel.findOpenByEmployee(employee.id);
    if (!openSession) {
      throw new AppError(400, 'Bạn chưa Check-in nên không thể Check-out');
    }

    if (!photo) {
      throw new AppError(400, 'Vui lòng chụp ảnh selfie trực tiếp để Check-out');
    }

    let checkOutPhoto;
    try {
      checkOutPhoto = await saveSelfieDataUrl(photo, employee.id, 'out');
    } catch (e) {
      throw new AppError(400, e.message);
    }

    const now = new Date();
    const { durationMinutes, earnedAmount } = calculateSessionPay(
      openSession.checkInAt,
      now,
      openSession.hourlyRateSnapshot
    );

    const updated = await attendanceModel.updateById(openSession.id, {
      checkOutAt: now,
      durationMinutes,
      earnedAmount,
      status: 'COMPLETED',
      checkOutPhoto,
      note: note !== undefined ? note : openSession.note,
    });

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

    return { message: 'Check-out thành công', session: updated };
  },

  async listSessions(user, { employeeId, from, to, unpaidOnly }) {
    const where = {};

    if (user.role === 'EMPLOYEE') {
      where.employeeId = user.employee.id;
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

    const sessions = await attendanceModel.findMany(where, {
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

    return { sessions, summary };
  },

  async adjustSession(id, { checkInAt, checkOutAt, note }) {
    const existing = await attendanceModel.findById(id);
    if (!existing) {
      throw new AppError(404, 'Không tìm thấy phiên chấm công');
    }
    if (existing.payoutId) {
      throw new AppError(400, 'Phiên này đã được thanh toán lương, không thể sửa');
    }

    const newCheckIn = checkInAt ? new Date(checkInAt) : existing.checkInAt;
    const newCheckOut = checkOutAt ? new Date(checkOutAt) : existing.checkOutAt;

    if (!newCheckOut) {
      throw new AppError(400, 'Vui lòng cung cấp thời gian Check-out');
    }

    let pay;
    try {
      pay = calculateSessionPay(newCheckIn, newCheckOut, existing.hourlyRateSnapshot);
    } catch (e) {
      throw new AppError(400, e.message);
    }

    const updated = await attendanceModel.updateById(id, {
      workDate: toVNDateString(newCheckIn),
      checkInAt: newCheckIn,
      checkOutAt: newCheckOut,
      durationMinutes: pay.durationMinutes,
      earnedAmount: pay.earnedAmount,
      status: 'ADJUSTED',
      note: note !== undefined ? note : existing.note,
    });

    return { message: 'Đã cập nhật phiên chấm công', session: updated };
  },
};

module.exports = attendanceService;
