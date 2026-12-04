const express = require('express');
const router = express.Router();
const pool = require('../db');

// GET /api/equipment (Public catalog with search & filters)
router.get('/', async (req, res) => {
  try {
    const { search, category, brand, maxRate, availableOnly } = req.query;

    let sql = `
      SELECT
        e.*,
        COALESCE(ROUND(AVG(r.rating), 1), 0) AS avg_rating,
        COUNT(DISTINCT r.id) AS review_count
      FROM equipment e
      LEFT JOIN reviews r ON r.equipment_id = e.id AND r.is_hidden = 0
      WHERE e.is_active = 1
    `;
    const params = [];

    if (search && search.trim()) {
      sql += ' AND (e.name LIKE ? OR e.brand LIKE ? OR e.item_code LIKE ? OR e.description LIKE ?)';
      const term = `%${search.trim()}%`;
      params.push(term, term, term, term);
    }

    if (category && category !== 'All') {
      sql += ' AND e.category = ?';
      params.push(category);
    }

    if (brand && brand !== 'All') {
      sql += ' AND e.brand = ?';
      params.push(brand);
    }

    if (maxRate && !Number.isNaN(Number(maxRate))) {
      sql += ' AND e.daily_rate <= ?';
      params.push(Number(maxRate));
    }

    if (availableOnly === 'true') {
      sql += " AND e.available_quantity > 0 AND e.status = 'Available'";
    }

    sql += ' GROUP BY e.id ORDER BY e.created_at DESC';

    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    console.error('Get equipment error:', err);
    res.status(500).json({ error: 'Failed to load equipment catalog' });
  }
});

// GET /api/equipment/:id (Camera details + sample shots + visible reviews)
router.get('/:id', async (req, res) => {
  try {
    const gearId = Number(req.params.id);
    if (!Number.isInteger(gearId) || gearId <= 0) {
      return res.status(400).json({ error: 'Invalid equipment ID' });
    }

    const [[gear]] = await pool.query(
      'SELECT * FROM equipment WHERE id = ? AND is_active = 1',
      [gearId]
    );
    if (!gear) {
      return res.status(404).json({ error: 'Equipment not found' });
    }

    const [sampleShots] = await pool.query(
      'SELECT id, photo_type, caption, image_url FROM sample_shots WHERE equipment_id = ? ORDER BY id DESC',
      [gearId]
    );

    const [reviews] = await pool.query(
      `SELECT r.id, r.rating, r.comment, r.admin_reply, r.created_at, u.full_name AS reviewer_name
       FROM reviews r
       JOIN users u ON u.id = r.user_id
       WHERE r.equipment_id = ? AND r.is_hidden = 0
       ORDER BY r.created_at DESC`,
      [gearId]
    );

    const avgRating =
      reviews.length > 0
        ? Number((reviews.reduce((sum, item) => sum + Number(item.rating), 0) / reviews.length).toFixed(1))
        : 0;

    res.json({
      ...gear,
      avg_rating: avgRating,
      review_count: reviews.length,
      sample_shots: sampleShots,
      reviews,
    });
  } catch (err) {
    console.error('Get gear details error:', err);
    res.status(500).json({ error: 'Failed to load camera details' });
  }
});

// GET /api/equipment/:id/availability (Reserved & maintenance date windows)
router.get('/:id/availability', async (req, res) => {
  try {
    const gearId = Number(req.params.id);
    if (!Number.isInteger(gearId) || gearId <= 0) {
      return res.status(400).json({ error: 'Invalid equipment ID' });
    }

    const [[gear]] = await pool.query(
      'SELECT id, name, total_quantity, available_quantity, status FROM equipment WHERE id = ? AND is_active = 1',
      [gearId]
    );
    if (!gear) {
      return res.status(404).json({ error: 'Equipment not found' });
    }

    const [bookedRanges] = await pool.query(
      `SELECT b.start_date, b.end_date, b.status, bd.quantity
       FROM booking_details bd
       JOIN bookings b ON b.id = bd.booking_id
       WHERE bd.equipment_id = ?
         AND b.status IN ('pending', 'approved', 'ready_for_pickup', 'out_for_delivery', 'active', 'overdue')
         AND b.end_date >= CURDATE()
       ORDER BY b.start_date ASC`,
      [gearId]
    );

    res.json({
      equipment_id: gear.id,
      total_quantity: gear.total_quantity,
      available_quantity: gear.available_quantity,
      status: gear.status,
      unavailable_for_booking: gear.available_quantity <= 0 || ['Under Maintenance', 'Damaged', 'Unavailable'].includes(gear.status),
      booked_ranges: bookedRanges,
    });
  } catch (err) {
    console.error('Availability check error:', err);
    res.status(500).json({ error: 'Failed to load availability dates' });
  }
});

module.exports = router;