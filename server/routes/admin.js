const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const pool = require('../db');
const { authenticateToken } = require('./auth');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'equipment');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_SAMPLE_SHOTS = 6;

const ALLOWED_MIME_TYPES = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
};

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const ALLOWED_EQUIPMENT_STATUSES = new Set([
  'Available',
  'Reserved',
  'Rented',
  'Under Maintenance',
  'Damaged',
  'Unavailable',
]);

const ALLOWED_EQUIPMENT_CONDITIONS = new Set([
  'Excellent',
  'Good',
  'Fair',
  'Damaged',
]);

const ALLOWED_BOOKING_STATUSES = new Set([
  'pending',
  'approved',
  'preparing',
  'rejected',
  'ready_for_pickup',
  'out_for_delivery',
  'active',
  'completed',
  'cancelled',
  'overdue',
]);

const ALLOWED_DELIVERY_STATUSES = new Set([
  'pending',
  'preparing',
  'dispatched',
  'in_transit',
  'delivered',
  'returned_to_store',
]);

const DELIVERY_STATUS_ALIASES = {
  ready_for_pickup: 'preparing',
  out_for_delivery: 'dispatched',
  picked_up: 'delivered',
};

function normalizeEquipmentStatus(rawStatus, fallback = 'Available') {
  if (!rawStatus) return fallback;
  const val = String(rawStatus).trim();

  if (ALLOWED_EQUIPMENT_STATUSES.has(val)) {
    return val;
  }

  const map = {
    maintenance: 'Under Maintenance',
    'under maintenance': 'Under Maintenance',
    'in maintenance': 'Under Maintenance',
    'fully rented': 'Rented',
    'out of stock': 'Unavailable',
    inactive: 'Unavailable',
  };

  return map[val.toLowerCase()] || fallback;
}

function normalizeEquipmentCondition(rawCondition, fallback = 'Good') {
  if (!rawCondition) return fallback;
  const val = String(rawCondition).trim();

  if (ALLOWED_EQUIPMENT_CONDITIONS.has(val)) {
    return val;
  }

  const map = {
    'under maintenance': 'Fair',
    maintenance: 'Fair',
    'in maintenance': 'Fair',
    poor: 'Fair',
    broken: 'Damaged',
  };

  return map[val.toLowerCase()] || fallback;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const validMime = Object.prototype.hasOwnProperty.call(ALLOWED_MIME_TYPES, file.mimetype);
    const validExt = ['.jpg', '.jpeg', '.png'].includes(ext);
    if (!validMime || !validExt) {
      return cb(new Error('Unsupported file format. Only PNG, JPG, and JPEG images are allowed.'));
    }
    cb(null, true);
  },
});

function handleImageUploadMiddleware(req, res, next) {
  upload.single('image')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Image file size must be 5 MB or smaller.' });
      }
      return res.status(400).json({ error: err.message || 'Invalid image upload.' });
    }
    if (err) {
      return res.status(400).json({ error: err.message || 'Unsupported image file.' });
    }
    next();
  });
}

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

async function replaceEquipmentSampleShots(equipmentId, shots) {
  const list = Array.isArray(shots) ? shots.slice(0, MAX_SAMPLE_SHOTS) : [];
  await pool.query('DELETE FROM sample_shots WHERE equipment_id = ?', [equipmentId]);

  for (const shot of list) {
    const rawUrl = typeof shot === 'string' ? shot : shot?.image_url || shot?.url;
    const cleanUrl = rawUrl ? String(rawUrl).trim() : '';
    if (!cleanUrl) continue;

    const cleanType = String(shot?.photo_type || '').trim();
    const safePhotoType =
      !cleanType || cleanType.toLowerCase() === 'sample shot' ? 'Portrait' : cleanType;

    await pool.query(
      'INSERT INTO sample_shots (equipment_id, photo_type, caption, image_url) VALUES (?, ?, ?, ?)',
      [equipmentId, safePhotoType, shot?.caption || null, cleanUrl]
    );
  }
}

