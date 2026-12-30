require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const prisma = require('./config/prisma');

const authRoutes = require('./routes/auth.routes');
const employeeRoutes = require('./routes/employee.routes');
const attendanceRoutes = require('./routes/attendance.routes');
const commissionRoutes = require('./routes/commission.routes');
const payoutRoutes = require('./routes/payout.routes');
const statsRoutes = require('./routes/stats.routes');
const caseNoteRoutes = require('./routes/caseNote.routes');
const notificationRoutes = require('./routes/notification.routes');

const app = express();

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim());

app.use(
  cors({
    origin(origin, callback) {
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '20mb' }));
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/commissions', commissionRoutes);
app.use('/api/payouts', payoutRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/case-notes', caseNoteRoutes);
app.use('/api/notifications', notificationRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: 'Lỗi hệ thống máy chủ', detail: err.message });
});

async function ensureDefaultManager() {
  try {
    const existing = await prisma.user.findFirst({ where: { role: 'MANAGER' } });
    if (!existing) {
      const passwordHash = await bcrypt.hash('admin123', 10);
      await prisma.user.create({
        data: {
          username: 'admin',
          passwordHash,
          role: 'MANAGER',
          isActive: true,
        },
      });
      console.log('Đã tự tạo tài khoản quản lý mặc định: admin / admin123');
    }
  } catch (err) {
    console.error('Không thể kiểm tra tài khoản quản lý mặc định:', err.message);
  }
}

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, () => {
  console.log(`Server đang chạy tại http://localhost:${PORT}`);
  ensureDefaultManager();
});
