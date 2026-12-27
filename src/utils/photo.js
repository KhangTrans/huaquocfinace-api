const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOAD_DIR = path.join(__dirname, '../../uploads/attendance');

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

/**
 * Lưu ảnh selfie từ data URL (base64) ra file trong uploads/attendance
 * Trả về đường dẫn public: /uploads/attendance/<filename>
 */
function saveSelfieDataUrl(dataUrl, employeeId, kind) {
  if (typeof dataUrl !== 'string') {
    throw new Error('Vui lòng chụp ảnh selfie để xác nhận');
  }

  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Định dạng ảnh selfie không hợp lệ');
  }

  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');

  // Giới hạn tối đa 3MB cho 1 ảnh selfie
  if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
    throw new Error('Ảnh selfie không hợp lệ hoặc quá dung lượng (tối đa 3MB)');
  }

  ensureUploadDir();
  const safeEmp = String(employeeId).replace(/[^a-zA-Z0-9_-]/g, '');
  const random = crypto.randomBytes(6).toString('hex');
  const filename = `${safeEmp}_${kind}_${Date.now()}_${random}.${ext}`;
  const fullPath = path.join(UPLOAD_DIR, filename);

  fs.writeFileSync(fullPath, buffer);
  return `/uploads/attendance/${filename}`;
}

module.exports = { saveSelfieDataUrl };
