const employeeModel = require('../models/employee.model');
const attendanceModel = require('../models/attendance.model');
const commissionModel = require('../models/commission.model');
const payoutModel = require('../models/payout.model');
const { resolvePeriod } = require('../utils/time');
const { sendPayoutEmail } = require('../utils/mailer');
const AppError = require('../utils/appError');

const payoutService = {
  async previewPayout({ employeeId, payoutType = 'DAILY', date, month }) {
    if (!employeeId) {
      throw new AppError(400, 'Thiếu employeeId');
    }

    const { periodStart, periodEnd } = resolvePeriod(payoutType, date, month);

    const [employee, sessions, openSessionsCount, commissions] = await Promise.all([
      employeeModel.findById(employeeId, {
        id: true,
        fullName: true,
        bankCode: true,
        bankAccountNumber: true,
        bankAccountName: true,
      }),
      attendanceModel.findMany(
        {
          employeeId,
          workDate: { gte: periodStart, lte: periodEnd },
          status: { in: ['COMPLETED', 'ADJUSTED'] },
          payoutId: null,
        },
        { orderBy: [{ workDate: 'asc' }, { checkInAt: 'asc' }] }
      ),
      attendanceModel.count({
        employeeId,
        workDate: { gte: periodStart, lte: periodEnd },
        status: 'OPEN',
      }),
      commissionModel.findMany(
        {
          employeeId,
          earnedDate: { gte: periodStart, lte: periodEnd },
          status: 'APPROVED',
          payoutId: null,
        },
        { orderBy: { earnedDate: 'asc' } }
      ),
    ]);

    const totalMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);
    const totalHourlyPay = sessions.reduce((sum, s) => sum + s.earnedAmount, 0);
    const totalCommission = commissions.reduce((sum, c) => sum + c.amount, 0);

    return {
      employee,
      payoutType,
      periodStart,
      periodEnd,
      openSessionsCount,
      sessions,
      commissions,
      totalMinutes,
      totalHourlyPay,
      totalCommission,
      finalAmount: totalHourlyPay + totalCommission,
    };
  },

  async createPayout(user, { employeeId, payoutType = 'DAILY', date, month, adjustment = 0, note }) {
    if (!employeeId) {
      throw new AppError(400, 'Vui lòng chọn nhân viên');
    }

    const { periodStart, periodEnd } = resolvePeriod(payoutType, date, month);
    const adj = Math.round(Number(adjustment) || 0);

    const result = await payoutModel.createPayoutTransaction({
      employeeId,
      payoutType,
      periodStart,
      periodEnd,
      adjustment: adj,
      note,
      paidById: user.id,
    });

    if (!result) {
      throw new AppError(
        400,
        'Không có phiên chấm công (đã check-out) hoặc hoa hồng chưa thanh toán trong kỳ này'
      );
    }

    const emailResult = await sendPayoutEmail({
      employee: result.payout.employee,
      payout: result.payout,
      sessionsCount: result.sessionsCount,
      commissionsCount: result.commissionsCount,
    });

    return {
      message: 'Thanh toán lương thành công',
      payout: result.payout,
      emailResult,
    };
  },

  async listPayouts(user, { employeeId, payoutType }) {
    const where = {};

    if (user.role === 'EMPLOYEE') {
      where.employeeId = user.employee.id;
    } else if (employeeId) {
      where.employeeId = employeeId;
    }

    if (payoutType) {
      where.payoutType = payoutType;
    }

    const payouts = await payoutModel.findMany(where, {
      include: {
        employee: { select: { id: true, fullName: true } },
        paidBy: { select: { id: true, username: true } },
        _count: { select: { attendanceSessions: true, commissions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return { payouts };
  },
};

module.exports = payoutService;
