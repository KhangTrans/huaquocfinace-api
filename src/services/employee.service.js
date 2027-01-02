const bcrypt = require('bcryptjs');
const userModel = require('../models/user.model');
const employeeModel = require('../models/employee.model');
const attendanceModel = require('../models/attendance.model');
const commissionModel = require('../models/commission.model');
const payoutModel = require('../models/payout.model');
const caseNoteModel = require('../models/caseNote.model');
const { saveAvatarDataUrl } = require('../utils/photo');
const AppError = require('../utils/appError');

const employeeService = {
  async listEmployees() {
    const employees = await employeeModel.findAllWithUnpaidData();

    const data = employees.map((emp) => {
      const openSession = emp.attendanceSessions.find((s) => s.status === 'OPEN') || null;
      const unpaidSessions = emp.attendanceSessions.filter((s) => s.status !== 'OPEN');
      const unpaidMinutes = unpaidSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      const unpaidHourlyPay = unpaidSessions.reduce((sum, s) => sum + s.earnedAmount, 0);
      const unpaidCommission = emp.commissions.reduce((sum, c) => sum + c.amount, 0);

      return {
        id: emp.id,
        fullName: emp.fullName,
        avatar: emp.avatar,
        email: emp.email,
        phone: emp.phone,
        hourlyRate: emp.hourlyRate,
        defaultPayoutCycle: emp.defaultPayoutCycle,
        bankCode: emp.bankCode,
        bankAccountNumber: emp.bankAccountNumber,
        bankAccountName: emp.bankAccountName,
        username: emp.user.username,
        role: emp.user.role,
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

    return { employees: data };
  },

  async getEmployeeDetail(id) {
    const emp = await employeeModel.findByIdWithUser(id);
    if (!emp) {
      throw new AppError(404, 'Không tìm thấy nhân viên');
    }

    const [
      allSessions,
      allCommissions,
      allPayouts,
      recentCaseNotes,
      allCaseNoteMeta,
    ] = await Promise.all([
      attendanceModel.findMany(
        { employeeId: id },
        { orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }] }
      ),
      commissionModel.findMany(
        { employeeId: id, status: 'APPROVED' },
        { orderBy: [{ earnedDate: 'desc' }, { createdAt: 'desc' }] }
      ),
      payoutModel.findMany(
        { employeeId: id },
        {
          include: {
            paidBy: { select: { id: true, username: true } },
            _count: { select: { attendanceSessions: true, commissions: true } },
          },
          orderBy: { createdAt: 'desc' },
        }
      ),
      caseNoteModel.findMany(
        { employeeId: id },
        { orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }], take: 15 }
      ),
      caseNoteModel.findMany(
        { employeeId: id },
        { select: { status: true, isCollected: true, collectedAmount: true } }
      ),
    ]);

    const openSession = allSessions.find((s) => s.status === 'OPEN') || null;
    const completedSessions = allSessions.filter((s) => s.status !== 'OPEN');
    const unpaidSessions = completedSessions.filter((s) => !s.payoutId);
    const unpaidCommissions = allCommissions.filter((c) => !c.payoutId);

    const unpaidMinutes = unpaidSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
    const unpaidHourlyPay = unpaidSessions.reduce((sum, s) => sum + s.earnedAmount, 0);
    const unpaidCommission = unpaidCommissions.reduce((sum, c) => sum + c.amount, 0);

    const lifetimeMinutes = completedSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
    const lifetimeHourlyPay = completedSessions.reduce((sum, s) => sum + s.earnedAmount, 0);
    const lifetimeCommission = allCommissions.reduce((sum, c) => sum + c.amount, 0);
    const lifetimePaid = allPayouts.reduce((sum, p) => sum + p.finalAmount, 0);

    const caseNotesSummary = {
      total: allCaseNoteMeta.length,
      pending: allCaseNoteMeta.filter((n) => n.status === 'PENDING').length,
      approved: allCaseNoteMeta.filter((n) => n.status === 'APPROVED').length,
      collected: allCaseNoteMeta.filter((n) => n.status === 'APPROVED' && n.isCollected).length,
      collectedAmount: allCaseNoteMeta.reduce(
        (sum, n) => sum + (n.status === 'APPROVED' && n.isCollected ? n.collectedAmount || 0 : 0),
        0
      ),
    };

    return {
      employee: {
        id: emp.id,
        fullName: emp.fullName,
        avatar: emp.avatar,
        email: emp.email,
        phone: emp.phone,
        hourlyRate: emp.hourlyRate,
        defaultPayoutCycle: emp.defaultPayoutCycle,
        bankCode: emp.bankCode,
        bankAccountNumber: emp.bankAccountNumber,
        bankAccountName: emp.bankAccountName,
        username: emp.user.username,
        role: emp.user.role,
        isActive: emp.user.isActive,
        createdAt: emp.createdAt,
        isCheckedIn: Boolean(openSession),
        openSession,
      },
      metrics: {
        unpaidMinutes,
        unpaidHourlyPay,
        unpaidCommission,
        unpaidTotal: unpaidHourlyPay + unpaidCommission,
        lifetimeMinutes,
        lifetimeHourlyPay,
        lifetimeCommission,
        lifetimeTotal: lifetimeHourlyPay + lifetimeCommission,
        lifetimePaid,
        totalSessions: completedSessions.length,
        totalCommissions: allCommissions.length,
        totalPayouts: allPayouts.length,
        caseNotesSummary,
      },
      recentSessions: allSessions.slice(0, 20),
      recentCommissions: allCommissions.slice(0, 20),
      recentPayouts: allPayouts.slice(0, 15),
      recentCaseNotes,
    };
  },

  async createEmployee({
    username,
    password,
    fullName,
    avatar,
    email,
    phone,
    hourlyRate = 50000,
    defaultPayoutCycle = 'WEEKLY',
    role = 'EMPLOYEE',
  }) {
    if (!username || !password || !fullName) {
      throw new AppError(400, 'Vui lòng nhập đầy đủ tên, tài khoản và mật khẩu');
    }
    if (password.length < 6) {
      throw new AppError(400, 'Mật khẩu phải từ 6 ký tự trở lên');
    }

    const existing = await userModel.findByUsernameWithEmployee(username.trim());
    if (existing) {
      throw new AppError(409, 'Tên đăng nhập đã tồn tại');
    }

    let avatarUrl = null;
    if (avatar && typeof avatar === 'string' && avatar.startsWith('data:image/')) {
      try {
        avatarUrl = await saveAvatarDataUrl(avatar, username.trim());
      } catch (uploadErr) {
        throw new AppError(400, uploadErr.message);
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await userModel.createEmployeeAccount({
      username: username.trim(),
      passwordHash,
      role: role === 'LIVE_STAFF' ? 'LIVE_STAFF' : 'EMPLOYEE',
      employeeData: {
        fullName: fullName.trim(),
        avatar: avatarUrl,
        email: email ? email.trim() : null,
        phone: phone ? phone.trim() : null,
        hourlyRate: Number(hourlyRate) || 50000,
        defaultPayoutCycle: ['DAILY', 'WEEKLY', 'MONTHLY'].includes(defaultPayoutCycle)
          ? defaultPayoutCycle
          : 'WEEKLY',
      },
    });

    return {
      message: 'Tạo nhân viên và cấp tài khoản thành công',
      employee: {
        ...created.employee,
        username: created.username,
        role: created.role,
        isActive: created.isActive,
      },
    };
  },

  async updateEmployee(
    id,
    { fullName, avatar, email, phone, hourlyRate, defaultPayoutCycle, role, isActive, newPassword }
  ) {
    const existing = await employeeModel.findById(id);
    if (!existing) {
      throw new AppError(404, 'Không tìm thấy nhân viên');
    }

    let nextAvatar;
    if (avatar !== undefined) {
      if (!avatar) {
        nextAvatar = null;
      } else if (typeof avatar === 'string' && avatar.startsWith('data:image/')) {
        try {
          nextAvatar = await saveAvatarDataUrl(avatar, id);
        } catch (uploadErr) {
          throw new AppError(400, uploadErr.message);
        }
      } else {
        nextAvatar = avatar;
      }
    }

    const userUpdate = {};
    if (typeof isActive === 'boolean') userUpdate.isActive = isActive;
    if (role === 'EMPLOYEE' || role === 'LIVE_STAFF') userUpdate.role = role;
    if (newPassword) {
      if (newPassword.length < 6) {
        throw new AppError(400, 'Mật khẩu mới phải từ 6 ký tự trở lên');
      }
      userUpdate.passwordHash = await bcrypt.hash(newPassword, 10);
    }

    const updated = await employeeModel.updateById(
      id,
      {
        ...(fullName ? { fullName: fullName.trim() } : {}),
        ...(nextAvatar !== undefined ? { avatar: nextAvatar } : {}),
        ...(email !== undefined ? { email: email ? email.trim() : null } : {}),
        ...(phone !== undefined ? { phone: phone ? phone.trim() : null } : {}),
        ...(hourlyRate !== undefined ? { hourlyRate: Number(hourlyRate) } : {}),
        ...(defaultPayoutCycle ? { defaultPayoutCycle } : {}),
        ...(Object.keys(userUpdate).length > 0 ? { user: { update: userUpdate } } : {}),
      },
      true
    );

    return {
      message: 'Cập nhật nhân viên thành công',
      employee: {
        ...updated,
        username: updated.user.username,
        role: updated.user.role,
        isActive: updated.user.isActive,
      },
    };
  },
};

module.exports = employeeService;