router.use(authenticateToken, requireAdmin);

// POST /api/admin/equipment/upload-image
router.post('/equipment/upload-image', handleImageUploadMiddleware, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a PNG, JPG, or JPEG image file.' });
    }

    const ext = ALLOWED_MIME_TYPES[req.file.mimetype] || '.jpg';
    const uniqueName = `gear-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
    const fullPath = path.join(UPLOAD_DIR, uniqueName);

    await fs.promises.writeFile(fullPath, req.file.buffer);
    const imageUrl = `/uploads/equipment/${uniqueName}`;

    await logActivity(req.user.id, 'Image Uploaded', `Uploaded equipment image (${uniqueName})`);
    res.status(201).json({
      image_url: imageUrl,
      filename: uniqueName,
      size: req.file.size,
      message: 'Equipment image uploaded successfully',
    });
  } catch (err) {
    console.error('Upload equipment image error:', err);
    res.status(500).json({ error: 'Failed to save uploaded image' });
  }
});

// GET /api/admin/overview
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
        COUNT(*) AS total_items,
        COALESCE(SUM(total_quantity), 0) AS total_units,
        COALESCE(SUM(available_quantity), 0) AS available_units,
        COALESCE(SUM(GREATEST(total_quantity - available_quantity, 0)), 0) AS rented_units,
        SUM(status IN ('Under Maintenance', 'Maintenance') OR equipment_condition = 'Under Maintenance') AS maintenance_items
       FROM equipment
       WHERE is_active = 1`
    );

    const [popularGear] = await pool.query(
      `SELECT e.id, e.name, e.brand, e.category, e.image_url, e.available_quantity, e.total_quantity,
              COUNT(bd.id) AS rental_count
       FROM equipment e
       LEFT JOIN booking_details bd ON bd.equipment_id = e.id
       WHERE e.is_active = 1
       GROUP BY e.id
       ORDER BY rental_count DESC, e.id ASC
       LIMIT 6`
    );

    const [lowAvailabilityGear] = await pool.query(
      `SELECT id, item_code, name, brand, category, image_url, available_quantity, total_quantity, status
       FROM equipment
       WHERE is_active = 1
         AND (available_quantity <= 1 OR available_quantity < total_quantity)
       ORDER BY available_quantity ASC, name ASC
       LIMIT 6`
    );

    const [categoryBreakdown] = await pool.query(
      `SELECT category,
              COUNT(*) AS item_count,
              COALESCE(SUM(total_quantity), 0) AS total_units,
              COALESCE(SUM(available_quantity), 0) AS available_units
       FROM equipment
       WHERE is_active = 1
       GROUP BY category
       ORDER BY total_units DESC`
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
        total_items: Number(gearCounts.total_items || 0),
        total_units: Number(gearCounts.total_units || 0),
        available_units: Number(gearCounts.available_units || 0),
        rented_units: Number(gearCounts.rented_units || 0),
        maintenance_items: Number(gearCounts.maintenance_items || 0),
      },
      charts: {
        popular_gear: popularGear,
        low_availability_gear: lowAvailabilityGear,
        category_breakdown: categoryBreakdown,
      },
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load admin overview' });
  }
});

// ==================== EQUIPMENT CRUD & DETAILS ====================

// GET /api/admin/equipment
router.get('/equipment', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM equipment ORDER BY created_at DESC');
    res.json(rows);
  } catch (err) {
    console.error('Admin get equipment error:', err);
    res.status(500).json({ error: 'Failed to load equipment inventory' });
  }
});

