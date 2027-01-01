const nodemailer = require('nodemailer');

function formatVND(amount) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

function formatMinutes(minutes) {
  const mins = Number(minutes) || 0;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} phút`;
  if (m === 0) return `${h} giờ`;
  return `${h} giờ ${m} phút`;
}

function formatDateTimeVN(date) {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(date));
}

function getTransporter() {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_USER || !SMTP_PASS) {
    return null;
  }

  return nodemailer.createTransport({
    host: SMTP_HOST || 'smtp.gmail.com',
    port: Number(SMTP_PORT) || 587,
    secure: SMTP_SECURE === 'true',
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });
}

async function sendPayoutEmail({ employee, payout, sessionsCount, commissionsCount }) {
  if (!employee?.email) {
    return { status: 'NO_EMAIL', reason: 'Nhân viên chưa có địa chỉ email' };
  }

  const transporter = getTransporter();
  if (!transporter) {
    return {
      status: 'NOT_CONFIGURED',
      reason: 'Chưa cấu hình SMTP_USER / SMTP_PASS trong server/.env',
    };
  }

  const periodText =
    payout.periodStart === payout.periodEnd
      ? payout.periodStart
      : `${payout.periodStart} đến ${payout.periodEnd}`;
  const typeLabel =
    payout.payoutScope === 'BONUS_ONLY'
      ? 'Thanh toán Bonus ngày'
      : payout.payoutType === 'WEEKLY'
      ? 'Thanh toán Lương tuần'
      : payout.payoutType === 'DAILY'
      ? 'Thanh toán theo ngày'
      : 'Thanh toán theo tháng';

  const html = `
  <div style="margin:0;padding:24px;background:#090B10;font-family:Arial,Helvetica,sans-serif;color:#F5F2EB;">
    <div style="max-width:560px;margin:0 auto;background:#11151F;border:1px solid #D4AF37;border-radius:18px;overflow:hidden;">
      <div style="padding:24px 28px;background:linear-gradient(135deg,#1A1F2C,#0D1017);border-bottom:1px solid rgba(212,175,55,0.3);">
        <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#F3D57A;margin-bottom:6px;">HQFince</div>
        <h1 style="margin:0;font-size:22px;color:#F5F2EB;">Thông Báo Thanh Toán Lương</h1>
        <p style="margin:6px 0 0;font-size:13px;color:#94A3B8;">${typeLabel} • Kỳ ${periodText}</p>
      </div>

      <div style="padding:24px 28px;">
        <p style="margin:0 0 16px;font-size:14px;color:#E2E8F0;">
          Xin chào <strong style="color:#F3D57A;">${employee.fullName}</strong>,
        </p>
        <p style="margin:0 0 20px;font-size:14px;color:#CBD5E1;line-height:1.6;">
          Quản lý vừa xác nhận thanh toán lương cho bạn. Dưới đây là chi tiết phiếu thanh toán:
        </p>

        <div style="background:#0A0D14;border:1px solid rgba(212,175,55,0.25);border-radius:14px;padding:18px;margin-bottom:20px;text-align:center;">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#94A3B8;">Tổng số tiền thực nhận</div>
          <div style="font-size:30px;font-weight:700;color:#F3D57A;margin-top:6px;">${formatVND(payout.finalAmount)}</div>
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr>
            <td style="padding:8px 0;color:#94A3B8;border-bottom:1px solid rgba(255,255,255,0.08);">Tổng thời gian làm (${sessionsCount} phiên)</td>
            <td style="padding:8px 0;text-align:right;color:#F5F2EB;font-weight:600;border-bottom:1px solid rgba(255,255,255,0.08);">${formatMinutes(payout.totalMinutes)}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#94A3B8;border-bottom:1px solid rgba(255,255,255,0.08);">Tổng lương theo giờ</td>
            <td style="padding:8px 0;text-align:right;color:#34D399;font-weight:600;border-bottom:1px solid rgba(255,255,255,0.08);">${formatVND(payout.totalHourlyPay)}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#94A3B8;border-bottom:1px solid rgba(255,255,255,0.08);">Hoa hồng (${commissionsCount} khoản)</td>
            <td style="padding:8px 0;text-align:right;color:#F3D57A;font-weight:600;border-bottom:1px solid rgba(255,255,255,0.08);">${formatVND(payout.totalCommission)}</td>
          </tr>
          ${
            payout.adjustment
              ? `<tr>
            <td style="padding:8px 0;color:#94A3B8;border-bottom:1px solid rgba(255,255,255,0.08);">Thưởng / Điều chỉnh</td>
            <td style="padding:8px 0;text-align:right;color:#F5F2EB;font-weight:600;border-bottom:1px solid rgba(255,255,255,0.08);">${formatVND(payout.adjustment)}</td>
          </tr>`
              : ''
          }
          ${
            employee.bankAccountNumber
              ? `<tr>
            <td style="padding:8px 0;color:#94A3B8;border-bottom:1px solid rgba(255,255,255,0.08);">Tài khoản nhận</td>
            <td style="padding:8px 0;text-align:right;color:#F5F2EB;font-weight:600;border-bottom:1px solid rgba(255,255,255,0.08);">${employee.bankCode || ''} • ${employee.bankAccountNumber}</td>
          </tr>`
              : ''
          }
          <tr>
            <td style="padding:8px 0;color:#94A3B8;">Thời gian thanh toán</td>
            <td style="padding:8px 0;text-align:right;color:#CBD5E1;">${formatDateTimeVN(payout.paidAt || new Date())}</td>
          </tr>
        </table>

        ${
          payout.note
            ? `<div style="margin-top:16px;padding:12px 14px;background:rgba(255,255,255,0.04);border-radius:10px;font-size:12px;color:#CBD5E1;"><strong>Ghi chú:</strong> ${payout.note}</div>`
            : ''
        }
      </div>

      <div style="padding:14px 28px;background:#0A0D14;text-align:center;font-size:11px;color:#64748B;">
        Email tự động từ hệ thống HQFince. Vui lòng kiểm tra tài khoản ngân hàng của bạn.
      </div>
    </div>
  </div>
  `;

  try {
    await transporter.sendMail({
      from: process.env.MAIL_FROM || `HQFince <${process.env.SMTP_USER}>`,
      to: employee.email,
      subject: `[HQFince] Thanh toán lương ${periodText} - ${formatVND(payout.finalAmount)}`,
      html,
    });
    return { status: 'SENT', to: employee.email };
  } catch (err) {
    console.error('Lỗi gửi email phiếu lương:', err.message);
    return { status: 'FAILED', reason: err.message };
  }
}

module.exports = { sendPayoutEmail };
