const express = require('express');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { toVNDateString } = require('../utils/time');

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

  // period === 'month' (12 tháng gần nhất tính đến tháng của anchorYMD)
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

// GET /api/stats/salary?period=day|week|month&employeeId=...&anchorDate=YYYY-MM-DD
router.get('/salary', async (req, res, next) => {
  try {
    const rawPeriod = String(req.query.period || 'day').toLowerCase();
    const period = ['day', 'week', 'month'].includes(rawPeriod) ? rawPeriod : 'day';
    const today = toVNDateString(new Date());
    const anchorDate = isValidYMD(req.query.anchorDate) ? req.query.anchorDate : today;

    let employeeFilterId = null;
    if (req.user.role === 'EMPLOYEE') {
      if (!req.user.employee) {
        return res.status(400).json({ message: 'Tài khoản chưa gắn hồ sơ nhân viên' });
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

    const [sessions, commissions, payouts] = await Promise.all([
      prisma.attendanceSession.findMany({
        where: sessionWhere,
        select: {
          id: true,
          employeeId: true,
          workDate: true,
          durationMinutes: true,
          earnedAmount: true,
          payoutId: true,
          employee: { select: { id: true, fullName: true } },
        },
      }),
      prisma.commission.findMany({
        where: commissionWhere,
        select: {
          id: true,
          employeeId: true,
          earnedDate: true,
          amount: true,
          payoutId: true,
          employee: { select: { id: true, fullName: true } },
        },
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
    ]);

    const employeeMap = new Map();
    const ensureEmp = (emp) => {
      if (!emp) return null;
      if (!employeeMap.has(emp.id)) {
        employeeMap.set(emp.id, {
          employeeId: emp.id,
          fullName: emp.fullName,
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

      if (req.user.role === 'MANAGER') {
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

      if (req.user.role === 'MANAGER') {
        const empAgg = ensureEmp(c.employee);
        if (empAgg) {
          empAgg.commission += c.amount;
          empAgg.totalSalary += c.amount;
          empAgg.commissionsCount += 1;
          if (c.payoutId) empAgg.paidAmount += c.amount;
          else empAgg.unpaidAmount += c.amount;
        }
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

    res.json({
      period,
      anchorDate,
      today,
      rangeStart,
      rangeEnd,
      rangeLabel: `${formatDMY(rangeStart)} – ${formatDMY(rangeEnd)}`,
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
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