// GET /api/admin/equipment/:id/details
router.get('/equipment/:id/details', async (req, res) => {
  try {
    const gearId = Number(req.params.id);
    const [[item]] = await pool.query('SELECT * FROM equipment WHERE id = ?', [gearId]);
    if (!item) {
      return res.status(404).json({ error: 'Equipment item not found' });
    }

    const [bookingHistory] = await pool.query(
      `SELECT
        b.id, b.booking_ref, b.start_date, b.end_date, b.status, b.total_amount_due, b.fulfillment_type,
        bd.quantity,
        u.full_name AS customer_name, u.email AS customer_email
       FROM booking_details bd
       JOIN bookings b ON b.id = bd.booking_id
       JOIN users u ON u.id = b.user_id
       WHERE bd.equipment_id = ?
       ORDER BY b.created_at DESC
       LIMIT 25`,
      [gearId]
    );

    const [maintenanceHistory] = await pool.query(
      `SELECT
        er.id, er.booking_id, er.return_condition, er.missing_accessories,
        er.late_fee, er.additional_charges, er.inspection_notes, er.actual_return_date AS created_at,
        b.booking_ref,
        u.full_name AS inspected_by_name
       FROM equipment_returns er
       LEFT JOIN bookings b ON b.id = er.booking_id
       LEFT JOIN users u ON u.id = er.inspected_by
       WHERE er.equipment_id = ?
       ORDER BY er.actual_return_date DESC`,
      [gearId]
    );

    const [reviews] = await pool.query(
      `SELECT
        r.id, r.rating, r.comment, r.created_at,
        u.full_name AS reviewer_name
       FROM reviews r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE r.equipment_id = ?
       ORDER BY r.created_at DESC`,
      [gearId]
    );

    const [sampleShots] = await pool.query(
      `SELECT id, photo_type, caption, image_url, created_at
       FROM sample_shots
       WHERE equipment_id = ?
       ORDER BY id ASC
       LIMIT 6`,
      [gearId]
    );

    res.json({
      equipment: item,
      booking_history: bookingHistory,
      maintenance_history: maintenanceHistory,
      reviews,
      sample_shots: sampleShots,
    });
  } catch (err) {
    console.error('Admin equipment details error:', err);
    res.status(500).json({ error: 'Failed to load equipment details' });
  }
});

// POST /api/admin/equipment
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
      available_quantity,
      equipment_condition = 'Excellent',
      status = 'Available',
      image_url,
      sample_shots,
    } = req.body;

    if (!item_code || !brand || !name || !category || daily_rate === undefined) {
      return res.status(400).json({ error: 'Item code, brand, name, category, and daily rate are required' });
    }

    const totalQty = Math.max(1, Number(total_quantity) || 1);
    const availQty =
      available_quantity !== undefined && available_quantity !== ''
        ? Math.max(0, Math.min(totalQty, Number(available_quantity) || 0))
        : totalQty;

    const cleanImage = image_url && String(image_url).trim() ? String(image_url).trim() : null;
    const cleanStatus = normalizeEquipmentStatus(status, 'Available');
    const cleanCondition = normalizeEquipmentCondition(equipment_condition, 'Excellent');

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
        availQty,
        cleanCondition,
        cleanStatus,
        cleanImage,
      ]
    );

    if (Array.isArray(sample_shots)) {
      await replaceEquipmentSampleShots(result.insertId, sample_shots);
    }

    await logActivity(
      req.user.id,
      'Equipment Added',
      `Added ${brand.trim()} ${name.trim()} (${item_code.trim().toUpperCase()}) · Total: ${totalQty}, Available: ${availQty}, Status: ${cleanStatus}`
    );
    res.status(201).json({ id: result.insertId, message: 'Equipment added successfully' });
  } catch (err) {
    console.error('Create equipment error:', err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'An item with this item code already exists' });
    }
    res.status(500).json({ error: 'Failed to add equipment' });
  }
});

