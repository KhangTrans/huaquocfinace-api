const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { v2: cloudinary } = require('cloudinary');

const UPLOAD_DIR = path.join(__dirname, '../../uploads/attendance');

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

/**
 * Lưu ảnh selfie từ data URL (base64):
 * - Nếu đã cấu hình Cloudinary -> upload lên Cloudinary và trả về secure_url (https://res.cloudinary.com/...)
 * - Nếu chưa cấu hình -> lưu fallback vào server/uploads/attendance và trả về /uploads/attendance/<filename>
 */
async function saveSelfieDataUrl(dataUrl, employeeId, kind) {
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

  const safeEmp = String(employeeId).replace(/[^a-zA-Z0-9_-]/g, '');
  const random = crypto.randomBytes(6).toString('hex');
  const baseName = `${safeEmp}_${kind}_${Date.now()}_${random}`;

  if (isCloudinaryConfigured()) {
    configureCloudinary();
    const folder = process.env.CLOUDINARY_FOLDER || 'huaquocfinace/attendance';
    const result = await cloudinary.uploader.upload(dataUrl, {
      folder,
      public_id: baseName,
      resource_type: 'image',
      overwrite: false,
      transformation: [{ quality: 'auto', fetch_format: 'auto' }],
    });
    return result.secure_url;
  }

  ensureUploadDir();
  const filename = `${baseName}.${ext}`;
  const fullPath = path.join(UPLOAD_DIR, filename);

  fs.writeFileSync(fullPath, buffer);
  return `/uploads/attendance/${filename}`;
}

module.exports = { saveSelfieDataUrl, isCloudinaryConfigured };
