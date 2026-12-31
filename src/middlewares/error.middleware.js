const AppError = require('../utils/appError');

function errorMiddleware(err, req, res, next) {
  if (err instanceof AppError) {
    const body = { message: err.message };
    if (err.code) body.code = err.code;
    if (err.extra && typeof err.extra === 'object') {
      Object.assign(body, err.extra);
    }
    return res.status(err.statusCode).json(body);
  }

  console.error(err);
  return res.status(500).json({
    message: 'Lỗi hệ thống máy chủ',
    detail: err.message,
  });
}

module.exports = errorMiddleware;