// PUT /api/admin/equipment/:id
router.put('/equipment/:id', async (req, res) => {
  try {
    const gearId = Number(req.params.id);
    const [[existing]] = await pool.query('SELECT * FROM equipment WHERE id = ?', [gearId]);
    if (!existing) {
      return res.status(404).json({ error: 'Equipment item not found' });
    }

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
      sample_shots,
    } = req.body;

    const nextTotal = total_quantity !== undefined ? Math.max(1, Number(total_quantity)) : existing.total_quantity;
    const nextAvail =
      available_quantity !== undefined
        ? Math.max(0, Math.min(nextTotal, Number(available_quantity)))
        : existing.available_quantity;
    const nextStatus = normalizeEquipmentStatus(status, existing.status);
    const nextCondition =
      equipment_condition !== undefined
        ? normalizeEquipmentCondition(equipment_condition, existing.equipment_condition)
        : normalizeEquipmentCondition(existing.equipment_condition, 'Good');
    const nextImage =
      image_url !== undefined ? (String(image_url).trim() ? String(image_url).trim() : null) : existing.image_url;
    const nextActive =
      is_active !== undefined ? (is_active ? 1 : 0) : nextStatus === 'Unavailable' ? 0 : 1;

    await pool.query(
      `UPDATE equipment SET
        item_code = ?, brand = ?, name = ?, category = ?, description = ?,
        sensor_info = ?, resolution = ?, lens_compatibility = ?, included_accessories = ?,
        daily_rate = ?, security_deposit = ?, total_quantity = ?, available_quantity = ?,
        equipment_condition = ?, status = ?, image_url = ?, is_active = ?
       WHERE id = ?`,
      [
        (item_code || existing.item_code).trim().toUpperCase(),
        (brand || existing.brand).trim(),
        (name || existing.name).trim(),
        category || existing.category,
        description !== undefined ? description || null : existing.description,
        sensor_info !== undefined ? sensor_info || null : existing.sensor_info,
        resolution !== undefined ? resolution || null : existing.resolution,
        lens_compatibility !== undefined ? lens_compatibility || null : existing.lens_compatibility,
        included_accessories !== undefined ? included_accessories || null : existing.included_accessories,
        daily_rate !== undefined ? Number(daily_rate) : Number(existing.daily_rate),
        security_deposit !== undefined ? Number(security_deposit || 0) : Number(existing.security_deposit || 0),
        nextTotal,
        nextAvail,
        nextCondition,
        nextStatus,
        nextImage,
        nextActive,
        gearId,
      ]
    );

    if (Array.isArray(sample_shots)) {
      await replaceEquipmentSampleShots(gearId, sample_shots);
    }

    const targetLabel = `${(name || existing.name).trim()} (#${gearId})`;
    const changes = [];
    if (nextTotal !== Number(existing.total_quantity) || nextAvail !== Number(existing.available_quantity)) {
      changes.push(`Quantity changed (${existing.available_quantity}/${existing.total_quantity} → ${nextAvail}/${nextTotal})`);
    }
    if (nextStatus !== existing.status) {
      changes.push(`Status changed (${existing.status} → ${nextStatus})`);
    }
    if (nextImage !== existing.image_url) {
      changes.push(nextImage ? 'Image updated' : 'Image removed');
    }

    if (changes.length > 0) {
      await logActivity(req.user.id, 'Equipment Updated', `${targetLabel}: ${changes.join(' · ')}`);
    } else {
      await logActivity(req.user.id, 'Equipment Edited', `Edited specifications/pricing for ${targetLabel}`);
    }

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
    const [[existing]] = await pool.query('SELECT id, name, brand, item_code FROM equipment WHERE id = ?', [gearId]);
    if (!existing) {
      return res.status(404).json({ error: 'Equipment item not found' });
    }

    const [[activeBooking]] = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM booking_details bd
       JOIN bookings b ON b.id = bd.booking_id
       WHERE bd.equipment_id = ?
         AND b.status IN ('pending', 'approved', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'active', 'overdue')`,
      [gearId]
    );

    if (Number(activeBooking?.cnt || 0) > 0) {
      return res.status(409).json({
        error: 'Cannot delete equipment with active or pending reservations. Mark it Inactive instead.',
      });
    }

    await pool.query('DELETE FROM equipment WHERE id = ?', [gearId]);
    await logActivity(
      req.user.id,
      'Equipment Deleted',
      `Deleted ${existing.brand ? `${existing.brand} ` : ''}${existing.name} (#${gearId})`
    );
    res.json({ message: 'Equipment deleted' });
  } catch (err) {
    console.error('Delete equipment error:', err);
    res.status(400).json({
      error: 'Cannot delete equipment with existing booking history. Set its status to Inactive instead.',
    });
  }
});

