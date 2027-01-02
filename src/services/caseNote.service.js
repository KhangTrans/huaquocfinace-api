const attendanceModel = require('../models/attendance.model');
const caseNoteModel = require('../models/caseNote.model');
const { toVNDateString } = require('../utils/time');
const { saveCasePhotoDataUrl } = require('../utils/photo');
const AppError = require('../utils/appError');

function isRemoteOrStoredUrl(val) {
  return (
    typeof val === 'string' &&
    (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/uploads/'))
  );
}

const caseNoteService = {
  async listCaseNotes(user, { date, status, collected, employeeId }) {
    const where = {};
    let openSession = null;

    if (user.role === 'EMPLOYEE') {
      if (!user.employee) {
        throw new AppError(400, 'Tài khoản chưa gắn hồ sơ nhân viên');
      }
      where.employeeId = user.employee.id;
      openSession = await attendanceModel.findOpenByEmployee(user.employee.id);
    } else if (employeeId) {
      where.employeeId = String(employeeId);
    }

    if (date && /^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      where.workDate = String(date);
    }

    if (status === 'PENDING' || status === 'APPROVED') {
      where.status = status;
    }

    if (collected === 'true') where.isCollected = true;
    else if (collected === 'false') where.isCollected = false;

    const summaryWhere = {};
    if (where.employeeId) summaryWhere.employeeId = where.employeeId;
    if (where.workDate) summaryWhere.workDate = where.workDate;

    const [notes, allInScope] = await Promise.all([
      caseNoteModel.findMany(where, {
        include: { employee: { select: { id: true, fullName: true } } },
        orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
      }),
      caseNoteModel.findMany(summaryWhere, {
        select: { status: true, isCollected: true, collectedAmount: true },
      }),
    ]);

    const summary = {
      total: allInScope.length,
      pendingCount: allInScope.filter((n) => n.status === 'PENDING').length,
      approvedCount: allInScope.filter((n) => n.status === 'APPROVED' && !n.isCollected).length,
      collectedCount: allInScope.filter((n) => n.status === 'APPROVED' && n.isCollected).length,
      totalCollectedAmount: allInScope.reduce(
        (sum, n) => sum + (n.status === 'APPROVED' && n.isCollected ? n.collectedAmount || 0 : 0),
        0
      ),
    };

    return {
      notes,
      summary,
      canNote: user.role === 'MANAGER' ? true : Boolean(openSession),
      openSession,
    };
  },

  async createCaseNote(employee, body) {
    const openSession = await attendanceModel.findOpenByEmployee(employee.id);
    if (!openSession) {
      throw new AppError(
        403,
        'Bạn đang ngoài phiên làm việc. Vui lòng Check-in trước khi note hồ sơ.',
        { code: 'CHECKIN_REQUIRED' }
      );
    }

    const {
      customerName,
      customerPhone,
      content,
      status = 'PENDING',
      isCollected = false,
      collectedAmount,
      proofPhotos = [],
      billPhoto = null,
    } = body || {};

    if (!customerName || !String(customerName).trim()) {
      throw new AppError(400, 'Vui lòng nhập tên khách hàng / tên hồ sơ');
    }
    if (!content || !String(content).trim()) {
      throw new AppError(400, 'Vui lòng nhập nội dung ghi chú hồ sơ');
    }

    const normalizedStatus = status === 'APPROVED' ? 'APPROVED' : 'PENDING';
    const normalizedCollected = normalizedStatus === 'APPROVED' ? Boolean(isCollected) : false;

    const rawProofs = Array.isArray(proofPhotos) ? proofPhotos.filter(Boolean) : [];
    if (rawProofs.length === 0) {
      throw new AppError(400, 'Vui lòng chụp ít nhất 1 hình ảnh minh chứng cho hồ sơ');
    }
    if (rawProofs.length > 5) {
      throw new AppError(400, 'Tối đa 5 ảnh minh chứng cho mỗi hồ sơ');
    }

    const parsedAmount =
      normalizedCollected &&
      collectedAmount !== undefined &&
      collectedAmount !== '' &&
      collectedAmount !== null
        ? Math.max(0, Math.round(Number(collectedAmount) || 0))
        : null;

    if (normalizedStatus === 'APPROVED' && normalizedCollected) {
      if (!parsedAmount || parsedAmount <= 0) {
        throw new AppError(400, 'Hồ sơ đã thu tiền bắt buộc phải nhập số tiền thu lớn hơn 0');
      }
      if (!billPhoto) {
        throw new AppError(
          400,
          'Hồ sơ đã thu tiền bắt buộc phải có ảnh bill chuyển khoản'
        );
      }
    }

    let uploadedProofs;
    let uploadedBill = null;
    try {
      uploadedProofs = await Promise.all(
        rawProofs.map((img) => saveCasePhotoDataUrl(img, employee.id, 'proofs'))
      );
      if (normalizedCollected && billPhoto) {
        uploadedBill = await saveCasePhotoDataUrl(billPhoto, employee.id, 'bills');
      }
    } catch (uploadErr) {
      throw new AppError(400, uploadErr.message);
    }

    const created = await caseNoteModel.create(
      {
        employeeId: employee.id,
        attendanceSessionId: openSession.id,
        workDate: toVNDateString(new Date()),
        customerName: String(customerName).trim(),
        customerPhone: customerPhone ? String(customerPhone).trim() : null,
        content: String(content).trim(),
        status: normalizedStatus,
        isCollected: normalizedCollected,
        collectedAmount: parsedAmount,
        proofPhotos: uploadedProofs,
        billPhoto: uploadedBill,
      },
      { employee: { select: { id: true, fullName: true } } }
    );

    return { message: 'Đã lưu ghi chú hồ sơ thành công', note: created };
  },

  async updateCaseNote(user, id, body) {
    const existing = await caseNoteModel.findById(id);
    if (!existing) {
      throw new AppError(404, 'Không tìm thấy hồ sơ');
    }

    let actorEmployeeId = existing.employeeId;
    if (user.role === 'EMPLOYEE') {
      if (!user.employee || existing.employeeId !== user.employee.id) {
        throw new AppError(403, 'Bạn không có quyền chỉnh sửa hồ sơ này');
      }
      const openSession = await attendanceModel.findOpenByEmployee(user.employee.id);
      if (!openSession) {
        throw new AppError(
          403,
          'Bạn đang ngoài phiên làm việc. Vui lòng Check-in trước khi cập nhật hồ sơ.',
          { code: 'CHECKIN_REQUIRED' }
        );
      }
      actorEmployeeId = user.employee.id;
    }

    const {
      customerName,
      customerPhone,
      content,
      status,
      isCollected,
      collectedAmount,
      proofPhotos,
      billPhoto,
    } = body || {};

    const nextStatus =
      status === 'APPROVED' || status === 'PENDING' ? status : existing.status;
    const nextCollected =
      nextStatus === 'APPROVED'
        ? isCollected !== undefined
          ? Boolean(isCollected)
          : existing.isCollected
        : false;

    let nextProofs = existing.proofPhotos;
    if (Array.isArray(proofPhotos)) {
      const cleaned = proofPhotos.filter(Boolean);
      if (cleaned.length === 0) {
        throw new AppError(400, 'Hồ sơ phải có ít nhất 1 ảnh minh chứng');
      }
      if (cleaned.length > 5) {
        throw new AppError(400, 'Tối đa 5 ảnh minh chứng cho mỗi hồ sơ');
      }
      try {
        nextProofs = await Promise.all(
          cleaned.map((item) =>
            isRemoteOrStoredUrl(item)
              ? Promise.resolve(item)
              : saveCasePhotoDataUrl(item, actorEmployeeId, 'proofs')
          )
        );
      } catch (uploadErr) {
        throw new AppError(400, uploadErr.message);
      }
    }

    let nextBill = nextCollected ? existing.billPhoto : null;
    if (nextCollected && billPhoto !== undefined) {
      if (!billPhoto) {
        nextBill = null;
      } else if (isRemoteOrStoredUrl(billPhoto)) {
        nextBill = billPhoto;
      } else {
        try {
          nextBill = await saveCasePhotoDataUrl(billPhoto, actorEmployeeId, 'bills');
        } catch (uploadErr) {
          throw new AppError(400, uploadErr.message);
        }
      }
    }

    let nextAmount = nextCollected ? existing.collectedAmount : null;
    if (nextCollected && collectedAmount !== undefined) {
      nextAmount =
        collectedAmount === '' || collectedAmount === null
          ? null
          : Math.max(0, Math.round(Number(collectedAmount) || 0));
    }

    if (nextStatus === 'APPROVED' && nextCollected) {
      if (!nextAmount || nextAmount <= 0) {
        throw new AppError(400, 'Hồ sơ đã thu tiền bắt buộc phải nhập số tiền thu lớn hơn 0');
      }
      if (!nextBill) {
        throw new AppError(
          400,
          'Hồ sơ đã thu tiền bắt buộc phải có ảnh bill chuyển khoản'
        );
      }
    }

    const updated = await caseNoteModel.updateById(
      id,
      {
        ...(customerName !== undefined && String(customerName).trim()
          ? { customerName: String(customerName).trim() }
          : {}),
        ...(customerPhone !== undefined
          ? { customerPhone: customerPhone ? String(customerPhone).trim() : null }
          : {}),
        ...(content !== undefined && String(content).trim()
          ? { content: String(content).trim() }
          : {}),
        status: nextStatus,
        isCollected: nextCollected,
        collectedAmount: nextAmount,
        proofPhotos: nextProofs,
        billPhoto: nextBill,
      },
      { employee: { select: { id: true, fullName: true } } }
    );

    return { message: 'Cập nhật hồ sơ thành công', note: updated };
  },

  async deleteCaseNote(user, id) {
    const existing = await caseNoteModel.findById(id);
    if (!existing) {
      throw new AppError(404, 'Không tìm thấy hồ sơ');
    }

    if (user.role === 'EMPLOYEE') {
      if (!user.employee || existing.employeeId !== user.employee.id) {
        throw new AppError(403, 'Bạn không có quyền xóa hồ sơ này');
      }
      const openSession = await attendanceModel.findOpenByEmployee(user.employee.id);
      if (!openSession) {
        throw new AppError(
          403,
          'Bạn đang ngoài phiên làm việc. Vui lòng Check-in trước khi thao tác.',
          { code: 'CHECKIN_REQUIRED' }
        );
      }
    }

    await caseNoteModel.deleteById(id);
    return { message: 'Đã xóa hồ sơ thành công' };
  },
};

module.exports = caseNoteService;
