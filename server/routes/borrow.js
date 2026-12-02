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
         e.asset_code,
         e.equipment_name,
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

// POST /api/borrow — create a new borrow request
router.post('/', async (req, res) => {
  const { user_id, equipment_id, quantity = 1, purpose = '', due_date = null } = req.body;

  if (!user_id || !equipment_id) {
    return res.status(400).json({ message: 'User and equipment are required.' });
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

    const effectiveDueDate =
      due_date || new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const result = await queryDb(
      `INSERT INTO borrow_requests 
         (user_id, equipment_id, quantity, purpose, borrow_date, due_date, status)
       VALUES (?, ?, ?, ?, CURDATE(), ?, 'pending')`,
      [user_id, equipment_id, Number(quantity), purpose.trim(), effectiveDueDate]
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

module.exports = router;