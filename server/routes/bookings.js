const express = require('express');
const router = express.Router();
const pool = require('../db');
const { authenticateToken } = require('./auth');

const TURNOVER_BUFFER_MS = 2 * 60 * 60 * 1000; // 2-hour interval between bookings
const GRACE_HOURS = 3; // Up to 27 hours (24h + 3h) still counts as 1 rental day
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function calculateRentalDays(startDate, endDate, graceHours = GRACE_HOURS) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const diffMs = end.getTime() - start.getTime();
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || diffMs <= 0) {
    return null;
  }
  const dayMs = 24 * 60 * 60 * 1000;
  const graceMs = graceHours * 60 * 60 * 1000;
  if (diffMs <= dayMs + graceMs) return 1;
  return Math.max(1, Math.ceil((diffMs - graceMs) / dayMs));
}

function normalizePaymentMethod(method) {
  const allowed = ['gcash', 'maya', 'bank_transfer', 'cash'];
  const clean = String(method || 'gcash').toLowerCase();
  return allowed.includes(clean) ? clean : 'gcash';
}

// POST /api/bookings (Create a rental reservation with 2-hr turnover check, 3-hr day grace, upfront rule & pricing)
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
      payment_method = 'gcash',
      payment_reference = null,
      amount_paid = 0,
      notes,
    } = req.body;

    const qty = Number(quantity);
    if (!equipment_id || !Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ error: 'Valid equipment and quantity are required' });
    }

    const startObj = new Date(start_date);
    const endObj = new Date(end_date);
    const rentalDays = calculateRentalDays(startObj, endObj);
    if (!rentalDays) {
      return res.status(400).json({ error: 'End date/time must be after start date/time' });
    }

    if (!['pickup', 'delivery'].includes(fulfillment_type)) {
      return res.status(400).json({ error: 'Fulfillment type must be pickup or delivery' });
    }

    if (fulfillment_type === 'delivery' && (!delivery_address || !delivery_address.trim())) {
      return res.status(400).json({ error: 'Delivery address is required for home delivery' });
    }

    // Apply 2-hour turnover interval around existing bookings
    const bufferedStart = new Date(startObj.getTime() - TURNOVER_BUFFER_MS);
    const bufferedEnd = new Date(endObj.getTime() + TURNOVER_BUFFER_MS);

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

    // Prevent the same user from creating overlapping active/pending bookings for the exact same equipment
    const [[userDuplicate]] = await connection.query(
      `SELECT b.id, b.booking_ref
       FROM booking_details bd
       JOIN bookings b ON b.id = bd.booking_id
       WHERE bd.equipment_id = ?
         AND b.user_id = ?
         AND b.status IN ('pending', 'approved', 'ready_for_pickup', 'out_for_delivery', 'active', 'overdue')
         AND b.start_date < ?
         AND b.end_date > ?
       LIMIT 1`,
      [gear.id, req.user.id, bufferedEnd, bufferedStart]
    );

    if (userDuplicate) {
      await connection.rollback();
      return res.status(409).json({
        error: `You already have an overlapping reservation (${userDuplicate.booking_ref}) for ${gear.name} (requires a 2-hour interval between bookings)`,
      });
    }

    // Check overlapping pending/confirmed/active bookings (including 2-hour turnover interval) against total stock
    const [[conflict]] = await connection.query(
      `SELECT COALESCE(SUM(bd.quantity), 0) AS booked_qty
       FROM booking_details bd
       JOIN bookings b ON b.id = bd.booking_id
       WHERE bd.equipment_id = ?
         AND b.status IN ('pending', 'approved', 'ready_for_pickup', 'out_for_delivery', 'active', 'overdue')
         AND b.start_date < ?
         AND b.end_date > ?`,
      [gear.id, bufferedEnd, bufferedStart]
    );

    if (Number(conflict.booked_qty) + qty > gear.total_quantity) {
      await connection.rollback();
      return res.status(409).json({
        error: 'Selected time slot conflicts with an existing reservation or its 2-hour turnover interval',
      });
    }

    let shippingFee = 0;
    let validShippingId = null;

    if (fulfillment_type === 'delivery') {
      const rateQuery = shipping_rate_id
        ? 'SELECT id, fee_amount FROM shipping_rates WHERE id = ? AND is_active = 1'
        : 'SELECT id, fee_amount FROM shipping_rates WHERE is_active = 1 AND fee_amount > 0 ORDER BY fee_amount ASC LIMIT 1';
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

    // Slot security: minimum ₱1,000 or 50% of (rental subtotal + deposit), capped at totalAmountDue
    const fiftyPercentSlot = (rentalSubtotal + securityDeposit) * 0.5;
    const requiredUpfront = Number(
      Math.min(totalAmountDue, Math.max(1000, fiftyPercentSlot)).toFixed(2)
    );

    const parsedPaid = Math.max(0, Number(amount_paid) || 0);
    const isWithinSevenDays = startObj.getTime() - Date.now() <= SEVEN_DAYS_MS;

    // Require at least the upfront slot deposit when booking within 7 days of rental start
    if (isWithinSevenDays && parsedPaid < requiredUpfront) {
      await connection.rollback();
      return res.status(400).json({
        error: `Reservations within 7 days of start require an upfront slot payment of at least ₱${requiredUpfront.toLocaleString()}.`,
      });
    }

    const recordedPaid = Number(Math.min(totalAmountDue, parsedPaid).toFixed(2));
    const paymentStatus =
      recordedPaid >= totalAmountDue && totalAmountDue > 0
        ? 'paid'
        : recordedPaid > 0
          ? 'partially_paid'
          : 'unpaid';
    const cleanMethod = normalizePaymentMethod(payment_method);
    const cleanRef = payment_reference ? String(payment_reference).trim() : null;

    const bookingRef = `LNS-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;

    const [bookingRes] = await connection.query(
      `INSERT INTO bookings (
        booking_ref, user_id, fulfillment_type, shipping_rate_id, delivery_address,
        start_date, end_date, rental_days, rental_subtotal, shipping_fee,
        discount_amount, total_amount_due, required_upfront_amount,
        payment_method, payment_reference, status, delivery_status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'pending', ?)`,
      [
        bookingRef,
        req.user.id,
        fulfillment_type,
        validShippingId,
        fulfillment_type === 'delivery' ? delivery_address.trim() : null,
        startObj,
        endObj,
        rentalDays,
        rentalSubtotal,
        shippingFee,
        discountAmount,
        totalAmountDue,
        requiredUpfront,
        cleanMethod,
        cleanRef,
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
       VALUES (?, ?, ?, ?, ?)`,
      [
        bookingId,
        recordedPaid,
        cleanMethod,
        paymentStatus,
        cleanRef
          ? `Ref: ${cleanRef} · Required upfront: ₱${requiredUpfront.toFixed(2)}`
          : `Required upfront slot deposit: ₱${requiredUpfront.toFixed(2)}`,
      ]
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
        required_upfront_amount: requiredUpfront,
        amount_paid: recordedPaid,
        payment_status: paymentStatus,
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

// PATCH /api/bookings/:id/cancel (Customer cancels eligible reservation > 7 days before start)
router.patch('/:id/cancel', authenticateToken, async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const bookingId = Number(req.params.id);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({ error: 'Invalid booking ID' });
    }

    await connection.beginTransaction();

    const [[booking]] = await connection.query(
      `SELECT b.*, COALESCE(p.amount_paid, 0) AS amount_paid
       FROM bookings b
       LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.id = ? AND b.user_id = ? FOR UPDATE`,
      [bookingId, req.user.id]
    );

    if (!booking) {
      await connection.rollback();
      return res.status(404).json({ error: 'Reservation not found' });
    }

    if (['cancelled', 'completed', 'returned', 'active', 'overdue', 'rejected'].includes(booking.status)) {
      await connection.rollback();
      return res.status(400).json({
        error: `Cannot cancel a reservation that is already ${booking.status}`,
      });
    }

    const paidAmount = Number(booking.amount_paid || 0);
    const msUntilStart = new Date(booking.start_date).getTime() - Date.now();
    const daysUntilStart = msUntilStart / (1000 * 60 * 60 * 24);

    if (daysUntilStart <= 7) {
      await connection.rollback();
      return res.status(400).json({
        error:
          'Reservations within 7 days of the rental start date cannot be cancelled self-serve. Please contact LENSORA support.',
      });
    }

    await connection.query(
      `UPDATE bookings
       SET status = 'cancelled'
       WHERE id = ?`,
      [bookingId]
    );

    if (paidAmount > 0) {
      await connection.query(
        `UPDATE security_deposits
         SET refund_amount = deposit_amount, refund_status = 'refunded'
         WHERE booking_id = ?`,
        [bookingId]
      );
      await connection.query(
        `UPDATE payments
         SET payment_status = 'refunded'
         WHERE booking_id = ?`,
        [bookingId]
      );
    }

    await connection.commit();

    res.json({
      message:
        paidAmount > 0
          ? 'Reservation cancelled and deposit/payment marked for refund'
          : 'Reservation cancelled successfully',
      booking_id: bookingId,
      status: 'cancelled',
    });
  } catch (err) {
    await connection.rollback();
    console.error('Cancel booking error:', err);
    res.status(500).json({ error: 'Failed to cancel reservation' });
  } finally {
    connection.release();
  }
});

module.exports = router;