// POST /api/admin/equipment/:id/sample-shots
router.post('/equipment/:id/sample-shots', async (req, res) => {
  try {
    const gearId = Number(req.params.id);
    const { photo_type = 'Portrait', caption, image_url } = req.body;
    if (!image_url) {
      return res.status(400).json({ error: 'Image URL is required' });
    }

    const [[countRow]] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM sample_shots WHERE equipment_id = ?',
      [gearId]
    );
    if (Number(countRow?.cnt || 0) >= MAX_SAMPLE_SHOTS) {
      return res.status(400).json({ error: `Maximum of ${MAX_SAMPLE_SHOTS} sample shots allowed per camera.` });
    }

    const cleanType = String(photo_type || '').trim();
    const safePhotoType =
      !cleanType || cleanType.toLowerCase() === 'sample shot' ? 'Portrait' : cleanType;

    const [result] = await pool.query(
      'INSERT INTO sample_shots (equipment_id, photo_type, caption, image_url) VALUES (?, ?, ?, ?)',
      [gearId, safePhotoType, caption || null, image_url.trim()]
    );
    await logActivity(req.user.id, 'Added Sample Shot', `Added ${safePhotoType} sample shot for gear #${gearId}`);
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
        e.name AS equipment_name, e.brand AS equipment_brand, e.image_url AS equipment_image,
        p.id AS payment_id, p.amount_paid, p.payment_method, p.payment_status, p.notes AS payment_notes,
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

// PATCH /api/admin/bookings/:id/status
router.patch('/bookings/:id/status', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const bookingId = Number(req.params.id);
    const { status, delivery_status } = req.body;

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

    if (
      ['approved', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'active'].includes(booking.status) &&
      ['rejected', 'cancelled'].includes(status) &&
      detail
    ) {
      await connection.query(
        'UPDATE equipment SET available_quantity = LEAST(total_quantity, available_quantity + ?) WHERE id = ?',
        [detail.quantity, detail.equipment_id]
      );
    }

    const nextBookingStatus =
      status && ALLOWED_BOOKING_STATUSES.has(status) ? status : booking.status;

    let nextDeliveryStatus = null;
    if (delivery_status) {
      const mappedDelivery = DELIVERY_STATUS_ALIASES[delivery_status] || delivery_status;
      if (ALLOWED_DELIVERY_STATUSES.has(mappedDelivery)) {
        nextDeliveryStatus = mappedDelivery;
      }
    }

    await connection.query(
      'UPDATE bookings SET status = ?, delivery_status = COALESCE(?, delivery_status) WHERE id = ?',
      [nextBookingStatus, nextDeliveryStatus, bookingId]
    );

    await connection.commit();
    await logActivity(
      req.user.id,
      'Updated Booking Status',
      `Booking ${booking.booking_ref} marked as ${nextBookingStatus}${
        nextDeliveryStatus ? ` (${nextDeliveryStatus})` : ''
      }`
    );
    res.json({ message: `Booking updated to ${nextBookingStatus}` });
  } catch (err) {
    await connection.rollback();
    console.error('Update booking status error:', err);
    res.status(500).json({ error: err.sqlMessage || 'Failed to update booking status' });
  } finally {
    connection.release();
  }
});

// POST /api/admin/bookings/:id/return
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
    await logActivity(
      req.user.id,
      'Maintenance / Return Recorded',
      `Inspected return for ${booking.booking_ref} (${return_condition}) · Refund: ₱${Number(deposit_refund_amount || 0).toLocaleString()}`
    );
    res.json({ message: 'Equipment return and deposit inspection recorded' });
  } catch (err) {
    await connection.rollback();
    console.error('Return inspection error:', err);
    res.status(500).json({ error: 'Failed to process return' });
  } finally {
    connection.release();
  }
});

// POST /api/admin/bookings/:id/payment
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

