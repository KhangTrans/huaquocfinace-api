const express = require('express');
const prisma = require('../config/prisma');
const { requireAuth, requireManager } = require('../middleware/auth');
const { resolvePeriod } = require('../utils/time');
const { sendPayoutEmail } = require('../utils/mailer');

const router = express.Router();

router.use(requireAuth);

// Quản lý xem trước số tiền cần thanh toán theo Ngày (DAILY) hoặc Tháng (MONTHLY)
router.get('/preview', requireManager, async (req, res, next) => {
  try {
    const { employeeId, payoutType = 'DAILY', date, month } = req.query;
    if (!employeeId) {
      return res.status(400).json({ message: 'Thiếu employeeId' });
    }

    const { periodStart, periodEnd } = resolvePeriod(payoutType, date, month);

    const [employee, sessions, openSessionsCount, commissions] = await Promise.all([
      prisma.employee.findUnique({
        where: { id: employeeId },
        select: {
          id: true,
          fullName: true,
          bankCode: true,
          bankAccountNumber: true,
          bankAccountName: true,
        },
      }),
      prisma.attendanceSession.findMany({
        where: {
          employeeId,
          workDate: { gte: periodStart, lte: periodEnd },
          status: { in: ['COMPLETED', 'ADJUSTED'] },
          payoutId: null,
        },
        orderBy: [{ workDate: 'asc' }, { checkInAt: 'asc' }],
      }),
      prisma.attendanceSession.count({
        where: {
          employeeId,
          workDate: { gte: periodStart, lte: periodEnd },
          status: 'OPEN',
        },
      }),
      prisma.commission.findMany({
        where: {
          employeeId,
          earnedDate: { gte: periodStart, lte: periodEnd },
          status: 'APPROVED',
          payoutId: null,
        },
        orderBy: { earnedDate: 'asc' },
      }),
    ]);

    const totalMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);
    const totalHourlyPay = sessions.reduce((sum, s) => sum + s.earnedAmount, 0);
    const totalCommission = commissions.reduce((sum, c) => sum + c.amount, 0);

    res.json({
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
    });
  } catch (err) {
    next(err);
  }
});

// Quản lý chốt & xác nhận thanh toán (Transaction chống trả trùng)
router.post('/', requireManager, async (req, res, next) => {
  try {
    const { employeeId, payoutType = 'DAILY', date, month, adjustment = 0, note } = req.body;
    if (!employeeId) {
      return res.status(400).json({ message: 'Vui lòng chọn nhân viên' });
    }

    const { periodStart, periodEnd } = resolvePeriod(payoutType, date, month);
    const adj = Math.round(Number(adjustment) || 0);

    const result = await prisma.$transaction(async (tx) => {
      const sessions = await tx.attendanceSession.findMany({
        where: {
          employeeId,
          workDate: { gte: periodStart, lte: periodEnd },
          status: { in: ['COMPLETED', 'ADJUSTED'] },
          payoutId: null,
        },
      });

      const commissions = await tx.commission.findMany({
        where: {
          employeeId,
          earnedDate: { gte: periodStart, lte: periodEnd },
          status: 'APPROVED',
          payoutId: null,
        },
      });

      if (sessions.length === 0 && commissions.length === 0 && adj === 0) {
        throw new Error('EMPTY_PAYOUT');
      }

      const totalMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      const totalHourlyPay = sessions.reduce((sum, s) => sum + s.earnedAmount, 0);
      const totalCommission = commissions.reduce((sum, c) => sum + c.amount, 0);
      const finalAmount = totalHourlyPay + totalCommission + adj;

      const createdPayout = await tx.payout.create({
        data: {
          employeeId,
          payoutType: payoutType === 'DAILY' ? 'DAILY' : 'MONTHLY',
          periodStart,
          periodEnd,
          totalMinutes,
          totalHourlyPay,
          totalCommission,
          adjustment: adj,
          finalAmount,
          note: note ? note.trim() : null,
          status: 'PAID',
          paidAt: new Date(),
          paidById: req.user.id,
        },
        include: {
          employee: {
            select: {
              id: true,
              fullName: true,
              email: true,
              bankCode: true,
              bankAccountNumber: true,
            },
          },
        },
      });

      if (sessions.length > 0) {
        await tx.attendanceSession.updateMany({
          where: { id: { in: sessions.map((s) => s.id) }, payoutId: null },
          data: { payoutId: createdPayout.id },
        });
      }

      if (commissions.length > 0) {
        await tx.commission.updateMany({
          where: { id: { in: commissions.map((c) => c.id) }, payoutId: null },
          data: { payoutId: createdPayout.id },
        });
      }

      return {
        payout: createdPayout,
        sessionsCount: sessions.length,
        commissionsCount: commissions.length,
      };
    });

    const emailResult = await sendPayoutEmail({
      employee: result.payout.employee,
      payout: result.payout,
      sessionsCount: result.sessionsCount,
      commissionsCount: result.commissionsCount,
    });

    res.status(201).json({
      message: 'Thanh toán lương thành công',
      payout: result.payout,
      emailResult,
    });
  } catch (err) {
    if (err.message === 'EMPTY_PAYOUT') {
      return res.status(400).json({
        message: 'Không có phiên chấm công (đã check-out) hoặc hoa hồng chưa thanh toán trong kỳ này',
      });
    }
    next(err);
  }
});

// Lịch sử thanh toán
router.get('/', async (req, res, next) => {
  try {
    const { employeeId, payoutType } = req.query;
    const where = {};

    if (req.user.role === 'EMPLOYEE') {
      where.employeeId = req.user.employee.id;
    } else if (employeeId) {
      where.employeeId = employeeId;
    }

    if (payoutType) {
      where.payoutType = payoutType;
    }

    const payouts = await prisma.payout.findMany({
      where,
      include: {
        employee: { select: { id: true, fullName: true } },
        paidBy: { select: { id: true, username: true } },
        _count: { select: { attendanceSessions: true, commissions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ payouts });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
