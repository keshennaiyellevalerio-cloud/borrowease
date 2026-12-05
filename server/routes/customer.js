const express = require('express');
const router = express.Router();
const pool = require('../db');
const { authenticateToken } = require('./auth');

async function ensureWishlistId(connectionOrPool, userId) {
  const [[existing]] = await connectionOrPool.query(
    'SELECT id FROM wishlists WHERE user_id = ? LIMIT 1',
    [userId]
  );
  if (existing) return existing.id;

  const [ins] = await connectionOrPool.query(
    'INSERT INTO wishlists (user_id) VALUES (?)',
    [userId]
  );
  return ins.insertId;
}

// GET /api/customer/wishlist
router.get('/wishlist', authenticateToken, async (req, res) => {
  try {
    const wishlistId = await ensureWishlistId(pool, req.user.id);
    const [items] = await pool.query(
      `SELECT
        wi.id AS wishlist_item_id,
        wi.equipment_id,
        wi.created_at AS saved_at,
        e.name,
        e.brand,
        e.category,
        e.daily_rate,
        e.security_deposit,
        e.available_quantity,
        e.total_quantity,
        e.status,
        e.image_url
       FROM wishlist_items wi
       JOIN equipment e ON e.id = wi.equipment_id
       WHERE wi.wishlist_id = ? AND e.is_active = 1
       ORDER BY wi.created_at DESC`,
      [wishlistId]
    );
    res.json(items);
  } catch (err) {
    console.error('Get wishlist error:', err);
    res.status(500).json({ error: 'Failed to load wishlist' });
  }
});

// POST /api/customer/wishlist/:equipmentId
router.post('/wishlist/:equipmentId', authenticateToken, async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const equipmentId = Number(req.params.equipmentId);
    if (!Number.isInteger(equipmentId) || equipmentId <= 0) {
      return res.status(400).json({ error: 'Invalid equipment ID' });
    }

    await connection.beginTransaction();

    const [[gear]] = await connection.query(
      'SELECT id, name FROM equipment WHERE id = ? AND is_active = 1',
      [equipmentId]
    );
    if (!gear) {
      await connection.rollback();
      return res.status(404).json({ error: 'Equipment not found' });
    }

    const wishlistId = await ensureWishlistId(connection, req.user.id);
    const [[existingItem]] = await connection.query(
      'SELECT id FROM wishlist_items WHERE wishlist_id = ? AND equipment_id = ? LIMIT 1',
      [wishlistId, equipmentId]
    );

    if (!existingItem) {
      await connection.query(
        'INSERT INTO wishlist_items (wishlist_id, equipment_id) VALUES (?, ?)',
        [wishlistId, equipmentId]
      );
    }

    await connection.commit();
    res.status(201).json({ message: `${gear.name} saved to wishlist`, equipment_id: equipmentId });
  } catch (err) {
    await connection.rollback();
    console.error('Add wishlist item error:', err);
    res.status(500).json({ error: 'Failed to save item to wishlist' });
  } finally {
    connection.release();
  }
});

// DELETE /api/customer/wishlist/:equipmentId
router.delete('/wishlist/:equipmentId', authenticateToken, async (req, res) => {
  try {
    const equipmentId = Number(req.params.equipmentId);
    if (!Number.isInteger(equipmentId) || equipmentId <= 0) {
      return res.status(400).json({ error: 'Invalid equipment ID' });
    }

    const [[wishlist]] = await pool.query(
      'SELECT id FROM wishlists WHERE user_id = ? LIMIT 1',
      [req.user.id]
    );
    if (!wishlist) {
      return res.json({ message: 'Removed from wishlist' });
    }

    await pool.query(
      'DELETE FROM wishlist_items WHERE wishlist_id = ? AND equipment_id = ?',
      [wishlist.id, equipmentId]
    );

    res.json({ message: 'Removed from wishlist', equipment_id: equipmentId });
  } catch (err) {
    console.error('Remove wishlist item error:', err);
    res.status(500).json({ error: 'Failed to remove item from wishlist' });
  }
});

// GET /api/customer/reviews (Customer's eligible completed bookings + submitted reviews)
router.get('/reviews', authenticateToken, async (req, res) => {
  try {
    const [eligibleBookings] = await pool.query(
      `SELECT
        b.id AS booking_id,
        b.booking_ref,
        b.status,
        b.end_date,
        bd.equipment_id,
        e.name AS equipment_name,
        e.brand AS equipment_brand,
        e.image_url AS equipment_image,
        r.id AS existing_review_id
       FROM bookings b
       JOIN booking_details bd ON bd.booking_id = b.id
       JOIN equipment e ON e.id = bd.equipment_id
       LEFT JOIN reviews r ON r.booking_id = b.id AND r.user_id = b.user_id
       WHERE b.user_id = ? AND b.status IN ('completed', 'returned')
       ORDER BY b.end_date DESC`,
      [req.user.id]
    );

    const [submittedReviews] = await pool.query(
      `SELECT
        r.id,
        r.equipment_id,
        r.booking_id,
        r.rating,
        r.comment,
        r.is_hidden,
        r.admin_reply,
        r.created_at,
        b.booking_ref,
        e.name AS equipment_name,
        e.brand AS equipment_brand,
        e.image_url AS equipment_image
       FROM reviews r
       JOIN equipment e ON e.id = r.equipment_id
       LEFT JOIN bookings b ON b.id = r.booking_id
       WHERE r.user_id = ?
       ORDER BY r.created_at DESC`,
      [req.user.id]
    );

    res.json({
      eligible_bookings: eligibleBookings,
      reviews: submittedReviews,
    });
  } catch (err) {
    console.error('Get customer reviews error:', err);
    res.status(500).json({ error: 'Failed to load reviews' });
  }
});

