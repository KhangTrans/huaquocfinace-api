const liveShiftModel = require('../models/liveShift.model');
const employeeModel = require('../models/employee.model');
const { getWeekRange, toVNDateString } = require('../utils/time');
const AppError = require('../utils/appError');

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validateShiftInput({ workDate, startTime, endTime }) {
  if (!workDate || !DATE_RE.test(String(workDate))) {
    throw new AppError(400, 'Ngày xếp ca không hợp lệ (YYYY-MM-DD)');
  }
  if (!startTime || !TIME_RE.test(String(startTime))) {
    throw new AppError(400, 'Giờ bắt đầu không hợp lệ (HH:mm)');
  }
  if (!endTime || !TIME_RE.test(String(endTime))) {
    throw new AppError(400, 'Giờ kết thúc không hợp lệ (HH:mm)');
  }
  if (startTime === endTime) {
    throw new AppError(400, 'Giờ kết thúc phải khác giờ bắt đầu');
  }
}

const liveShiftService = {
  async listShifts(user, { date, from, to, employeeId }) {
    const where = {};

    if (user.role !== 'MANAGER') {
      if (!user.employee) {
        throw new AppError(400, 'Tài khoản chưa gắn hồ sơ nhân viên');
      }
      where.employeeId = user.employee.id;
    } else if (employeeId) {
      where.employeeId = String(employeeId);
    }

    let rangeStart = from;
    let rangeEnd = to;
    if (!rangeStart && !rangeEnd) {
      const week = getWeekRange(date || toVNDateString(new Date()));
      rangeStart = week.periodStart;
      rangeEnd = week.periodEnd;
    }

    if (rangeStart || rangeEnd) {
      where.workDate = {};
      if (rangeStart) where.workDate.gte = String(rangeStart);
      if (rangeEnd) where.workDate.lte = String(rangeEnd);
    }

    const shifts = await liveShiftModel.findMany(where, {
      include: {
        employee: {
          select: {
            id: true,
            fullName: true,
            avatar: true,
            user: { select: { username: true, role: true } },
          },
        },
      },
      orderBy: [{ workDate: 'asc' }, { startTime: 'asc' }, { createdAt: 'asc' }],
    });

    return {
      shifts,
      range: { start: rangeStart, end: rangeEnd },
    };
  },

  async createShift(user, { employeeId, workDate, startTime, endTime, shiftName, note }) {
    if (!employeeId) {
      throw new AppError(400, 'Vui lòng chọn nhân viên Live');
    }
    validateShiftInput({ workDate, startTime, endTime });

    const employee = await employeeModel.findById(employeeId);
    if (!employee) {
      throw new AppError(404, 'Không tìm thấy nhân viên');
    }

    const shift = await liveShiftModel.create({
      employeeId,
      workDate: String(workDate),
      startTime: String(startTime),
      endTime: String(endTime),
      shiftName: shiftName ? String(shiftName).trim() : null,
      note: note ? String(note).trim() : null,
      createdById: user.id,
    });

    return { message: 'Đã xếp ca Live thành công', shift };
  },

  async updateShift(id, { employeeId, workDate, startTime, endTime, shiftName, note }) {
    const existing = await liveShiftModel.findById(id);
    if (!existing) {
      throw new AppError(404, 'Không tìm thấy lịch ca');
    }

    const nextDate = workDate !== undefined ? String(workDate) : existing.workDate;
    const nextStart = startTime !== undefined ? String(startTime) : existing.startTime;
    const nextEnd = endTime !== undefined ? String(endTime) : existing.endTime;
    validateShiftInput({ workDate: nextDate, startTime: nextStart, endTime: nextEnd });

    const updated = await liveShiftModel.updateById(id, {
      ...(employeeId ? { employeeId } : {}),
      workDate: nextDate,
      startTime: nextStart,
      endTime: nextEnd,
      ...(shiftName !== undefined
        ? { shiftName: shiftName ? String(shiftName).trim() : null }
        : {}),
      ...(note !== undefined ? { note: note ? String(note).trim() : null } : {}),
    });

    return { message: 'Đã cập nhật lịch ca Live', shift: updated };
  },

  async deleteShift(id) {
    const existing = await liveShiftModel.findById(id);
    if (!existing) {
      throw new AppError(404, 'Không tìm thấy lịch ca');
    }
    await liveShiftModel.deleteById(id);
    return { message: 'Đã xóa lịch ca Live' };
  },
};

module.exports = liveShiftService;
