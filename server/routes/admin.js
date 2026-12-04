const express = require('express');
const router = express.Router();
const pool = require('../db');
const { authenticateToken } = require('./auth');

// Guard: Admin role only
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator access required' });
  }
  next();
}

async function logActivity(actorId, action, description) {
  try {
    await pool.query(
      'INSERT INTO activity_logs (actor_id, action, description) VALUES (?, ?, ?)',
      [actorId || null, action, description]
    );
  } catch (err) {
    console.error('Activity log write failed:', err);
  }
}

router.use(authenticateToken, requireAdmin);

// GET /api/admin/overview (Dashboard KPIs + recent transactions + recent bookings)
router.get('/overview', async (req, res) => {
  try {
    const [[revRow]] = await pool.query(
      `SELECT COALESCE(SUM(amount_paid), 0) AS total_revenue
       FROM payments
       WHERE payment_status IN ('paid', 'partially_paid')`
    );

    const [[bookingCounts]] = await pool.query(
      `SELECT
        COUNT(*) AS total_bookings,
        SUM(status = 'pending') AS pending_bookings,
        SUM(status = 'approved') AS approved_bookings,
        SUM(status IN ('ready_for_pickup', 'out_for_delivery', 'active')) AS active_rentals,
        SUM(status = 'completed') AS completed_rentals,
        SUM(status = 'overdue') AS overdue_rentals
       FROM bookings`
    );

    const [[gearCounts]] = await pool.query(
      `SELECT
        COALESCE(SUM(total_quantity), 0) AS total_units,
        COALESCE(SUM(available_quantity), 0) AS available_units,
        COALESCE(SUM(total_quantity - available_quantity), 0) AS rented_units,
        SUM(status = 'Under Maintenance') AS maintenance_items
       FROM equipment
       WHERE is_active = 1`
    );

    const [recentBookings] = await pool.query(
      `SELECT
        b.id, b.booking_ref, b.start_date, b.end_date, b.total_amount_due, b.status, b.fulfillment_type,
        u.full_name AS customer_name, u.email AS customer_email,
        e.name AS equipment_name,
        p.payment_status, p.amount_paid,
        sd.deposit_amount, sd.refund_status
       FROM bookings b
       JOIN users u ON u.id = b.user_id
       LEFT JOIN booking_details bd ON bd.booking_id = b.id
       LEFT JOIN equipment e ON e.id = bd.equipment_id
       LEFT JOIN payments p ON p.booking_id = b.id
       LEFT JOIN security_deposits sd ON sd.booking_id = b.id
       ORDER BY b.created_at DESC
       LIMIT 10`
    );

    const [monthlyRevenue] = await pool.query(
      `SELECT
        DATE_FORMAT(payment_date, '%Y-%m') AS month,
        COALESCE(SUM(amount_paid), 0) AS revenue
       FROM payments
       WHERE payment_status IN ('paid', 'partially_paid')
       GROUP BY DATE_FORMAT(payment_date, '%Y-%m')
       ORDER BY month ASC
       LIMIT 12`
    );

    const [popularGear] = await pool.query(
      `SELECT e.name, e.brand, COUNT(bd.id) AS rental_count
       FROM equipment e
       LEFT JOIN booking_details bd ON bd.equipment_id = e.id
       WHERE e.is_active = 1
       GROUP BY e.id
       ORDER BY rental_count DESC, e.id ASC
       LIMIT 6`
    );

    res.json({
      stats: {
        total_revenue: Number(revRow.total_revenue || 0),
        total_bookings: Number(bookingCounts.total_bookings || 0),
        pending_bookings: Number(bookingCounts.pending_bookings || 0),
        approved_bookings: Number(bookingCounts.approved_bookings || 0),
        active_rentals: Number(bookingCounts.active_rentals || 0),
        completed_rentals: Number(bookingCounts.completed_rentals || 0),
        overdue_rentals: Number(bookingCounts.overdue_rentals || 0),
        total_units: Number(gearCounts.total_units || 0),
        available_units: Number(gearCounts.available_units || 0),
        rented_units: Number(gearCounts.rented_units || 0),
        maintenance_items: Number(gearCounts.maintenance_items || 0),
      },
      recent_bookings: recentBookings,
      charts: {
        monthly_revenue: monthlyRevenue,
        popular_gear: popularGear,
      },
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load admin overview' });
  }
});

// ==================== EQUIPMENT CRUD ====================

// GET /api/admin/equipment (All equipment including inactive)
router.get('/equipment', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM equipment ORDER BY created_at DESC');
    res.json(rows);
  } catch (err) {
    console.error('Admin get equipment error:', err);
    res.status(500).json({ error: 'Failed to load equipment inventory' });
  }
});

