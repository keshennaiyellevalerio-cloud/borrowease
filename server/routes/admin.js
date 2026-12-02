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

async function logActivity(adminId, action, details) {
  try {
    await queryDb(
      'INSERT INTO activity_logs (user_id, action, details) VALUES (?, ?, ?)',
      [adminId || null, action, details]
    );
  } catch {
    // Ignore if activity_logs table has different columns in a local setup
  }
}

// GET /api/admin/requests — all borrow requests with borrower & equipment details
router.get('/requests', async (req, res) => {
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
         br.released_at,
         br.returned_at,
         br.return_condition,
         br.status,
         br.created_at,
         u.full_name AS borrower_name,
         u.student_id,
         u.email AS borrower_email,
         e.item_code,
         e.name AS equipment_name,
         e.category,
         e.location,
         e.available_quantity,
         e.total_quantity
       FROM borrow_requests br
       JOIN users u ON br.user_id = u.id
       JOIN equipment e ON br.equipment_id = e.id
       ORDER BY
         CASE br.status
           WHEN 'pending' THEN 1
           WHEN 'approved' THEN 2
           WHEN 'rejected' THEN 3
           ELSE 4
         END,
         br.created_at DESC`
    );
    return res.json(rows);
  } catch (err) {
    console.error('Admin fetch requests error:', err);
    return res.status(500).json({ message: 'Failed to load borrow requests.' });
  }
});

// PATCH /api/admin/requests/:id/approve — approve request & deduct available stock
router.patch('/requests/:id/approve', async (req, res) => {
  const { id } = req.params;
  const { admin_id } = req.body || {};

  try {
    const reqRows = await queryDb('SELECT * FROM borrow_requests WHERE id = ?', [id]);
    if (reqRows.length === 0) {
      return res.status(404).json({ message: 'Borrow request not found.' });
    }

    const requestRow = reqRows[0];
    if (requestRow.status !== 'pending') {
      return res.status(400).json({ message: 'Only pending requests can be approved.' });
    }

    const eqRows = await queryDb('SELECT * FROM equipment WHERE id = ?', [
      requestRow.equipment_id,
    ]);
    if (eqRows.length === 0) {
      return res.status(404).json({ message: 'Equipment not found.' });
    }

    const equip = eqRows[0];
    const currentAvail = Number(equip.available_quantity ?? equip.total_quantity ?? 0);
    const qtyNeeded = Number(requestRow.quantity || 1);

    if (currentAvail < qtyNeeded) {
      return res.status(400).json({
        message: `Insufficient available stock (${currentAvail} available, ${qtyNeeded} requested).`,
      });
    }

    const nextAvail = currentAvail - qtyNeeded;
    const nextStatus = nextAvail <= 0 ? 'borrowed' : equip.status === 'maintenance' ? 'maintenance' : 'available';

    await queryDb(
      `UPDATE borrow_requests
       SET status = 'approved', released_at = NOW()
       WHERE id = ?`,
      [id]
    );

    await queryDb(
      `UPDATE equipment
       SET available_quantity = ?, status = ?
       WHERE id = ?`,
      [nextAvail, nextStatus, equip.id]
    );

    await logActivity(
      admin_id,
      'APPROVE_REQUEST',
      `Approved request #${id} (${qtyNeeded}x ${equip.name} [${equip.item_code}])`
    );

    return res.json({ message: 'Request approved and stock updated.' });
  } catch (err) {
    console.error('Approve request error:', err);
    return res.status(500).json({ message: 'Failed to approve borrow request.' });
  }
});

