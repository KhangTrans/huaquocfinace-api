class AppError extends Error {
  constructor(statusCode, message, { code, extra } = {}) {
    super(message);
    this.statusCode = statusCode;
    this.code = code || null;
    this.extra = extra || null;
  }
}

module.exports = AppError;
