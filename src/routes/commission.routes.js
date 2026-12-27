const express = require('express');
const prisma = require('../config/prisma');
const { requireAuth, requireManager } = require('../middleware/auth');
const { toVNDateString } = require('../utils/time');

const router = express.Router();

router.use(requireAuth);

// Danh sách hoa hồng
router.get('/', async (req, res, next) => {
  try {
    const { employeeId, from, to, unpaidOnly } = req.query;
    const where = { status: 'APPROVED' };

    if (req.user.role === 'EMPLOYEE') {
      where.employeeId = req.user.employee.id;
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

    const commissions = await prisma.commission.findMany({
      where,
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

    res.json({ commissions, summary: { totalAmount, unpaidAmount } });
  } catch (err) {
    next(err);
  }
});

// Quản lý thêm hoa hồng riêng cho nhân viên
router.post('/', requireManager, async (req, res, next) => {
  try {
    const { employeeId, earnedDate, amount, description } = req.body;
    if (!employeeId || !amount || !description) {
      return res.status(400).json({ message: 'Vui lòng nhập nhân viên, số tiền và lý do hoa hồng' });
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ message: 'Số tiền hoa hồng phải lớn hơn 0' });
    }

    const commission = await prisma.commission.create({
      data: {
        employeeId,
        earnedDate: earnedDate || toVNDateString(new Date()),
        amount: Math.round(numericAmount),
        description: description.trim(),
        status: 'APPROVED',
        createdById: req.user.id,
      },
      include: { employee: { select: { id: true, fullName: true } } },
    });

    res.status(201).json({ message: 'Đã thêm hoa hồng', commission });
  } catch (err) {
    next(err);
  }
});

// Quản lý xóa hoa hồng (chỉ xóa được khi chưa thanh toán)
router.delete('/:id', requireManager, async (req, res, next) => {
  try {
    const existing = await prisma.commission.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy khoản hoa hồng' });
    }
    if (existing.payoutId) {
      return res.status(400).json({ message: 'Khoản hoa hồng này đã thanh toán, không thể xóa' });
    }

    await prisma.commission.delete({ where: { id: req.params.id } });
    res.json({ message: 'Đã xóa khoản hoa hồng' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