// PATCH /api/admin/requests/:id/reject — reject pending request
router.patch('/requests/:id/reject', async (req, res) => {
  const { id } = req.params;
  const { admin_id, reason } = req.body || {};

  try {
    const reqRows = await queryDb('SELECT * FROM borrow_requests WHERE id = ?', [id]);
    if (reqRows.length === 0) {
      return res.status(404).json({ message: 'Borrow request not found.' });
    }

    if (reqRows[0].status !== 'pending') {
      return res.status(400).json({ message: 'Only pending requests can be rejected.' });
    }

    const updatedPurpose = reason
      ? `${reqRows[0].purpose ? `${reqRows[0].purpose} — ` : ''}[Rejected: ${reason.trim()}]`
      : reqRows[0].purpose;

    await queryDb(
      `UPDATE borrow_requests
       SET status = 'rejected', purpose = ?
       WHERE id = ?`,
      [updatedPurpose, id]
    );

    await logActivity(
      admin_id,
      'REJECT_REQUEST',
      `Rejected request #${id}${reason ? `: ${reason.trim()}` : ''}`
    );

    return res.json({ message: 'Borrow request rejected.' });
  } catch (err) {
    console.error('Reject request error:', err);
    return res.status(500).json({ message: 'Failed to reject borrow request.' });
  }
});

// PATCH /api/admin/requests/:id/return — mark approved request returned & restore stock
router.patch('/requests/:id/return', async (req, res) => {
  const { id } = req.params;
  const { admin_id, return_condition = 'good' } = req.body || {};
  const validConditions = ['good', 'fair', 'damaged'];
  const cleanCondition = validConditions.includes(return_condition) ? return_condition : 'good';

  try {
    const reqRows = await queryDb('SELECT * FROM borrow_requests WHERE id = ?', [id]);
    if (reqRows.length === 0) {
      return res.status(404).json({ message: 'Borrow request not found.' });
    }

    const requestRow = reqRows[0];
    if (requestRow.status !== 'approved') {
      return res.status(400).json({ message: 'Only approved/active loans can be marked returned.' });
    }

    const eqRows = await queryDb('SELECT * FROM equipment WHERE id = ?', [
      requestRow.equipment_id,
    ]);
    if (eqRows.length === 0) {
      return res.status(404).json({ message: 'Equipment not found.' });
    }

    const equip = eqRows[0];
    const totalQty = Number(equip.total_quantity ?? 1);
    const currentAvail = Number(equip.available_quantity ?? 0);
    const qtyReturned = Number(requestRow.quantity || 1);

    // If returned damaged, reduce total & available stock carefully or mark condition
    const restoredAvail =
      cleanCondition === 'damaged'
        ? Math.max(0, currentAvail)
        : Math.min(totalQty, currentAvail + qtyReturned);

    const nextEquipCondition = cleanCondition === 'damaged' ? 'damaged' : equip.item_condition;
    const nextEquipStatus =
      cleanCondition === 'damaged' && restoredAvail === 0 ? 'maintenance' : 'available';

    await queryDb(
      `UPDATE borrow_requests
       SET status = 'returned', returned_at = NOW(), return_condition = ?
       WHERE id = ?`,
      [cleanCondition, id]
    );

    await queryDb(
      `UPDATE equipment
       SET available_quantity = ?, item_condition = ?, status = ?
       WHERE id = ?`,
      [restoredAvail, nextEquipCondition, nextEquipStatus, equip.id]
    );

    await logActivity(
      admin_id,
      'RETURN_EQUIPMENT',
      `Marked request #${id} (${qtyReturned}x ${equip.name}) returned in ${cleanCondition} condition`
    );

    return res.json({ message: 'Equipment return recorded and inventory updated.' });
  } catch (err) {
    console.error('Return request error:', err);
    return res.status(500).json({ message: 'Failed to mark equipment as returned.' });
  }
});

