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
 * Lấy periodStart và periodEnd từ payoutType + date/month
 * - DAILY: date = "YYYY-MM-DD"
 * - MONTHLY: month = "YYYY-MM"
 */
function resolvePeriod(payoutType, date, month) {
  if (payoutType === 'DAILY') {
    const target = date || toVNDateString(new Date());
    return { periodStart: target, periodEnd: target };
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
  resolvePeriod,
};