// POST /api/customer/reviews (Submit review for a completed rental)
router.post('/reviews', authenticateToken, async (req, res) => {
  try {
    const { booking_id, rating, comment } = req.body;
    const bookingId = Number(booking_id);
    const stars = Number(rating);
    const cleanComment = String(comment || '').trim();

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return res.status(400).json({ error: 'A completed rental booking is required' });
    }
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5 stars' });
    }
    if (!cleanComment) {
      return res.status(400).json({ error: 'Please enter a review comment' });
    }

    const [[booking]] = await pool.query(
      `SELECT b.id, b.user_id, b.status, bd.equipment_id
       FROM bookings b
       JOIN booking_details bd ON bd.booking_id = b.id
       WHERE b.id = ? AND b.user_id = ?
       LIMIT 1`,
      [bookingId, req.user.id]
    );

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found for your account' });
    }

    if (!['completed', 'returned'].includes(String(booking.status || '').toLowerCase())) {
      return res.status(400).json({
        error: 'You can only review equipment after completing a rental',
      });
    }

    const [[duplicate]] = await pool.query(
      'SELECT id FROM reviews WHERE booking_id = ? AND user_id = ? LIMIT 1',
      [bookingId, req.user.id]
    );
    if (duplicate) {
      return res.status(409).json({ error: 'You have already submitted a review for this rental' });
    }

    const [inserted] = await pool.query(
      `INSERT INTO reviews (equipment_id, booking_id, user_id, rating, comment, is_hidden)
       VALUES (?, ?, ?, ?, ?, 0)`,
      [booking.equipment_id, bookingId, req.user.id, stars, cleanComment]
    );

    res.status(201).json({
      message: 'Review submitted successfully',
      review_id: inserted.insertId,
    });
  } catch (err) {
    console.error('Submit review error:', err);
    res.status(500).json({ error: 'Failed to submit review' });
  }
});

// GET /api/customer/chat (Load customer's conversation with LENSORA Studio & mark admin messages read)
router.get('/chat', authenticateToken, async (req, res) => {
  try {
    const customerId = req.user.id;

    await pool.query(
      `UPDATE chat_messages
       SET is_read = 1
       WHERE customer_id = ? AND sender_role = 'admin' AND is_read = 0`,
      [customerId]
    );

    const [messages] = await pool.query(
      `SELECT
        m.id,
        m.customer_id,
        m.sender_role,
        m.sender_name,
        m.equipment_id,
        m.message,
        m.is_read,
        m.created_at,
        e.name AS equipment_name
       FROM chat_messages m
       LEFT JOIN equipment e ON e.id = m.equipment_id
       WHERE m.customer_id = ?
       ORDER BY m.created_at ASC, m.id ASC`,
      [customerId]
    );

    res.json({ messages });
  } catch (err) {
    console.error('Get customer chat error:', err);
    res.status(500).json({ error: 'Failed to load chat messages' });
  }
});

// POST /api/customer/chat (Send a message to LENSORA Studio)
router.post('/chat', authenticateToken, async (req, res) => {
  try {
    const cleanMessage = String(req.body?.message || '').trim();
    const rawEquipmentId = req.body?.equipment_id ? Number(req.body.equipment_id) : null;
    const equipmentId =
      Number.isInteger(rawEquipmentId) && rawEquipmentId > 0 ? rawEquipmentId : null;

    if (!cleanMessage) {
      return res.status(400).json({ error: 'Please enter a message' });
    }

    const [[userRow]] = await pool.query(
      'SELECT full_name, email FROM users WHERE id = ? LIMIT 1',
      [req.user.id]
    );
    const senderName = userRow?.full_name || userRow?.email || req.user.email || 'Customer';

    const [inserted] = await pool.query(
      `INSERT INTO chat_messages (customer_id, sender_role, sender_name, equipment_id, message, is_read)
       VALUES (?, 'customer', ?, ?, ?, 0)`,
      [req.user.id, senderName, equipmentId, cleanMessage]
    );

    const [[created]] = await pool.query(
      `SELECT
        m.id,
        m.customer_id,
        m.sender_role,
        m.sender_name,
        m.equipment_id,
        m.message,
        m.is_read,
        m.created_at,
        e.name AS equipment_name
       FROM chat_messages m
       LEFT JOIN equipment e ON e.id = m.equipment_id
       WHERE m.id = ?`,
      [inserted.insertId]
    );

    res.status(201).json(created);
  } catch (err) {
    console.error('Send customer chat error:', err);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

module.exports = router;