// POST /api/admin/equipment — create school equipment
router.post('/equipment', async (req, res) => {
  const {
    admin_id,
    item_code,
    name,
    category,
    location,
    total_quantity = 1,
    item_condition = 'good',
    status = 'available',
  } = req.body;

  if (!item_code || !name || !category || !location) {
    return res
      .status(400)
      .json({ message: 'Item code, name, category, and location are required.' });
  }

  const total = Math.max(1, Number(total_quantity) || 1);
  const avail = status === 'maintenance' ? 0 : total;

  try {
    const result = await queryDb(
      `INSERT INTO equipment
         (item_code, name, category, location, total_quantity, available_quantity, item_condition, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(item_code).trim(),
        String(name).trim(),
        String(category).trim(),
        String(location).trim(),
        total,
        avail,
        item_condition,
        status,
      ]
    );

    await logActivity(
      admin_id,
      'ADD_EQUIPMENT',
      `Added ${name.trim()} (${item_code.trim()}) in ${location.trim()}`
    );

    return res.status(201).json({ id: result.insertId, message: 'Equipment added.' });
  } catch (err) {
    console.error('Add equipment error:', err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'An item with that Item Code already exists.' });
    }
    return res.status(500).json({ message: 'Failed to add equipment.' });
  }
});

// PUT /api/admin/equipment/:id — update school equipment
router.put('/equipment/:id', async (req, res) => {
  const { id } = req.params;
  const {
    admin_id,
    item_code,
    name,
    category,
    location,
    total_quantity = 1,
    available_quantity,
    item_condition = 'good',
    status = 'available',
  } = req.body;

  if (!item_code || !name || !category || !location) {
    return res
      .status(400)
      .json({ message: 'Item code, name, category, and location are required.' });
  }

  const total = Math.max(1, Number(total_quantity) || 1);
  const avail =
    available_quantity !== undefined
      ? Math.max(0, Math.min(total, Number(available_quantity)))
      : total;

  try {
    await queryDb(
      `UPDATE equipment
       SET item_code = ?, name = ?, category = ?, location = ?,
           total_quantity = ?, available_quantity = ?, item_condition = ?, status = ?
       WHERE id = ?`,
      [
        String(item_code).trim(),
        String(name).trim(),
        String(category).trim(),
        String(location).trim(),
        total,
        avail,
        item_condition,
        status,
        id,
      ]
    );

    await logActivity(
      admin_id,
      'UPDATE_EQUIPMENT',
      `Updated ${name.trim()} (${item_code.trim()})`
    );

    return res.json({ message: 'Equipment updated.' });
  } catch (err) {
    console.error('Update equipment error:', err);
    return res.status(500).json({ message: 'Failed to update equipment.' });
  }
});

// DELETE /api/admin/equipment/:id — delete equipment
router.delete('/equipment/:id', async (req, res) => {
  const { id } = req.params;
  const adminId = req.query.admin_id;

  try {
    const rows = await queryDb('SELECT * FROM equipment WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Equipment not found.' });
    }

    await queryDb('DELETE FROM equipment WHERE id = ?', [id]);
    await logActivity(
      adminId,
      'DELETE_EQUIPMENT',
      `Deleted ${rows[0].name} (${rows[0].item_code})`
    );

    return res.json({ message: 'Equipment deleted.' });
  } catch (err) {
    console.error('Delete equipment error:', err);
    return res
      .status(400)
      .json({ message: 'Cannot delete equipment while borrow requests reference it.' });
  }
});

// GET /api/admin/users — list all registered users
router.get('/users', async (req, res) => {
  try {
    const rows = await queryDb(
      'SELECT id, full_name, student_id, email, role FROM users ORDER BY id ASC'
    );
    return res.json(rows);
  } catch (err) {
    console.error('Fetch users error:', err);
    return res.status(500).json({ message: 'Failed to load users.' });
  }
});

// PATCH /api/admin/users/:id/role — promote/demote between borrower and admin
router.patch('/users/:id/role', async (req, res) => {
  const { id } = req.params;
  const { role, admin_id } = req.body || {};

  if (!['admin', 'borrower'].includes(role)) {
    return res.status(400).json({ message: 'Role must be admin or borrower.' });
  }

  try {
    await queryDb('UPDATE users SET role = ? WHERE id = ?', [role, id]);
    await logActivity(admin_id, 'UPDATE_USER_ROLE', `Set user #${id} role to ${role}`);
    return res.json({ message: `User role updated to ${role}.` });
  } catch (err) {
    console.error('Update user role error:', err);
    return res.status(500).json({ message: 'Failed to update user role.' });
  }
});

// GET /api/admin/logs — recent activity logs if table exists
router.get('/logs', async (req, res) => {
  try {
    const rows = await queryDb(
      `SELECT al.*, u.full_name AS actor_name
       FROM activity_logs al
       LEFT JOIN users u ON al.user_id = u.id
       ORDER BY al.id DESC
       LIMIT 30`
    );
    return res.json(rows);
  } catch {
    return res.json([]);
  }
});

module.exports = router;