const express = require('express');
const bcrypt = require('bcryptjs');
const prisma = require('../config/prisma');
const { requireAuth, requireManager } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth, requireManager);

// Danh sách nhân viên + trạng thái đang làm & công chưa thanh toán
router.get('/', async (req, res, next) => {
  try {
    const employees = await prisma.employee.findMany({
      include: {
        user: { select: { id: true, username: true, isActive: true, createdAt: true } },
        attendanceSessions: {
          where: { OR: [{ status: 'OPEN' }, { payoutId: null, status: { not: 'OPEN' } }] },
          select: { id: true, status: true, durationMinutes: true, earnedAmount: true, checkInAt: true },
        },
        commissions: {
          where: { payoutId: null, status: 'APPROVED' },
          select: { id: true, amount: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const data = employees.map((emp) => {
      const openSession = emp.attendanceSessions.find((s) => s.status === 'OPEN') || null;
      const unpaidSessions = emp.attendanceSessions.filter((s) => s.status !== 'OPEN');
      const unpaidMinutes = unpaidSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      const unpaidHourlyPay = unpaidSessions.reduce((sum, s) => sum + s.earnedAmount, 0);
      const unpaidCommission = emp.commissions.reduce((sum, c) => sum + c.amount, 0);

      return {
        id: emp.id,
        fullName: emp.fullName,
        email: emp.email,
        phone: emp.phone,
        hourlyRate: emp.hourlyRate,
        defaultPayoutCycle: emp.defaultPayoutCycle,
        bankCode: emp.bankCode,
        bankAccountNumber: emp.bankAccountNumber,
        bankAccountName: emp.bankAccountName,
        username: emp.user.username,
        isActive: emp.user.isActive,
        createdAt: emp.createdAt,
        isCheckedIn: Boolean(openSession),
        openSession,
        unpaidMinutes,
        unpaidHourlyPay,
        unpaidCommission,
        unpaidTotal: unpaidHourlyPay + unpaidCommission,
      };
    });

    res.json({ employees: data });
  } catch (err) {
    next(err);
  }
});

// Tạo nhân viên & cấp tài khoản
router.post('/', async (req, res, next) => {
  try {
    const {
      username,
      password,
      fullName,
      email,
      phone,
      hourlyRate = 50000,
      defaultPayoutCycle = 'MONTHLY',
    } = req.body;

    if (!username || !password || !fullName) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ tên, tài khoản và mật khẩu' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Mật khẩu phải từ 6 ký tự trở lên' });
    }

    const existing = await prisma.user.findUnique({ where: { username: username.trim() } });
    if (existing) {
      return res.status(409).json({ message: 'Tên đăng nhập đã tồn tại' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await prisma.user.create({
      data: {
        username: username.trim(),
        passwordHash,
        role: 'EMPLOYEE',
        isActive: true,
        employee: {
          create: {
            fullName: fullName.trim(),
            email: email ? email.trim() : null,
            phone: phone ? phone.trim() : null,
            hourlyRate: Number(hourlyRate) || 50000,
            defaultPayoutCycle: defaultPayoutCycle === 'DAILY' ? 'DAILY' : 'MONTHLY',
          },
        },
      },
      include: { employee: true },
    });

    res.status(201).json({
      message: 'Tạo nhân viên và cấp tài khoản thành công',
      employee: {
        ...created.employee,
        username: created.username,
        isActive: created.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Cập nhật thông tin nhân viên / khóa tài khoản / reset mật khẩu
router.patch('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { fullName, email, phone, hourlyRate, defaultPayoutCycle, isActive, newPassword } =
      req.body;

    const existing = await prisma.employee.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy nhân viên' });
    }

    const userUpdate = {};
    if (typeof isActive === 'boolean') userUpdate.isActive = isActive;
    if (newPassword) {
      if (newPassword.length < 6) {
        return res.status(400).json({ message: 'Mật khẩu mới phải từ 6 ký tự trở lên' });
      }
      userUpdate.passwordHash = await bcrypt.hash(newPassword, 10);
    }

    const updated = await prisma.employee.update({
      where: { id },
      data: {
        ...(fullName ? { fullName: fullName.trim() } : {}),
        ...(email !== undefined ? { email: email ? email.trim() : null } : {}),
        ...(phone !== undefined ? { phone: phone ? phone.trim() : null } : {}),
        ...(hourlyRate !== undefined ? { hourlyRate: Number(hourlyRate) } : {}),
        ...(defaultPayoutCycle ? { defaultPayoutCycle } : {}),
        ...(Object.keys(userUpdate).length > 0 ? { user: { update: userUpdate } } : {}),
      },
      include: { user: { select: { username: true, isActive: true } } },
    });

    res.json({
      message: 'Cập nhật nhân viên thành công',
      employee: {
        ...updated,
        username: updated.user.username,
        isActive: updated.user.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