// POST /api/admin/bookings/:id/refund
router.post('/bookings/:id/refund', async (req, res) => {
  try {
    const bookingId = Number(req.params.id);
    const { refund_amount, refund_status = 'refunded' } = req.body;

    const [[depositRow]] = await pool.query(
      'SELECT deposit_amount FROM security_deposits WHERE booking_id = ?',
      [bookingId]
    );
    const finalRefundAmount =
      refund_amount !== undefined && refund_amount !== null
        ? Number(refund_amount || 0)
        : Number(depositRow?.deposit_amount || 0);

    await pool.query(
      `UPDATE security_deposits
       SET refund_amount = ?, refund_status = ?, refunded_at = NOW()
       WHERE booking_id = ?`,
      [finalRefundAmount, refund_status, bookingId]
    );

    await logActivity(
      req.user.id,
      'Refunded Security Deposit',
      `Refunded ₱${finalRefundAmount.toLocaleString()} deposit for booking #${bookingId}`
    );
    res.json({ message: 'Security deposit refund recorded' });
  } catch (err) {
    console.error('Refund deposit error:', err);
    res.status(500).json({ error: 'Failed to refund security deposit' });
  }
});

// ==================== STUDIO CHAT INBOX ====================

// GET /api/admin/chat/threads
router.get('/chat/threads', async (req, res) => {
  try {
    const [threads] = await pool.query(
      `SELECT
        u.id AS customer_id,
        u.full_name AS customer_name,
        u.email AS customer_email,
        (SELECT message
         FROM chat_messages
         WHERE customer_id = u.id
         ORDER BY id DESC
         LIMIT 1) AS last_message,
        (SELECT created_at
         FROM chat_messages
         WHERE customer_id = u.id
         ORDER BY id DESC
         LIMIT 1) AS last_message_at,
        (SELECT COUNT(*)
         FROM chat_messages
         WHERE customer_id = u.id AND sender_role = 'customer' AND is_read = 0) AS unread_count
       FROM users u
       WHERE EXISTS (
         SELECT 1 FROM chat_messages m WHERE m.customer_id = u.id
       )
       ORDER BY last_message_at DESC, u.id DESC`
    );

    res.json({
      threads: threads.map((t) => ({
        ...t,
        unread_count: Number(t.unread_count || 0),
      })),
    });
  } catch (err) {
    console.error('Admin get chat threads error:', err);
    res.status(500).json({ error: 'Failed to load chat threads' });
  }
});

// GET /api/admin/chat/threads/:customerId
router.get('/chat/threads/:customerId', async (req, res) => {
  try {
    const customerId = Number(req.params.customerId);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      return res.status(400).json({ error: 'Invalid customer ID' });
    }

    await pool.query(
      `UPDATE chat_messages
       SET is_read = 1
       WHERE customer_id = ? AND sender_role = 'customer' AND is_read = 0`,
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
    console.error('Admin get chat thread messages error:', err);
    res.status(500).json({ error: 'Failed to load conversation' });
  }
});

// POST /api/admin/chat/threads/:customerId
router.post('/chat/threads/:customerId', async (req, res) => {
  try {
    const customerId = Number(req.params.customerId);
    const cleanMessage = String(req.body?.message || '').trim();

    if (!Number.isInteger(customerId) || customerId <= 0) {
      return res.status(400).json({ error: 'Invalid customer ID' });
    }
    if (!cleanMessage) {
      return res.status(400).json({ error: 'Please enter a reply message' });
    }

    const [[customer]] = await pool.query(
      'SELECT id FROM users WHERE id = ? LIMIT 1',
      [customerId]
    );
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    const [inserted] = await pool.query(
      `INSERT INTO chat_messages (customer_id, sender_role, sender_name, message, is_read)
       VALUES (?, 'admin', 'LENSORA Studio', ?, 0)`,
      [customerId, cleanMessage]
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
    console.error('Admin send chat reply error:', err);
    res.status(500).json({ error: 'Failed to send studio reply' });
  }
});

// ==================== CUSTOMERS & LOGS ====================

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