// POST /api/admin/equipment (Create new gear)
router.post('/equipment', async (req, res) => {
  try {
    const {
      item_code,
      brand,
      name,
      category,
      description,
      sensor_info,
      resolution,
      lens_compatibility,
      included_accessories,
      daily_rate,
      security_deposit = 0,
      total_quantity = 1,
      equipment_condition = 'Excellent',
      status = 'Available',
      image_url,
    } = req.body;

    if (!item_code || !brand || !name || !category || daily_rate === undefined) {
      return res.status(400).json({ error: 'Item code, brand, name, category, and daily rate are required' });
    }

    const totalQty = Math.max(1, Number(total_quantity));

    const [result] = await pool.query(
      `INSERT INTO equipment (
        item_code, brand, name, category, description, sensor_info, resolution,
        lens_compatibility, included_accessories, daily_rate, security_deposit,
        total_quantity, available_quantity, equipment_condition, status, image_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item_code.trim().toUpperCase(),
        brand.trim(),
        name.trim(),
        category,
        description || null,
        sensor_info || null,
        resolution || null,
        lens_compatibility || null,
        included_accessories || null,
        Number(daily_rate),
        Number(security_deposit || 0),
        totalQty,
        totalQty,
        equipment_condition,
        status,
        image_url || null,
      ]
    );

    await logActivity(req.user.id, 'Added Equipment', `Added ${brand} ${name} (${item_code})`);
    res.status(201).json({ id: result.insertId, message: 'Equipment added successfully' });
  } catch (err) {
    console.error('Create equipment error:', err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'An item with this item code already exists' });
    }
    res.status(500).json({ error: 'Failed to add equipment' });
  }
});

// PUT /api/admin/equipment/:id (Update gear)
router.put('/equipment/:id', async (req, res) => {
  try {
    const gearId = Number(req.params.id);
    const {
      item_code,
      brand,
      name,
      category,
      description,
      sensor_info,
      resolution,
      lens_compatibility,
      included_accessories,
      daily_rate,
      security_deposit,
      total_quantity,
      available_quantity,
      equipment_condition,
      status,
      image_url,
      is_active = 1,
    } = req.body;

    await pool.query(
      `UPDATE equipment SET
        item_code = ?, brand = ?, name = ?, category = ?, description = ?,
        sensor_info = ?, resolution = ?, lens_compatibility = ?, included_accessories = ?,
        daily_rate = ?, security_deposit = ?, total_quantity = ?, available_quantity = ?,
        equipment_condition = ?, status = ?, image_url = ?, is_active = ?
       WHERE id = ?`,
      [
        item_code,
        brand,
        name,
        category,
        description || null,
        sensor_info || null,
        resolution || null,
        lens_compatibility || null,
        included_accessories || null,
        Number(daily_rate),
        Number(security_deposit || 0),
        Number(total_quantity),
        Number(available_quantity),
        equipment_condition,
        status,
        image_url || null,
        is_active ? 1 : 0,
        gearId,
      ]
    );

    await logActivity(req.user.id, 'Updated Equipment', `Updated ${brand} ${name} (#${gearId})`);
    res.json({ message: 'Equipment updated successfully' });
  } catch (err) {
    console.error('Update equipment error:', err);
    res.status(500).json({ error: 'Failed to update equipment' });
  }
});

// DELETE /api/admin/equipment/:id
router.delete('/equipment/:id', async (req, res) => {
  try {
    const gearId = Number(req.params.id);
    await pool.query('DELETE FROM equipment WHERE id = ?', [gearId]);
    await logActivity(req.user.id, 'Deleted Equipment', `Deleted equipment ID #${gearId}`);
    res.json({ message: 'Equipment deleted' });
  } catch (err) {
    console.error('Delete equipment error:', err);
    res.status(400).json({
      error: 'Cannot delete equipment with existing booking records. Deactivate it instead.',
    });
  }
});

// POST /api/admin/equipment/:id/sample-shots (Add sample shot to camera)
router.post('/equipment/:id/sample-shots', async (req, res) => {
  try {
    const gearId = Number(req.params.id);
    const { photo_type = 'Portrait', caption, image_url } = req.body;
    if (!image_url) {
      return res.status(400).json({ error: 'Image URL is required' });
    }
    const [result] = await pool.query(
      'INSERT INTO sample_shots (equipment_id, photo_type, caption, image_url) VALUES (?, ?, ?, ?)',
      [gearId, photo_type, caption || null, image_url.trim()]
    );
    await logActivity(req.user.id, 'Added Sample Shot', `Added ${photo_type} sample shot for gear #${gearId}`);
    res.status(201).json({ id: result.insertId, message: 'Sample shot added' });
  } catch (err) {
    console.error('Add sample shot error:', err);
    res.status(500).json({ error: 'Failed to add sample shot' });
  }
});

// ==================== BOOKINGS, RETURNS & PAYMENTS ====================

// GET /api/admin/bookings
router.get('/bookings', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
        b.*,
        u.full_name AS customer_name, u.email AS customer_email, u.phone_number AS customer_phone,
        bd.equipment_id, bd.quantity,
        e.name AS equipment_name, e.brand AS equipment_brand,
        p.id AS payment_id, p.amount_paid, p.payment_method, p.payment_status,
        sd.deposit_amount, sd.refund_amount, sd.refund_status
       FROM bookings b
       JOIN users u ON u.id = b.user_id
       LEFT JOIN booking_details bd ON bd.booking_id = b.id
       LEFT JOIN equipment e ON e.id = bd.equipment_id
       LEFT JOIN payments p ON p.booking_id = b.id
       LEFT JOIN security_deposits sd ON sd.booking_id = b.id
       ORDER BY b.created_at DESC`
    );
    res.json(rows);
  } catch (err) {
    console.error('Admin bookings error:', err);
    res.status(500).json({ error: 'Failed to load bookings' });
  }
});

// PATCH /api/admin/bookings/:id/status (Approve, reject, release, cancel, etc.)
router.patch('/bookings/:id/status', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const bookingId = Number(req.params.id);
    const { status, delivery_status } = req.body;

    await connection.beginTransaction();

    const [[booking]] = await connection.query(
      'SELECT * FROM bookings WHERE id = ? FOR UPDATE',
      [bookingId]
    );
    if (!booking) {
      await connection.rollback();
      return res.status(404).json({ error: 'Booking not found' });
    }

    const [[detail]] = await connection.query(
      'SELECT equipment_id, quantity FROM booking_details WHERE booking_id = ?',
      [bookingId]
    );

    // Reserve stock when transitioning from pending -> approved
    if (booking.status === 'pending' && status === 'approved' && detail) {
      const [[gear]] = await connection.query(
        'SELECT available_quantity, name FROM equipment WHERE id = ? FOR UPDATE',
        [detail.equipment_id]
      );
      if (!gear || gear.available_quantity < detail.quantity) {
        await connection.rollback();
        return res.status(400).json({ error: 'Insufficient stock to approve this reservation' });
      }
      await connection.query(
        'UPDATE equipment SET available_quantity = available_quantity - ? WHERE id = ?',
        [detail.quantity, detail.equipment_id]
      );
    }

    // Restore stock if an already-approved booking gets cancelled/rejected before completion
    if (
      ['approved', 'ready_for_pickup', 'out_for_delivery', 'active'].includes(booking.status) &&
      ['rejected', 'cancelled'].includes(status) &&
      detail
    ) {
      await connection.query(
        'UPDATE equipment SET available_quantity = LEAST(total_quantity, available_quantity + ?) WHERE id = ?',
        [detail.quantity, detail.equipment_id]
      );
    }

    await connection.query(
      'UPDATE bookings SET status = ?, delivery_status = COALESCE(?, delivery_status) WHERE id = ?',
      [status, delivery_status || null, bookingId]
    );

    await connection.commit();
    await logActivity(req.user.id, 'Updated Booking Status', `Booking ${booking.booking_ref} marked as ${status}`);
    res.json({ message: `Booking updated to ${status}` });
  } catch (err) {
    await connection.rollback();
    console.error('Update booking status error:', err);
    res.status(500).json({ error: 'Failed to update booking status' });
  } finally {
    connection.release();
  }
});

// POST /api/admin/bookings/:id/return (Return inspection + stock restore + deposit refund)
router.post('/bookings/:id/return', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const bookingId = Number(req.params.id);
    const {
      return_condition = 'good',
      missing_accessories = '',
      late_fee = 0,
      additional_charges = 0,
      inspection_notes = '',
      deposit_refund_amount = 0,
      deposit_refund_status = 'refunded',
    } = req.body;

    await connection.beginTransaction();

    const [[booking]] = await connection.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [bookingId]);
    if (!booking) {
      await connection.rollback();
      return res.status(404).json({ error: 'Booking not found' });
    }

    const [[detail]] = await connection.query(
      'SELECT equipment_id, quantity FROM booking_details WHERE booking_id = ?',
      [bookingId]
    );

    if (detail) {
      await connection.query(
        `INSERT INTO equipment_returns (
          booking_id, equipment_id, return_condition, missing_accessories,
          late_fee, additional_charges, inspection_notes, inspected_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          bookingId,
          detail.equipment_id,
          return_condition,
          missing_accessories || null,
          Number(late_fee || 0),
          Number(additional_charges || 0),
          inspection_notes || null,
          req.user.id,
        ]
      );

      if (return_condition === 'damaged') {
        await connection.query(
          "UPDATE equipment SET equipment_condition = 'Damaged', status = 'Under Maintenance' WHERE id = ?",
          [detail.equipment_id]
        );
      } else {
        await connection.query(
          `UPDATE equipment
           SET available_quantity = LEAST(total_quantity, available_quantity + ?),
               status = 'Available'
           WHERE id = ?`,
          [detail.quantity, detail.equipment_id]
        );
      }
    }

    await connection.query(
      "UPDATE bookings SET status = 'completed', delivery_status = 'returned_to_store' WHERE id = ?",
      [bookingId]
    );

    await connection.query(
      `UPDATE security_deposits
       SET refund_amount = ?, refund_status = ?, refunded_at = NOW()
       WHERE booking_id = ?`,
      [Number(deposit_refund_amount || 0), deposit_refund_status, bookingId]
    );

    await connection.commit();
    await logActivity(req.user.id, 'Processed Return', `Inspected return for ${booking.booking_ref} (${return_condition})`);
    res.json({ message: 'Equipment return and deposit inspection recorded' });
  } catch (err) {
    await connection.rollback();
    console.error('Return inspection error:', err);
    res.status(500).json({ error: 'Failed to process return' });
  } finally {
    connection.release();
  }
});

