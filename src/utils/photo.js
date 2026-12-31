const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { v2: cloudinary } = require('cloudinary');

const UPLOADS_ROOT = path.join(__dirname, '../../uploads');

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

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

async function saveImageDataUrl(
  dataUrl,
  { employeeId, prefix, subFolder, maxMB = 3, emptyError, transformation }
) {
  if (typeof dataUrl !== 'string') {
    throw new Error(emptyError || 'Vui lòng chụp ảnh để xác nhận');
  }

  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Định dạng ảnh không hợp lệ (chỉ hỗ trợ JPG, PNG, WEBP)');
  }

  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');

  if (buffer.length === 0 || buffer.length > maxMB * 1024 * 1024) {
    throw new Error(`Ảnh không hợp lệ hoặc quá dung lượng (tối đa ${maxMB}MB)`);
  }

  const safeEmp = String(employeeId).replace(/[^a-zA-Z0-9_-]/g, '');
  const random = crypto.randomBytes(6).toString('hex');
  const baseName = `${safeEmp}_${prefix}_${Date.now()}_${random}`;

  if (isCloudinaryConfigured()) {
    configureCloudinary();
    const baseFolder = (process.env.CLOUDINARY_FOLDER || 'huaquocfinace/attendance').split('/')[0];
    const folder = `${baseFolder}/${subFolder}`;
    const result = await cloudinary.uploader.upload(dataUrl, {
      folder,
      public_id: baseName,
      resource_type: 'image',
      overwrite: false,
      transformation: transformation || [{ quality: 'auto', fetch_format: 'auto' }],
    });
    return result.secure_url;
  }

  const localDir = path.join(UPLOADS_ROOT, subFolder);
  ensureDir(localDir);
  const filename = `${baseName}.${ext}`;
  fs.writeFileSync(path.join(localDir, filename), buffer);
  return `/uploads/${subFolder}/${filename}`;
}

/**
 * Lưu ảnh selfie chấm công (tối đa 3MB)
 */
async function saveSelfieDataUrl(dataUrl, employeeId, kind) {
  return saveImageDataUrl(dataUrl, {
    employeeId,
    prefix: kind,
    subFolder: 'attendance',
    maxMB: 3,
    emptyError: 'Vui lòng chụp ảnh selfie để xác nhận',
  });
}

/**
 * Lưu ảnh minh chứng hồ sơ hoặc ảnh bill thu tiền (tối đa 5MB)
 * - category: 'proofs' | 'bills'
 */
async function saveCasePhotoDataUrl(dataUrl, employeeId, category = 'proofs') {
  const safeCat = category === 'bills' ? 'bills' : 'proofs';
  return saveImageDataUrl(dataUrl, {
    employeeId,
    prefix: safeCat === 'bills' ? 'bill' : 'proof',
    subFolder: `case-notes/${safeCat}`,
    maxMB: 5,
    emptyError:
      safeCat === 'bills'
        ? 'Vui lòng chụp ảnh bill thu tiền'
        : 'Vui lòng chụp ảnh minh chứng hồ sơ',
  });
}

/**
 * Lưu ảnh đại diện (avatar) nhân viên lên Cloudinary (crop vuông 400x400 nhận diện khuôn mặt)
 */
async function saveAvatarDataUrl(dataUrl, employeeId) {
  return saveImageDataUrl(dataUrl, {
    employeeId,
    prefix: 'avatar',
    subFolder: 'avatars',
    maxMB: 3,
    emptyError: 'Vui lòng chọn ảnh đại diện',
    transformation: [
      { width: 400, height: 400, crop: 'fill', gravity: 'face', quality: 'auto', fetch_format: 'auto' },
    ],
  });
}

module.exports = {
  saveSelfieDataUrl,
  saveCasePhotoDataUrl,
  saveAvatarDataUrl,
  isCloudinaryConfigured,
};
