const express = require('express');
const db = require('../db');

const router = express.Router();

function queryDb(sql, params = []) {
  return new Promise((resolve, reject) => {
    if (typeof db.promise === 'function') {
      db.promise()
        .query(sql, params)
        .then(([rows]) => resolve(rows))
        .catch(reject);
      return;
    }

    const maybePromise = db.query(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });

    if (maybePromise && typeof maybePromise.then === 'function') {
      maybePromise.then(([rows]) => resolve(rows)).catch(reject);
    }
  });
}

// Convert HTML datetime-local ("2026-12-05T14:30") to MySQL DATETIME ("2026-12-05 14:30:00")
function toMySQLDateTime(value) {
  if (!value) return null;
  const cleaned = String(value).replace('T', ' ').trim();
  return cleaned.length === 16 ? `${cleaned}:00` : cleaned;
}

// GET /api/borrow/my/:userId — fetch a borrower's requests joined with equipment info
router.get('/my/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    const rows = await queryDb(
      `SELECT 
         br.id,
         br.user_id,
         br.equipment_id,
         br.quantity,
         br.purpose,
         br.borrow_date,
         br.due_date,
         br.status,
         br.created_at,
         e.item_code,
         e.name AS equipment_name,
         e.category,
         e.location
       FROM borrow_requests br
       JOIN equipment e ON br.equipment_id = e.id
       WHERE br.user_id = ?
       ORDER BY br.created_at DESC`,
      [userId]
    );
    return res.json(rows);
  } catch (err) {
    console.error('Fetch my requests error:', err);
    return res.status(500).json({ message: 'Failed to load your borrow requests.' });
  }
});

// POST /api/borrow — create a new borrow request with borrow & return date/time
router.post('/', async (req, res) => {
  const {
    user_id,
    equipment_id,
    quantity = 1,
    purpose = '',
    borrow_date = null,
    due_date = null,
  } = req.body;

  if (!user_id || !equipment_id) {
    return res.status(400).json({ message: 'User and equipment are required.' });
  }

  const formattedBorrow = toMySQLDateTime(borrow_date);
  const formattedDue = toMySQLDateTime(due_date);

  if (!formattedBorrow || !formattedDue) {
    return res.status(400).json({ message: 'Please select both borrow date/time and return date/time.' });
  }

  if (new Date(formattedDue) <= new Date(formattedBorrow)) {
    return res.status(400).json({ message: 'Return date & time must be after the borrow date & time.' });
  }

  try {
    const equipRows = await queryDb('SELECT * FROM equipment WHERE id = ?', [equipment_id]);
    if (equipRows.length === 0) {
      return res.status(404).json({ message: 'Equipment not found.' });
    }

    const item = equipRows[0];
    const avail = item.available_quantity ?? item.total_quantity ?? 0;

    if (item.status !== 'available' || avail < Number(quantity)) {
      return res.status(400).json({ message: 'This item is currently unavailable in that quantity.' });
    }

    const result = await queryDb(
      `INSERT INTO borrow_requests 
         (user_id, equipment_id, quantity, purpose, borrow_date, due_date, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [user_id, equipment_id, Number(quantity), purpose.trim(), formattedBorrow, formattedDue]
    );

    return res.status(201).json({
      id: result.insertId,
      message: 'Borrow request submitted for approval.',
    });
  } catch (err) {
    console.error('Create borrow request error:', err);
    return res.status(500).json({ message: 'Could not submit borrow request.' });
  }
});

// PUT /api/borrow/:id — allow borrower to edit a request ONLY while status is 'pending'
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { user_id, quantity = 1, purpose = '', borrow_date, due_date } = req.body;

  const formattedBorrow = toMySQLDateTime(borrow_date);
  const formattedDue = toMySQLDateTime(due_date);

  if (!formattedBorrow || !formattedDue) {
    return res.status(400).json({ message: 'Please provide both borrow and return date/time.' });
  }

  if (new Date(formattedDue) <= new Date(formattedBorrow)) {
    return res.status(400).json({ message: 'Return date & time must be after the borrow date & time.' });
  }

  try {
    const rows = await queryDb(
      `SELECT br.*, e.available_quantity, e.total_quantity 
       FROM borrow_requests br
       JOIN equipment e ON br.equipment_id = e.id
       WHERE br.id = ?`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Request not found.' });
    }

    const existing = rows[0];
    if (user_id && Number(existing.user_id) !== Number(user_id)) {
      return res.status(403).json({ message: 'You can only edit your own requests.' });
    }
    if (existing.status !== 'pending') {
      return res.status(400).json({
        message: 'This request has already been reviewed by an admin and can no longer be edited.',
      });
    }

    const maxStock = existing.available_quantity ?? existing.total_quantity ?? 1;
    if (Number(quantity) < 1 || Number(quantity) > maxStock) {
      return res.status(400).json({ message: `Quantity must be between 1 and ${maxStock}.` });
    }

    await queryDb(
      `UPDATE borrow_requests
       SET quantity = ?, purpose = ?, borrow_date = ?, due_date = ?
       WHERE id = ? AND status = 'pending'`,
      [Number(quantity), purpose.trim(), formattedBorrow, formattedDue, id]
    );

    return res.json({ message: 'Borrow request updated.' });
  } catch (err) {
    console.error('Update borrow request error:', err);
    return res.status(500).json({ message: 'Could not update borrow request.' });
  }
});

// DELETE /api/borrow/:id — allow borrower to cancel a request ONLY while status is 'pending'
router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  const userId = req.query.user_id;

  try {
    const rows = await queryDb('SELECT * FROM borrow_requests WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Request not found.' });
    }

    const existing = rows[0];
    if (userId && Number(existing.user_id) !== Number(userId)) {
      return res.status(403).json({ message: 'You can only cancel your own requests.' });
    }
    if (existing.status !== 'pending') {
      return res.status(400).json({
        message: 'This request has already been processed by an admin and cannot be cancelled here.',
      });
    }

    await queryDb('DELETE FROM borrow_requests WHERE id = ? AND status = "pending"', [id]);
    return res.json({ message: 'Borrow request cancelled.' });
  } catch (err) {
    console.error('Cancel borrow request error:', err);
    return res.status(500).json({ message: 'Could not cancel borrow request.' });
  }
});

module.exports = router;