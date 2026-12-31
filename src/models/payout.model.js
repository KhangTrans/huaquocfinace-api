const prisma = require('../config/prisma');

const payoutModel = {
  findMany(where, options = {}) {
    return prisma.payout.findMany({
      where,
      ...options,
    });
  },

  /**
   * Transaction chốt & thanh toán lương chống trả trùng
   */
  createPayoutTransaction({ employeeId, payoutType, periodStart, periodEnd, adjustment, note, paidById }) {
    return prisma.$transaction(async (tx) => {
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

      if (sessions.length === 0 && commissions.length === 0 && adjustment === 0) {
        return null;
      }

      const totalMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      const totalHourlyPay = sessions.reduce((sum, s) => sum + s.earnedAmount, 0);
      const totalCommission = commissions.reduce((sum, c) => sum + c.amount, 0);
      const finalAmount = totalHourlyPay + totalCommission + adjustment;

      const createdPayout = await tx.payout.create({
        data: {
          employeeId,
          payoutType: payoutType === 'DAILY' ? 'DAILY' : 'MONTHLY',
          periodStart,
          periodEnd,
          totalMinutes,
          totalHourlyPay,
          totalCommission,
          adjustment,
          finalAmount,
          note: note ? note.trim() : null,
          status: 'PAID',
          paidAt: new Date(),
          paidById,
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
  },
};

module.exports = payoutModel;
