const commissionModel = require('../models/commission.model');
const { toVNDateString } = require('../utils/time');
const AppError = require('../utils/appError');

const commissionService = {
  async listCommissions(user, { employeeId, from, to, unpaidOnly }) {
    const where = { status: 'APPROVED' };

    if (user.role === 'EMPLOYEE') {
      where.employeeId = user.employee.id;
    } else if (employeeId) {
      where.employeeId = employeeId;
    }

    if (from || to) {
      where.earnedDate = {};
      if (from) where.earnedDate.gte = from;
      if (to) where.earnedDate.lte = to;
    }

    if (unpaidOnly === 'true') {
      where.payoutId = null;
    }

    const commissions = await commissionModel.findMany(where, {
      include: {
        employee: { select: { id: true, fullName: true } },
        payout: { select: { id: true, payoutType: true, paidAt: true } },
      },
      orderBy: [{ earnedDate: 'desc' }, { createdAt: 'desc' }],
    });

    const totalAmount = commissions.reduce((sum, c) => sum + c.amount, 0);
    const unpaidAmount = commissions
      .filter((c) => !c.payoutId)
      .reduce((sum, c) => sum + c.amount, 0);

    return { commissions, summary: { totalAmount, unpaidAmount } };
  },

  async createCommission(user, { employeeId, earnedDate, amount, description }) {
    if (!employeeId || !amount || !description) {
      throw new AppError(400, 'Vui lòng nhập nhân viên, số tiền và lý do hoa hồng');
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      throw new AppError(400, 'Số tiền hoa hồng phải lớn hơn 0');
    }

    const commission = await commissionModel.create(
      {
        employeeId,
        earnedDate: earnedDate || toVNDateString(new Date()),
        amount: Math.round(numericAmount),
        description: description.trim(),
        status: 'APPROVED',
        createdById: user.id,
      },
      { employee: { select: { id: true, fullName: true } } }
    );

    return { message: 'Đã thêm hoa hồng', commission };
  },

  async deleteCommission(id) {
    const existing = await commissionModel.findById(id);
    if (!existing) {
      throw new AppError(404, 'Không tìm thấy khoản hoa hồng');
    }
    if (existing.payoutId) {
      throw new AppError(400, 'Khoản hoa hồng này đã thanh toán, không thể xóa');
    }

    await commissionModel.deleteById(id);
    return { message: 'Đã xóa khoản hoa hồng' };
  },
};

module.exports = commissionService;