// POST /api/admin/bookings/:id/payment (Manual payment recording)
router.post('/bookings/:id/payment', async (req, res) => {
  try {
    const bookingId = Number(req.params.id);
    const { amount_paid, payment_method = 'GCash', payment_status = 'paid', notes } = req.body;

    await pool.query(
      `UPDATE payments
       SET amount_paid = ?, payment_method = ?, payment_status = ?, payment_date = NOW(), notes = ?
       WHERE booking_id = ?`,
      [Number(amount_paid || 0), payment_method, payment_status, notes || null, bookingId]
    );

    await logActivity(req.user.id, 'Recorded Payment', `Updated payment for booking #${bookingId} (${payment_status})`);
    res.json({ message: 'Payment record updated' });
  } catch (err) {
    console.error('Record payment error:', err);
    res.status(500).json({ error: 'Failed to record payment' });
  }
});

// ==================== CUSTOMERS, REVIEWS & LOGS ====================

router.get('/customers', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
        u.id, u.full_name, u.email, u.phone_number, u.account_status, u.created_at,
        COUNT(b.id) AS total_bookings
       FROM users u
       LEFT JOIN bookings b ON b.user_id = u.id
       WHERE u.role = 'customer'
       GROUP BY u.id
       ORDER BY u.created_at DESC`
    );
    res.json(rows);
  } catch (err) {
    console.error('Admin customers error:', err);
    res.status(500).json({ error: 'Failed to load customers' });
  }
});

router.get('/activity-logs', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT l.id, l.action, l.description, l.created_at, u.full_name AS admin_name
       FROM activity_logs l
       LEFT JOIN users u ON u.id = l.actor_id
       ORDER BY l.created_at DESC
       LIMIT 100`
    );
    res.json(rows);
  } catch (err) {
    console.error('Admin logs error:', err);
    res.status(500).json({ error: 'Failed to load activity logs' });
  }
});

module.exports = router;