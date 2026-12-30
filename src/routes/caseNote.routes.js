const express = require('express');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { toVNDateString } = require('../utils/time');
const { saveCasePhotoDataUrl } = require('../utils/photo');

const router = express.Router();

router.use(requireAuth);

async function getActiveSession(employeeId) {
  if (!employeeId) return null;
  return prisma.attendanceSession.findFirst({
    where: { employeeId, status: 'OPEN' },
    orderBy: { checkInAt: 'desc' },
  });
}

function isRemoteOrStoredUrl(val) {
  return typeof val === 'string' && (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/uploads/'));
}

// Danh sách hồ sơ note theo ngày / trạng thái / nhân viên
router.get('/', async (req, res, next) => {
  try {
    const { date, status, collected, employeeId } = req.query;
    const where = {};

    let openSession = null;
    if (req.user.role === 'EMPLOYEE') {
      if (!req.user.employee) {
        return res.status(400).json({ message: 'Tài khoản chưa gắn hồ sơ nhân viên' });
      }
      where.employeeId = req.user.employee.id;
      openSession = await getActiveSession(req.user.employee.id);
    } else if (employeeId) {
      where.employeeId = String(employeeId);
    }

    if (date && /^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      where.workDate = String(date);
    }

    if (status === 'PENDING' || status === 'APPROVED') {
      where.status = status;
    }

    if (collected === 'true') {
      where.isCollected = true;
    } else if (collected === 'false') {
      where.isCollected = false;
    }

    const notes = await prisma.caseNote.findMany({
      where,
      include: {
        employee: { select: { id: true, fullName: true } },
      },
      orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
    });

    // Thống kê nhanh cho bộ lọc ngày + nhân viên (không bị thu hẹp bởi filter status/collected)
    const summaryWhere = {};
    if (where.employeeId) summaryWhere.employeeId = where.employeeId;
    if (where.workDate) summaryWhere.workDate = where.workDate;

    const allInScope = await prisma.caseNote.findMany({
      where: summaryWhere,
      select: { status: true, isCollected: true, collectedAmount: true },
    });

    const summary = {
      total: allInScope.length,
      pendingCount: allInScope.filter((n) => n.status === 'PENDING').length,
      approvedCount: allInScope.filter((n) => n.status === 'APPROVED').length,
      collectedCount: allInScope.filter((n) => n.status === 'APPROVED' && n.isCollected).length,
      totalCollectedAmount: allInScope.reduce(
        (sum, n) => sum + (n.status === 'APPROVED' && n.isCollected ? n.collectedAmount || 0 : 0),
        0
      ),
    };

    res.json({
      notes,
      summary,
      canNote: req.user.role === 'MANAGER' ? true : Boolean(openSession),
      openSession,
    });
  } catch (err) {
    next(err);
  }
});

// Nhân viên tạo note hồ sơ mới (BẮT BUỘC đang trong phiên Check-in)
router.post('/', async (req, res, next) => {
  try {
    const employee = req.user.employee;
    if (!employee) {
      return res.status(403).json({ message: 'Chỉ tài khoản nhân viên mới được tạo note hồ sơ' });
    }

    const openSession = await getActiveSession(employee.id);
    if (!openSession) {
      return res.status(403).json({
        code: 'CHECKIN_REQUIRED',
        message: 'Bạn đang ngoài phiên làm việc. Vui lòng Check-in trước khi note hồ sơ.',
      });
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
    } = req.body || {};

    if (!customerName || !String(customerName).trim()) {
      return res.status(400).json({ message: 'Vui lòng nhập tên khách hàng / tên hồ sơ' });
    }
    if (!content || !String(content).trim()) {
      return res.status(400).json({ message: 'Vui lòng nhập nội dung ghi chú hồ sơ' });
    }

    const normalizedStatus = status === 'APPROVED' ? 'APPROVED' : 'PENDING';
    const normalizedCollected = normalizedStatus === 'APPROVED' ? Boolean(isCollected) : false;

    const rawProofs = Array.isArray(proofPhotos) ? proofPhotos.filter(Boolean) : [];
    if (rawProofs.length === 0) {
      return res.status(400).json({
        message: 'Vui lòng chụp ít nhất 1 hình ảnh minh chứng cho hồ sơ',
      });
    }
    if (rawProofs.length > 5) {
      return res.status(400).json({ message: 'Tối đa 5 ảnh minh chứng cho mỗi hồ sơ' });
    }

    if (normalizedStatus === 'APPROVED' && normalizedCollected && !billPhoto) {
      return res.status(400).json({
        message: 'Hồ sơ đã duyệt và đã thu tiền khách bắt buộc phải chụp ảnh bill thu tiền',
      });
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
      return res.status(400).json({ message: uploadErr.message });
    }

    const parsedAmount =
      normalizedCollected && collectedAmount !== undefined && collectedAmount !== '' && collectedAmount !== null
        ? Math.max(0, Math.round(Number(collectedAmount) || 0))
        : null;

    const created = await prisma.caseNote.create({
      data: {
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
      include: {
        employee: { select: { id: true, fullName: true } },
      },
    });

    res.status(201).json({
      message: 'Đã lưu ghi chú hồ sơ thành công',
      note: created,
    });
  } catch (err) {
    next(err);
  }
});

// Cập nhật hồ sơ (chuyển Chờ duyệt -> Đã duyệt, đánh dấu Đã thu tiền + chụp bill, bổ sung ảnh minh chứng)
router.patch('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const existing = await prisma.caseNote.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ' });
    }

    let actorEmployeeId = existing.employeeId;
    if (req.user.role === 'EMPLOYEE') {
      if (!req.user.employee || existing.employeeId !== req.user.employee.id) {
        return res.status(403).json({ message: 'Bạn không có quyền chỉnh sửa hồ sơ này' });
      }
      const openSession = await getActiveSession(req.user.employee.id);
      if (!openSession) {
        return res.status(403).json({
          code: 'CHECKIN_REQUIRED',
          message: 'Bạn đang ngoài phiên làm việc. Vui lòng Check-in trước khi cập nhật hồ sơ.',
        });
      }
      actorEmployeeId = req.user.employee.id;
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
    } = req.body || {};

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
        return res.status(400).json({ message: 'Hồ sơ phải có ít nhất 1 ảnh minh chứng' });
      }
      if (cleaned.length > 5) {
        return res.status(400).json({ message: 'Tối đa 5 ảnh minh chứng cho mỗi hồ sơ' });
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
        return res.status(400).json({ message: uploadErr.message });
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
          return res.status(400).json({ message: uploadErr.message });
        }
      }
    }

    if (nextStatus === 'APPROVED' && nextCollected && !nextBill) {
      return res.status(400).json({
        message: 'Hồ sơ đã duyệt và đã thu tiền khách bắt buộc phải có ảnh bill thu tiền',
      });
    }

    let nextAmount = nextCollected ? existing.collectedAmount : null;
    if (nextCollected && collectedAmount !== undefined) {
      nextAmount =
        collectedAmount === '' || collectedAmount === null
          ? null
          : Math.max(0, Math.round(Number(collectedAmount) || 0));
    }

    const updated = await prisma.caseNote.update({
      where: { id },
      data: {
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
      include: {
        employee: { select: { id: true, fullName: true } },
      },
    });

    res.json({
      message: 'Cập nhật hồ sơ thành công',
      note: updated,
    });
  } catch (err) {
    next(err);
  }
});

// Xóa hồ sơ (Quản lý xóa tự do; Nhân viên chỉ xóa hồ sơ của mình khi đang trong phiên Check-in)
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const existing = await prisma.caseNote.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ' });
    }

    if (req.user.role === 'EMPLOYEE') {
      if (!req.user.employee || existing.employeeId !== req.user.employee.id) {
        return res.status(403).json({ message: 'Bạn không có quyền xóa hồ sơ này' });
      }
      const openSession = await getActiveSession(req.user.employee.id);
      if (!openSession) {
        return res.status(403).json({
          code: 'CHECKIN_REQUIRED',
          message: 'Bạn đang ngoài phiên làm việc. Vui lòng Check-in trước khi thao tác.',
        });
      }
    }

    await prisma.caseNote.delete({ where: { id } });
    res.json({ message: 'Đã xóa hồ sơ thành công' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
