const VN_TZ = 'Asia/Ho_Chi_Minh';

/**
 * Lấy chuỗi YYYY-MM-DD theo múi giờ Việt Nam
 */
function toVNDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  const d = parts.find((p) => p.type === 'day').value;
  return `${y}-${m}-${d}`;
}

/**
 * Tính số phút và tiền lương từ checkInAt -> checkOutAt
 */
function calculateSessionPay(checkInAt, checkOutAt, hourlyRate) {
  const diffMs = new Date(checkOutAt).getTime() - new Date(checkInAt).getTime();
  if (diffMs < 0) {
    throw new Error('Thời gian check-out phải sau thời gian check-in');
  }
  const durationMinutes = Math.floor(diffMs / 60000);
  const earnedAmount = Math.round((durationMinutes / 60) * hourlyRate);
  return { durationMinutes, earnedAmount };
}

/**
 * Format UTC Date thành chuỗi YYYY-MM-DD
 */
function formatUTCDateString(dt) {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Lấy khoảng tuần Thứ 2 -> Chủ nhật chứa ngày YYYY-MM-DD
 */
function getWeekRange(ymd) {
  const target = ymd || toVNDateString(new Date());
  const [y, m, d] = target.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = dt.getUTCDay(); // 0 = CN, 1 = T2, ..., 6 = T7
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const monday = new Date(dt);
  monday.setUTCDate(dt.getUTCDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  return {
    periodStart: formatUTCDateString(monday),
    periodEnd: formatUTCDateString(sunday),
  };
}

/**
 * Lấy periodStart và periodEnd từ payoutType + date/month
 * - DAILY: date = "YYYY-MM-DD"
 * - WEEKLY: date = "YYYY-MM-DD" bất kỳ trong tuần -> Thứ 2 đến Chủ nhật
 * - MONTHLY: month = "YYYY-MM"
 */
function resolvePeriod(payoutType, date, month) {
  if (payoutType === 'DAILY') {
    const target = date || toVNDateString(new Date());
    return { periodStart: target, periodEnd: target };
  }

  if (payoutType === 'WEEKLY') {
    return getWeekRange(date);
  }

  const targetMonth = month || toVNDateString(new Date()).slice(0, 7);
  const [y, m] = targetMonth.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const mm = String(m).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  return {
    periodStart: `${y}-${mm}-01`,
    periodEnd: `${y}-${mm}-${dd}`,
  };
}

module.exports = {
  VN_TZ,
  toVNDateString,
  calculateSessionPay,
  getWeekRange,
  resolvePeriod,
};
