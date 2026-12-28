const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/login', async (req, res, next) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ message: 'Vui lòng nhập tài khoản và mật khẩu' });
    }

    const user = await prisma.user.findUnique({
      where: { username: username.trim() },
      include: { employee: true },
    });

    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'Sai tài khoản hoặc tài khoản đã bị khóa' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ message: 'Sai mật khẩu' });
    }

    const token = jwt.sign(
      { userId: user.id, role: user.role },
      process.env.JWT_SECRET || 'dev-secret',
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        employee: user.employee,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      username: req.user.username,
      role: req.user.role,
      employee: req.user.employee,
    },
  });
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'Mật khẩu mới phải từ 6 ký tự trở lên' });
    }

    const valid = await bcrypt.compare(currentPassword, req.user.passwordHash);
    if (!valid) {
      return res.status(400).json({ message: 'Mật khẩu hiện tại không đúng' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: req.user.id },
      data: { passwordHash },
    });

    res.json({ message: 'Đổi mật khẩu thành công' });
  } catch (err) {
    next(err);
  }
});

// Nhân viên tự cập nhật tài khoản ngân hàng nhận lương
router.patch('/bank-info', requireAuth, async (req, res, next) => {
  try {
    if (!req.user.employee) {
      return res.status(400).json({ message: 'Chỉ tài khoản nhân viên mới có thông tin nhận lương' });
    }

    const { bankCode, bankAccountNumber, bankAccountName, email } = req.body || {};
    if (!bankCode || !bankAccountNumber || !bankAccountName) {
      return res.status(400).json({
        message: 'Vui lòng nhập đầy đủ ngân hàng, số tài khoản và tên chủ tài khoản',
      });
    }

    const cleanAccNo = String(bankAccountNumber).replace(/\s+/g, '');
    if (!/^[a-zA-Z0-9]{4,30}$/.test(cleanAccNo)) {
      return res.status(400).json({ message: 'Số tài khoản không hợp lệ' });
    }

    const cleanEmail = email ? String(email).trim() : null;
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ message: 'Địa chỉ email không hợp lệ' });
    }

    const updated = await prisma.employee.update({
      where: { id: req.user.employee.id },
      data: {
        bankCode: String(bankCode).trim().toUpperCase(),
        bankAccountNumber: cleanAccNo,
        bankAccountName: String(bankAccountName).trim().toUpperCase(),
        ...(email !== undefined ? { email: cleanEmail } : {}),
      },
    });

    res.json({ message: 'Đã lưu tài khoản ngân hàng nhận lương', employee: updated });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
