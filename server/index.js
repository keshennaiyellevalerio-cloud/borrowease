const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();
const pool = require('./db');

const authRoutes = require('./routes/auth');
const equipmentRoutes = require('./routes/equipment');
const bookingRoutes = require('./routes/bookings');
const customerRoutes = require('./routes/customer');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Serve uploaded equipment images persistently
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health check
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, brand: 'LENSORA', database: process.env.DB_NAME || 'lensora_db' });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Database connection failed' });
  }
});

// Active shipping rates for booking calculator
app.get('/api/shipping-rates', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, area_name, fee_amount, estimated_days FROM shipping_rates WHERE is_active = 1 ORDER BY fee_amount ASC'
    );
    res.json(rows);
  } catch (err) {
    console.error('Shipping rates error:', err);
    res.status(500).json({ error: 'Failed to load shipping rates' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/equipment', equipmentRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/customer', customerRoutes);
app.use('/api/admin', adminRoutes);

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`LENSORA API running on http://localhost:${PORT}`);
  });
}

module.exports = app;