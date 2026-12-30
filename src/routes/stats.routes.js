const express = require('express');
const ExcelJS = require('exceljs');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { toVNDateString, VN_TZ } = require('../utils/time');

const router = express.Router();

router.use(requireAuth);

const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const WEEKDAY_FULL = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

function isValidYMD(str) {
  return typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
}

function parseYMD(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatYMD(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDM(ymd) {
  const [, m, d] = ymd.split('-');
  return `${d}/${m}`;
}

function formatDMY(ymd) {
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

function formatDurationVN(minutes) {
  const mins = Number(minutes) || 0;
  if (mins <= 0) return '0 phút';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} phút`;
  if (m === 0) return `${h} giờ`;
  return `${h} giờ ${m} phút`;
}

function formatTimeVN(date) {
  if (!date) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(date));
}

function formatDateTimeVN(date) {
  if (!date) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(date));
}

function addDays(ymd, delta) {
  const dt = parseYMD(ymd);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return formatYMD(dt);
}

function getMondayOfWeek(ymd) {
  const dt = parseYMD(ymd);
  const dow = dt.getUTCDay(); // 0=CN, 1=T2..6=T7
  const diff = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return formatYMD(dt);
}

function buildBuckets(period, anchorYMD) {
  const buckets = [];

  if (period === 'day') {
    for (let i = 13; i >= 0; i -= 1) {
      const ymd = addDays(anchorYMD, -i);
      const dow = parseYMD(ymd).getUTCDay();
      buckets.push({
        key: ymd,
        label: formatDM(ymd),
        subLabel: WEEKDAY_SHORT[dow],
        fullLabel: `${WEEKDAY_FULL[dow]}, ${formatDMY(ymd)}`,
        periodStart: ymd,
        periodEnd: ymd,
        hourlyPay: 0,
        commission: 0,
        totalSalary: 0,
        paidAmount: 0,
        unpaidAmount: 0,
        payoutDisbursed: 0,
        totalMinutes: 0,
        sessionsCount: 0,
        commissionsCount: 0,
      });
    }
    return buckets;
  }

  if (period === 'week') {
    const anchorMonday = getMondayOfWeek(anchorYMD);
    for (let i = 7; i >= 0; i -= 1) {
      const wStart = addDays(anchorMonday, -i * 7);
      const wEnd = addDays(wStart, 6);
      buckets.push({
        key: wStart,
        label: formatDM(wStart),
        subLabel: formatDM(wEnd),
        fullLabel: `Tuần ${formatDM(wStart)} – ${formatDMY(wEnd)}`,
        periodStart: wStart,
        periodEnd: wEnd,
        hourlyPay: 0,
        commission: 0,
        totalSalary: 0,
        paidAmount: 0,
        unpaidAmount: 0,
        payoutDisbursed: 0,
        totalMinutes: 0,
        sessionsCount: 0,
        commissionsCount: 0,
      });
    }
    return buckets;
  }

  const [anchorY, anchorM] = anchorYMD.split('-').map(Number);
  for (let i = 11; i >= 0; i -= 1) {
    const dt = new Date(Date.UTC(anchorY, anchorM - 1 - i, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const mm = String(m).padStart(2, '0');
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const dd = String(lastDay).padStart(2, '0');
    const key = `${y}-${mm}`;
    buckets.push({
      key,
      label: `T${m}`,
      subLabel: String(y),
      fullLabel: `Tháng ${m}/${y}`,
      periodStart: `${y}-${mm}-01`,
      periodEnd: `${y}-${mm}-${dd}`,
      hourlyPay: 0,
      commission: 0,
      totalSalary: 0,
      paidAmount: 0,
      unpaidAmount: 0,
      payoutDisbursed: 0,
      totalMinutes: 0,
      sessionsCount: 0,
      commissionsCount: 0,
    });
  }
  return buckets;
}

function getBucketKey(period, ymd) {
  if (period === 'day') return ymd;
  if (period === 'week') return getMondayOfWeek(ymd);
  return ymd.slice(0, 7);
}

async function computeSalaryStats(req) {
  const rawPeriod = String(req.query.period || 'day').toLowerCase();
  const period = ['day', 'week', 'month'].includes(rawPeriod) ? rawPeriod : 'day';
  const today = toVNDateString(new Date());
  const anchorDate = isValidYMD(req.query.anchorDate) ? req.query.anchorDate : today;

  let employeeFilterId = null;
  if (req.user.role === 'EMPLOYEE') {
    if (!req.user.employee) {
      const err = new Error('Tài khoản chưa gắn hồ sơ nhân viên');
      err.statusCode = 400;
      throw err;
    }
    employeeFilterId = req.user.employee.id;
  } else if (req.query.employeeId) {
    employeeFilterId = String(req.query.employeeId);
  }

  const buckets = buildBuckets(period, anchorDate);
  const bucketMap = new Map(buckets.map((b) => [b.key, b]));
  const rangeStart = buckets[0].periodStart;
  const rangeEnd = buckets[buckets.length - 1].periodEnd;

  const sessionWhere = {
    workDate: { gte: rangeStart, lte: rangeEnd },
    status: { in: ['COMPLETED', 'ADJUSTED'] },
  };
  const commissionWhere = {
    earnedDate: { gte: rangeStart, lte: rangeEnd },
    status: 'APPROVED',
  };
  const payoutWhere = {
    periodEnd: { gte: rangeStart, lte: rangeEnd },
    status: 'PAID',
  };

  if (employeeFilterId) {
    sessionWhere.employeeId = employeeFilterId;
    commissionWhere.employeeId = employeeFilterId;
    payoutWhere.employeeId = employeeFilterId;
  }

  const [sessions, commissions, payouts, targetEmployee] = await Promise.all([
    prisma.attendanceSession.findMany({
      where: sessionWhere,
      select: {
        id: true,
        employeeId: true,
        workDate: true,
        checkInAt: true,
        checkOutAt: true,
        durationMinutes: true,
        hourlyRateSnapshot: true,
        earnedAmount: true,
        note: true,
        payoutId: true,
        employee: {
          select: {
            id: true,
            fullName: true,
            bankCode: true,
            bankAccountNumber: true,
          },
        },
      },
      orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }],
    }),
    prisma.commission.findMany({
      where: commissionWhere,
      select: {
        id: true,
        employeeId: true,
        earnedDate: true,
        amount: true,
        description: true,
        payoutId: true,
        employee: {
          select: {
            id: true,
            fullName: true,
            bankCode: true,
            bankAccountNumber: true,
          },
        },
      },
      orderBy: [{ earnedDate: 'desc' }, { createdAt: 'desc' }],
    }),
    prisma.payout.findMany({
      where: payoutWhere,
      select: {
        id: true,
        employeeId: true,
        periodEnd: true,
        finalAmount: true,
      },
    }),
    employeeFilterId
      ? prisma.employee.findUnique({
          where: { id: employeeFilterId },
          select: { id: true, fullName: true },
        })
      : Promise.resolve(null),
  ]);

  const employeeMap = new Map();
  const ensureEmp = (emp) => {
    if (!emp) return null;
    if (!employeeMap.has(emp.id)) {
      employeeMap.set(emp.id, {
        employeeId: emp.id,
        fullName: emp.fullName,
        bankCode: emp.bankCode || '',
        bankAccountNumber: emp.bankAccountNumber || '',
        hourlyPay: 0,
        commission: 0,
        totalSalary: 0,
        paidAmount: 0,
        unpaidAmount: 0,
        totalMinutes: 0,
        sessionsCount: 0,
        commissionsCount: 0,
      });
    }
    return employeeMap.get(emp.id);
  };

  for (const s of sessions) {
    const key = getBucketKey(period, s.workDate);
    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.hourlyPay += s.earnedAmount;
      bucket.totalSalary += s.earnedAmount;
      bucket.totalMinutes += s.durationMinutes;
      bucket.sessionsCount += 1;
      if (s.payoutId) bucket.paidAmount += s.earnedAmount;
      else bucket.unpaidAmount += s.earnedAmount;
    }

    const empAgg = ensureEmp(s.employee);
    if (empAgg) {
      empAgg.hourlyPay += s.earnedAmount;
      empAgg.totalSalary += s.earnedAmount;
      empAgg.totalMinutes += s.durationMinutes;
      empAgg.sessionsCount += 1;
      if (s.payoutId) empAgg.paidAmount += s.earnedAmount;
      else empAgg.unpaidAmount += s.earnedAmount;
    }
  }

  for (const c of commissions) {
    const key = getBucketKey(period, c.earnedDate);
    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.commission += c.amount;
      bucket.totalSalary += c.amount;
      bucket.commissionsCount += 1;
      if (c.payoutId) bucket.paidAmount += c.amount;
      else bucket.unpaidAmount += c.amount;
    }

    const empAgg = ensureEmp(c.employee);
    if (empAgg) {
      empAgg.commission += c.amount;
      empAgg.totalSalary += c.amount;
      empAgg.commissionsCount += 1;
      if (c.payoutId) empAgg.paidAmount += c.amount;
      else empAgg.unpaidAmount += c.amount;
    }
  }

  for (const p of payouts) {
    const key = getBucketKey(period, p.periodEnd);
    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.payoutDisbursed += p.finalAmount;
    }
  }

  const totalHourlyPay = buckets.reduce((sum, b) => sum + b.hourlyPay, 0);
  const totalCommission = buckets.reduce((sum, b) => sum + b.commission, 0);
  const totalSalary = totalHourlyPay + totalCommission;
  const totalPaid = buckets.reduce((sum, b) => sum + b.paidAmount, 0);
  const totalUnpaid = buckets.reduce((sum, b) => sum + b.unpaidAmount, 0);
  const totalPayoutDisbursed = buckets.reduce((sum, b) => sum + b.payoutDisbursed, 0);
  const totalMinutes = buckets.reduce((sum, b) => sum + b.totalMinutes, 0);
  const totalSessions = buckets.reduce((sum, b) => sum + b.sessionsCount, 0);
  const totalCommissions = buckets.reduce((sum, b) => sum + b.commissionsCount, 0);

  const activeBuckets = buckets.filter((b) => b.totalSalary > 0);
  const averageSalary =
    activeBuckets.length > 0 ? Math.round(totalSalary / activeBuckets.length) : 0;

  let peakBucket = null;
  for (const b of buckets) {
    if (b.totalSalary > 0 && (!peakBucket || b.totalSalary > peakBucket.totalSalary)) {
      peakBucket = {
        key: b.key,
        label: b.fullLabel,
        totalSalary: b.totalSalary,
      };
    }
  }

  const currentBucket = buckets[buckets.length - 1];
  const previousBucket = buckets[buckets.length - 2];
  let growthPercent = null;
  if (previousBucket) {
    if (previousBucket.totalSalary > 0) {
      growthPercent = Math.round(
        ((currentBucket.totalSalary - previousBucket.totalSalary) /
          previousBucket.totalSalary) *
          100
      );
    } else if (currentBucket.totalSalary > 0) {
      growthPercent = 100;
    }
  }

  const byEmployee = Array.from(employeeMap.values()).sort(
    (a, b) => b.totalSalary - a.totalSalary
  );

  return {
    period,
    anchorDate,
    today,
    rangeStart,
    rangeEnd,
    rangeLabel: `${formatDMY(rangeStart)} – ${formatDMY(rangeEnd)}`,
    scopeLabel: targetEmployee ? targetEmployee.fullName : 'Tất cả nhân viên',
    summary: {
      totalSalary,
      totalHourlyPay,
      totalCommission,
      totalPaid,
      totalUnpaid,
      totalPayoutDisbursed,
      totalMinutes,
      totalSessions,
      totalCommissions,
      activeBucketsCount: activeBuckets.length,
      averageSalary,
      peakBucket,
      currentBucketSalary: currentBucket.totalSalary,
      currentBucketLabel: currentBucket.fullLabel,
      previousBucketSalary: previousBucket ? previousBucket.totalSalary : 0,
      growthPercent,
    },
    buckets,
    byEmployee,
    sessions,
    commissions,
  };
}

// GET /api/stats/salary?period=day|week|month&employeeId=...&anchorDate=YYYY-MM-DD
router.get('/salary', async (req, res, next) => {
  try {
    const result = await computeSalaryStats(req);
    res.json({
      period: result.period,
      anchorDate: result.anchorDate,
      today: result.today,
      rangeStart: result.rangeStart,
      rangeEnd: result.rangeEnd,
      rangeLabel: result.rangeLabel,
      summary: result.summary,
      buckets: result.buckets,
      byEmployee: req.user.role === 'MANAGER' ? result.byEmployee : [],
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    next(err);
  }
});

// Helper tạo style chuẩn Excel cho HQFince
const COLORS = {
  navy: 'FF0F172A',
  navyMid: 'FF1E293B',
  goldText: 'FFF3D57A',
  goldBg: 'FFFEF9E7',
  zebraBg: 'FFF8FAFC',
  white: 'FFFFFFFF',
  border: 'FFCBD5E1',
  greenText: 'FF047857',
  amberText: 'FFB45309',
  darkText: 'FF0F172A',
  mutedText: 'FF475569',
};

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: COLORS.border } },
  left: { style: 'thin', color: { argb: COLORS.border } },
  bottom: { style: 'thin', color: { argb: COLORS.border } },
  right: { style: 'thin', color: { argb: COLORS.border } },
};

const VND_FMT = '#,##0" ₫"';

function styleBanner(ws, colCount, title, subtitle) {
  const lastColLetter = ws.getColumn(colCount).letter;

  ws.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = ws.getCell('A1');
  titleCell.value = title;
  titleCell.font = { name: 'Arial', size: 15, bold: true, color: { argb: COLORS.goldText } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navy } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(1).height = 34;

  ws.mergeCells(`A2:${lastColLetter}2`);
  const subCell = ws.getCell('A2');
  subCell.value = subtitle;
  subCell.font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FFE2E8F0' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navyMid } };
  subCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(2).height = 22;

  ws.addRow([]);
  ws.getRow(3).height = 8;
}

function styleTableHeader(row) {
  row.height = 26;
  row.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.goldText } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navy } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = THIN_BORDER;
  });
}

function styleDataRow(row, isEven, alignments = {}) {
  row.height = 22;
  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    cell.font = { name: 'Arial', size: 10, color: { argb: COLORS.darkText } };
    if (isEven) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.zebraBg } };
    }
    cell.alignment = {
      vertical: 'middle',
      horizontal: alignments[colNumber] || 'left',
    };
    cell.border = THIN_BORDER;
  });
}

function styleTotalRow(row, alignments = {}) {
  row.height = 26;
  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    cell.font = { name: 'Arial', size: 10.5, bold: true, color: { argb: COLORS.darkText } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.goldBg } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: alignments[colNumber] || 'left',
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FFD4AF37' } },
      bottom: { style: 'double', color: { argb: COLORS.navy } },
      left: { style: 'thin', color: { argb: COLORS.border } },
      right: { style: 'thin', color: { argb: COLORS.border } },
    };
  });
}

// GET /api/stats/export-excel?period=day|week|month&employeeId=...&anchorDate=YYYY-MM-DD
router.get('/export-excel', async (req, res, next) => {
  try {
    const data = await computeSalaryStats(req);
    const periodVN =
      data.period === 'day'
        ? 'THEO NGÀY (14 NGÀY)'
        : data.period === 'week'
          ? 'THEO TUẦN (8 TUẦN)'
          : 'THEO THÁNG (12 THÁNG)';
    const exportedAt = formatDateTimeVN(new Date());
    const subtitle = `Khoảng thời gian: ${data.rangeLabel}  |  Phạm vi: ${data.scopeLabel}  |  Xuất lúc: ${exportedAt}`;

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Hứa Quốc Finance';
    wb.created = new Date();

    // =========================================================
    // SHEET 1: TỔNG HỢP THEO KỲ
    // =========================================================
    const ws1 = wb.addWorksheet('Tổng hợp theo kỳ', {
      views: [{ state: 'frozen', ySplit: 4 }],
    });
    ws1.columns = [
      { key: 'label', width: 26 },
      { key: 'start', width: 14 },
      { key: 'end', width: 14 },
      { key: 'sessions', width: 10 },
      { key: 'duration', width: 18 },
      { key: 'hours', width: 13 },
      { key: 'hourlyPay', width: 18 },
      { key: 'commission', width: 18 },
      { key: 'totalSalary', width: 20 },
      { key: 'paid', width: 18 },
      { key: 'unpaid', width: 18 },
      { key: 'status', width: 18 },
    ];

    styleBanner(
      ws1,
      12,
      `BÁO CÁO THANH TOÁN LƯƠNG ${periodVN} — HỨA QUỐC FINANCE`,
      subtitle
    );

    const h1 = ws1.addRow([
      'Kỳ thời gian',
      'Từ ngày',
      'Đến ngày',
      'Số ca',
      'Thời gian làm',
      'Tổng giờ',
      'Lương giờ (VNĐ)',
      'Hoa hồng (VNĐ)',
      'Tổng lương (VNĐ)',
      'Đã thanh toán',
      'Chờ thanh toán',
      'Trạng thái',
    ]);
    styleTableHeader(h1);

    const align1 = {
      1: 'left',
      2: 'center',
      3: 'center',
      4: 'center',
      5: 'center',
      6: 'right',
      7: 'right',
      8: 'right',
      9: 'right',
      10: 'right',
      11: 'right',
      12: 'center',
    };

    data.buckets.forEach((b, idx) => {
      const statusText =
        b.totalSalary === 0
          ? 'Không phát sinh'
          : b.unpaidAmount === 0
            ? 'Đã thanh toán'
            : b.paidAmount === 0
              ? 'Chờ thanh toán'
              : 'Trả một phần';

      const r = ws1.addRow([
        b.fullLabel,
        formatDMY(b.periodStart),
        formatDMY(b.periodEnd),
        b.sessionsCount,
        formatDurationVN(b.totalMinutes),
        Number((b.totalMinutes / 60).toFixed(2)),
        b.hourlyPay,
        b.commission,
        b.totalSalary,
        b.paidAmount,
        b.unpaidAmount,
        statusText,
      ]);
      styleDataRow(r, idx % 2 === 1, align1);
      r.getCell(6).numFmt = '0.00" giờ"';
      [7, 8, 9, 10, 11].forEach((c) => {
        r.getCell(c).numFmt = VND_FMT;
      });
      if (b.totalSalary > 0) {
        r.getCell(9).font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.darkText } };
        r.getCell(12).font = {
          name: 'Arial',
          size: 10,
          bold: true,
          color: { argb: b.unpaidAmount === 0 ? COLORS.greenText : COLORS.amberText },
        };
      }
    });

    const t1 = ws1.addRow([
      'TỔNG CỘNG',
      formatDMY(data.rangeStart),
      formatDMY(data.rangeEnd),
      data.summary.totalSessions,
      formatDurationVN(data.summary.totalMinutes),
      Number((data.summary.totalMinutes / 60).toFixed(2)),
      data.summary.totalHourlyPay,
      data.summary.totalCommission,
      data.summary.totalSalary,
      data.summary.totalPaid,
      data.summary.totalUnpaid,
      data.summary.totalSalary > 0
        ? `Đã chi ${Math.round((data.summary.totalPaid / data.summary.totalSalary) * 100)}%`
        : '—',
    ]);
    styleTotalRow(t1, align1);
    t1.getCell(6).numFmt = '0.00" giờ"';
    [7, 8, 9, 10, 11].forEach((c) => {
      t1.getCell(c).numFmt = VND_FMT;
    });

    // =========================================================
    // SHEET 2: TỔNG HỢP NHÂN VIÊN
    // =========================================================
    const ws2 = wb.addWorksheet('Tổng hợp nhân viên', {
      views: [{ state: 'frozen', ySplit: 4 }],
    });
    ws2.columns = [
      { key: 'stt', width: 7 },
      { key: 'name', width: 24 },
      { key: 'sessions', width: 10 },
      { key: 'duration', width: 18 },
      { key: 'hours', width: 13 },
      { key: 'hourlyPay', width: 18 },
      { key: 'commission', width: 18 },
      { key: 'totalSalary', width: 20 },
      { key: 'paid', width: 18 },
      { key: 'unpaid', width: 18 },
      { key: 'share', width: 13 },
      { key: 'bank', width: 24 },
    ];

    styleBanner(
      ws2,
      12,
      'BẢNG TỔNG HỢP LƯƠNG THEO THÀNH VIÊN — HỨA QUỐC FINANCE',
      subtitle
    );

    const h2 = ws2.addRow([
      'STT',
      'Họ và tên',
      'Số ca',
      'Thời gian làm',
      'Tổng giờ',
      'Lương giờ (VNĐ)',
      'Hoa hồng (VNĐ)',
      'Tổng lương (VNĐ)',
      'Đã thanh toán',
      'Chờ thanh toán',
      'Tỷ trọng',
      'Ngân hàng / STK',
    ]);
    styleTableHeader(h2);

    const align2 = {
      1: 'center',
      2: 'left',
      3: 'center',
      4: 'center',
      5: 'right',
      6: 'right',
      7: 'right',
      8: 'right',
      9: 'right',
      10: 'right',
      11: 'right',
      12: 'left',
    };

    data.byEmployee.forEach((emp, idx) => {
      const share =
        data.summary.totalSalary > 0 ? emp.totalSalary / data.summary.totalSalary : 0;
      const bankInfo =
        emp.bankCode && emp.bankAccountNumber
          ? `${emp.bankCode} - ${emp.bankAccountNumber}`
          : 'Chưa cập nhật';
      const r = ws2.addRow([
        idx + 1,
        emp.fullName,
        emp.sessionsCount,
        formatDurationVN(emp.totalMinutes),
        Number((emp.totalMinutes / 60).toFixed(2)),
        emp.hourlyPay,
        emp.commission,
        emp.totalSalary,
        emp.paidAmount,
        emp.unpaidAmount,
        share,
        bankInfo,
      ]);
      styleDataRow(r, idx % 2 === 1, align2);
      r.getCell(2).font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.darkText } };
      r.getCell(5).numFmt = '0.00" giờ"';
      [6, 7, 8, 9, 10].forEach((c) => {
        r.getCell(c).numFmt = VND_FMT;
      });
      r.getCell(8).font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.darkText } };
      r.getCell(11).numFmt = '0.0%';
    });

    const t2 = ws2.addRow([
      '',
      `TỔNG CỘNG (${data.byEmployee.length} thành viên)`,
      data.summary.totalSessions,
      formatDurationVN(data.summary.totalMinutes),
      Number((data.summary.totalMinutes / 60).toFixed(2)),
      data.summary.totalHourlyPay,
      data.summary.totalCommission,
      data.summary.totalSalary,
      data.summary.totalPaid,
      data.summary.totalUnpaid,
      data.summary.totalSalary > 0 ? 1 : 0,
      '',
    ]);
    styleTotalRow(t2, align2);
    t2.getCell(5).numFmt = '0.00" giờ"';
    [6, 7, 8, 9, 10].forEach((c) => {
      t2.getCell(c).numFmt = VND_FMT;
    });
    t2.getCell(11).numFmt = '0.0%';

    // =========================================================
    // SHEET 3: CHI TIẾT TỪNG CA LÀM VIỆC
    // =========================================================
    const ws3 = wb.addWorksheet('Chi tiết từng ca', {
      views: [{ state: 'frozen', ySplit: 4 }],
    });
    ws3.columns = [
      { key: 'stt', width: 7 },
      { key: 'workDate', width: 14 },
      { key: 'employee', width: 24 },
      { key: 'checkIn', width: 14 },
      { key: 'checkOut', width: 14 },
      { key: 'duration', width: 18 },
      { key: 'hours', width: 13 },
      { key: 'rate', width: 18 },
      { key: 'earned', width: 19 },
      { key: 'status', width: 17 },
      { key: 'note', width: 28 },
    ];

    styleBanner(
      ws3,
      11,
      'CHI TIẾT CHẤM CÔNG & TIỀN LƯƠNG TỪNG CA — HỨA QUỐC FINANCE',
      subtitle
    );

    const h3 = ws3.addRow([
      'STT',
      'Ngày làm',
      'Thành viên',
      'Check-in',
      'Check-out',
      'Thời gian làm',
      'Số giờ',
      'Đơn giá / giờ',
      'Thành tiền ca (VNĐ)',
      'Thanh toán',
      'Ghi chú',
    ]);
    styleTableHeader(h3);

    const align3 = {
      1: 'center',
      2: 'center',
      3: 'left',
      4: 'center',
      5: 'center',
      6: 'center',
      7: 'right',
      8: 'right',
      9: 'right',
      10: 'center',
      11: 'left',
    };

    data.sessions.forEach((s, idx) => {
      const isPaid = Boolean(s.payoutId);
      const r = ws3.addRow([
        idx + 1,
        formatDMY(s.workDate),
        s.employee?.fullName || '',
        formatTimeVN(s.checkInAt),
        formatTimeVN(s.checkOutAt),
        formatDurationVN(s.durationMinutes),
        Number((s.durationMinutes / 60).toFixed(2)),
        s.hourlyRateSnapshot,
        s.earnedAmount,
        isPaid ? 'Đã thanh toán' : 'Chờ thanh toán',
        s.note || '',
      ]);
      styleDataRow(r, idx % 2 === 1, align3);
      r.getCell(7).numFmt = '0.00" giờ"';
      r.getCell(8).numFmt = VND_FMT;
      r.getCell(9).numFmt = VND_FMT;
      r.getCell(9).font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.darkText } };
      r.getCell(10).font = {
        name: 'Arial',
        size: 10,
        bold: true,
        color: { argb: isPaid ? COLORS.greenText : COLORS.amberText },
      };
    });

    const t3 = ws3.addRow([
      '',
      '',
      `TỔNG CỘNG (${data.sessions.length} ca)`,
      '',
      '',
      formatDurationVN(data.summary.totalMinutes),
      Number((data.summary.totalMinutes / 60).toFixed(2)),
      '',
      data.summary.totalHourlyPay,
      '',
      '',
    ]);
    styleTotalRow(t3, align3);
    t3.getCell(7).numFmt = '0.00" giờ"';
    t3.getCell(9).numFmt = VND_FMT;

    // =========================================================
    // SHEET 4: CHI TIẾT HOA HỒNG
    // =========================================================
    const ws4 = wb.addWorksheet('Chi tiết hoa hồng', {
      views: [{ state: 'frozen', ySplit: 4 }],
    });
    ws4.columns = [
      { key: 'stt', width: 7 },
      { key: 'earnedDate', width: 15 },
      { key: 'employee', width: 24 },
      { key: 'description', width: 38 },
      { key: 'amount', width: 20 },
      { key: 'status', width: 18 },
    ];

    styleBanner(
      ws4,
      6,
      'CHI TIẾT HOA HỒNG & THƯỞNG — HỨA QUỐC FINANCE',
      subtitle
    );

    const h4 = ws4.addRow([
      'STT',
      'Ngày ghi nhận',
      'Thành viên',
      'Nội dung hoa hồng',
      'Số tiền (VNĐ)',
      'Thanh toán',
    ]);
    styleTableHeader(h4);

    const align4 = {
      1: 'center',
      2: 'center',
      3: 'left',
      4: 'left',
      5: 'right',
      6: 'center',
    };

    data.commissions.forEach((c, idx) => {
      const isPaid = Boolean(c.payoutId);
      const r = ws4.addRow([
        idx + 1,
        formatDMY(c.earnedDate),
        c.employee?.fullName || '',
        c.description || '',
        c.amount,
        isPaid ? 'Đã thanh toán' : 'Chờ thanh toán',
      ]);
      styleDataRow(r, idx % 2 === 1, align4);
      r.getCell(5).numFmt = VND_FMT;
      r.getCell(5).font = { name: 'Arial', size: 10, bold: true, color: { argb: COLORS.darkText } };
      r.getCell(6).font = {
        name: 'Arial',
        size: 10,
        bold: true,
        color: { argb: isPaid ? COLORS.greenText : COLORS.amberText },
      };
    });

    const t4 = ws4.addRow([
      '',
      '',
      `TỔNG CỘNG (${data.commissions.length} khoản)`,
      '',
      data.summary.totalCommission,
      '',
    ]);
    styleTotalRow(t4, align4);
    t4.getCell(5).numFmt = VND_FMT;

    const filename = `Bao-Cao-Thanh-Toan-Luong-${data.period}-${data.rangeStart}_den_${data.rangeEnd}.xlsx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    await wb.xlsx.write(res);
    res.end();
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ message: err.message });
    }
    next(err);
  }
});

module.exports = router;
