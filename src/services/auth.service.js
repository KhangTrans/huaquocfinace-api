const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const userModel = require('../models/user.model');
const employeeModel = require('../models/employee.model');
const { saveAvatarDataUrl } = require('../utils/photo');
const AppError = require('../utils/appError');

const authService = {
  async login({ username, password }) {
    if (!username || !password) {
      throw new AppError(400, 'Vui lòng nhập tài khoản và mật khẩu');
    }

    const user = await userModel.findByUsernameWithEmployee(username.trim());
    if (!user || !user.isActive) {
      throw new AppError(401, 'Sai tài khoản hoặc tài khoản đã bị khóa');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'Sai mật khẩu');
    }

    const token = jwt.sign(
      { userId: user.id, role: user.role },
      process.env.JWT_SECRET || 'dev-secret',
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    return {
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        employee: user.employee,
      },
    };
  },

  getProfile(user) {
    return {
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        employee: user.employee,
      },
    };
  },

  async changePassword(user, { currentPassword, newPassword }) {
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      throw new AppError(400, 'Mật khẩu mới phải từ 6 ký tự trở lên');
    }

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError(400, 'Mật khẩu hiện tại không đúng');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await userModel.updatePassword(user.id, passwordHash);

    return { message: 'Đổi mật khẩu thành công' };
  },

  async updateBankInfo(employee, { bankCode, bankAccountNumber, bankAccountName, email }) {
    if (!bankCode || !bankAccountNumber || !bankAccountName) {
      throw new AppError(
        400,
        'Vui lòng nhập đầy đủ ngân hàng, số tài khoản và tên chủ tài khoản'
      );
    }

    const cleanAccNo = String(bankAccountNumber).replace(/\s+/g, '');
    if (!/^[a-zA-Z0-9]{4,30}$/.test(cleanAccNo)) {
      throw new AppError(400, 'Số tài khoản không hợp lệ');
    }

    const cleanEmail = email ? String(email).trim() : null;
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new AppError(400, 'Địa chỉ email không hợp lệ');
    }

    const updated = await employeeModel.updateById(employee.id, {
      bankCode: String(bankCode).trim().toUpperCase(),
      bankAccountNumber: cleanAccNo,
      bankAccountName: String(bankAccountName).trim().toUpperCase(),
      ...(email !== undefined ? { email: cleanEmail } : {}),
    });

    return { message: 'Đã lưu tài khoản ngân hàng nhận lương', employee: updated };
  },

  async updateAvatar(employee, { avatar }) {
    if (!avatar) {
      throw new AppError(400, 'Vui lòng chọn ảnh đại diện');
    }

    let avatarUrl;
    try {
      avatarUrl = await saveAvatarDataUrl(avatar, employee.id);
    } catch (uploadErr) {
      throw new AppError(400, uploadErr.message);
    }

    const updated = await employeeModel.updateById(employee.id, { avatar: avatarUrl });
    return { message: 'Đã cập nhật ảnh đại diện', employee: updated };
  },

  async ensureDefaultManager() {
    try {
      const existing = await userModel.findFirstManager();
      if (!existing) {
        const passwordHash = await bcrypt.hash('admin123', 10);
        await userModel.createManager({ username: 'admin', passwordHash });
        console.log('Đã tự tạo tài khoản quản lý mặc định: admin / admin123');
      }
    } catch (err) {
      console.error('Không thể kiểm tra tài khoản quản lý mặc định:', err.message);
    }
  },
};

module.exports = authService;
