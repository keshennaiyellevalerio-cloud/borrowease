const express = require('express');
const router = express.Router();
const pool = require('../db');
const { authenticateToken } = require('./auth');

function calculateRentalDays(startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const diffMs = end.getTime() - start.getTime();
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || diffMs <= 0) {
    return null;
  }
  return Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

// POST /api/bookings (Create a rental reservation with date/stock checks & pricing)
router.post('/', authenticateToken, async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const {
      equipment_id,
      quantity = 1,
      start_date,
      end_date,
      fulfillment_type = 'pickup',
      shipping_rate_id,
      delivery_address,
      notes,
    } = req.body;

    const qty = Number(quantity);
    if (!equipment_id || !Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ error: 'Valid equipment and quantity are required' });
    }

    const rentalDays = calculateRentalDays(start_date, end_date);
    if (!rentalDays) {
      return res.status(400).json({ error: 'End date/time must be after start date/time' });
    }

    if (!['pickup', 'delivery'].includes(fulfillment_type)) {
      return res.status(400).json({ error: 'Fulfillment type must be pickup or delivery' });
    }

    if (fulfillment_type === 'delivery' && (!delivery_address || !delivery_address.trim())) {
      return res.status(400).json({ error: 'Delivery address is required for home delivery' });
    }

    await connection.beginTransaction();

    const [[gear]] = await connection.query(
      'SELECT * FROM equipment WHERE id = ? AND is_active = 1 FOR UPDATE',
      [Number(equipment_id)]
    );

    if (!gear) {
      await connection.rollback();
      return res.status(404).json({ error: 'Camera or equipment not found' });
    }

    if (['Under Maintenance', 'Damaged', 'Unavailable'].includes(gear.status) || gear.available_quantity < qty) {
      await connection.rollback();
      return res.status(400).json({
        error: `Only ${gear.available_quantity} unit(s) currently available for ${gear.name}`,
      });
    }

    // Check overlapping confirmed/active bookings for this equipment
    const [[conflict]] = await connection.query(
      `SELECT COALESCE(SUM(bd.quantity), 0) AS booked_qty
       FROM booking_details bd
       JOIN bookings b ON b.id = bd.booking_id
       WHERE bd.equipment_id = ?
         AND b.status IN ('approved', 'ready_for_pickup', 'out_for_delivery', 'active', 'overdue')
         AND b.start_date < ?
         AND b.end_date > ?`,
      [gear.id, new Date(end_date), new Date(start_date)]
    );

    if (Number(conflict.booked_qty) + qty > gear.total_quantity) {
      await connection.rollback();
      return res.status(409).json({
        error: 'Selected dates conflict with existing confirmed reservations for this gear',
      });
    }

    let shippingFee = 0;
    let validShippingId = null;

    if (fulfillment_type === 'delivery') {
      const rateQuery = shipping_rate_id
        ? 'SELECT id, fee_amount FROM shipping_rates WHERE id = ? AND is_active = 1'
        : "SELECT id, fee_amount FROM shipping_rates WHERE is_active = 1 AND fee_amount > 0 ORDER BY fee_amount ASC LIMIT 1";
      const [[rate]] = await connection.query(
        rateQuery,
        shipping_rate_id ? [Number(shipping_rate_id)] : []
      );
      if (!rate) {
        await connection.rollback();
        return res.status(400).json({ error: 'Selected shipping rate is unavailable' });
      }
      shippingFee = Number(rate.fee_amount);
      validShippingId = rate.id;
    }

    const rentalSubtotal = Number((Number(gear.daily_rate) * rentalDays * qty).toFixed(2));
    const securityDeposit = Number((Number(gear.security_deposit) * qty).toFixed(2));
    const discountAmount = 0;
    const totalAmountDue = Number((rentalSubtotal + shippingFee + securityDeposit - discountAmount).toFixed(2));
    const bookingRef = `LNS-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;

    const [bookingRes] = await connection.query(
      `INSERT INTO bookings (
        booking_ref, user_id, fulfillment_type, shipping_rate_id, delivery_address,
        start_date, end_date, rental_days, rental_subtotal, shipping_fee,
        discount_amount, total_amount_due, status, delivery_status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [
        bookingRef,
        req.user.id,
        fulfillment_type,
        validShippingId,
        fulfillment_type === 'delivery' ? delivery_address.trim() : null,
        new Date(start_date),
        new Date(end_date),
        rentalDays,
        rentalSubtotal,
        shippingFee,
        discountAmount,
        totalAmountDue,
        fulfillment_type === 'delivery' ? 'pending' : 'pending',
        notes ? notes.trim() : null,
      ]
    );

    const bookingId = bookingRes.insertId;

    await connection.query(
      `INSERT INTO booking_details (booking_id, equipment_id, quantity, daily_rate_snapshot, line_subtotal)
       VALUES (?, ?, ?, ?, ?)`,
      [bookingId, gear.id, qty, gear.daily_rate, rentalSubtotal]
    );

    await connection.query(
      `INSERT INTO payments (booking_id, amount_paid, payment_method, payment_status, notes)
       VALUES (?, 0.00, 'GCash', 'unpaid', 'Awaiting booking approval and payment recording')`,
      [bookingId]
    );

    await connection.query(
      `INSERT INTO security_deposits (booking_id, deposit_amount, refund_amount, refund_status)
       VALUES (?, ?, 0.00, 'held')`,
      [bookingId, securityDeposit]
    );

    await connection.commit();

    res.status(201).json({
      message: 'Rental reservation submitted for admin review',
      booking: {
        id: bookingId,
        booking_ref: bookingRef,
        equipment_name: gear.name,
        rental_days: rentalDays,
        rental_subtotal: rentalSubtotal,
        shipping_fee: shippingFee,
        security_deposit: securityDeposit,
        total_amount_due: totalAmountDue,
        status: 'pending',
      },
    });
  } catch (err) {
    await connection.rollback();
    console.error('Create booking error:', err);
    res.status(500).json({ error: 'Failed to submit booking' });
  } finally {
    connection.release();
  }
});

// GET /api/bookings/my (Customer's own reservations & details)
router.get('/my', authenticateToken, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
        b.*,
        e.name AS equipment_name,
        e.brand AS equipment_brand,
        e.image_url AS equipment_image,
        bd.quantity,
        p.amount_paid,
        p.payment_status,
        p.payment_method,
        sd.deposit_amount,
        sd.refund_amount,
        sd.refund_status
       FROM bookings b
       LEFT JOIN booking_details bd ON bd.booking_id = b.id
       LEFT JOIN equipment e ON e.id = bd.equipment_id
       LEFT JOIN payments p ON p.booking_id = b.id
       LEFT JOIN security_deposits sd ON sd.booking_id = b.id
       WHERE b.user_id = ?
       ORDER BY b.created_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    console.error('Get my bookings error:', err);
    res.status(500).json({ error: 'Failed to load your bookings' });
  }
});

module.exports = router;