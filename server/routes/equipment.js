const express = require("express");
const router = express.Router();
const pool = require("../db");

// GET /api/equipment - list all laboratory equipment
router.get("/", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT * FROM equipment ORDER BY id DESC");
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/equipment - add a new equipment item
router.post("/", async (req, res) => {
  try {
    const {
      item_code,
      name,
      category,
      lab_location,
      total_quantity,
      available_quantity,
      item_condition,
      status,
    } = req.body;

    if (!item_code || !name || !category || !lab_location) {
      return res.status(400).json({
        error: "item_code, name, category, and lab_location are required",
      });
    }

    const totalQty = Number(total_quantity) || 1;
    const availQty =
      available_quantity !== undefined ? Number(available_quantity) : totalQty;

    const [result] = await pool.query(
      `INSERT INTO equipment 
       (item_code, name, category, lab_location, total_quantity, available_quantity, item_condition, status) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item_code.trim(),
        name.trim(),
        category.trim(),
        lab_location.trim(),
        totalQty,
        availQty,
        item_condition || "good",
        status || "available",
      ]
    );

    const [created] = await pool.query("SELECT * FROM equipment WHERE id = ?", [
      result.insertId,
    ]);

    res.status(201).json(created[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/equipment/:id - update an existing equipment item
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      item_code,
      name,
      category,
      lab_location,
      total_quantity,
      available_quantity,
      item_condition,
      status,
    } = req.body;

    if (!item_code || !name || !category || !lab_location) {
      return res.status(400).json({
        error: "item_code, name, category, and lab_location are required",
      });
    }

    const totalQty = Number(total_quantity) || 1;
    const availQty =
      available_quantity !== undefined ? Number(available_quantity) : totalQty;

    const [result] = await pool.query(
      `UPDATE equipment
       SET item_code = ?, name = ?, category = ?, lab_location = ?,
           total_quantity = ?, available_quantity = ?, item_condition = ?, status = ?
       WHERE id = ?`,
      [
        item_code.trim(),
        name.trim(),
        category.trim(),
        lab_location.trim(),
        totalQty,
        availQty,
        item_condition || "good",
        status || "available",
        id,
      ]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Equipment not found" });
    }

    const [updated] = await pool.query("SELECT * FROM equipment WHERE id = ?", [
      id,
    ]);

    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/equipment/:id - delete an equipment item
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const [result] = await pool.query("DELETE FROM equipment WHERE id = ?", [
      id,
    ]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Equipment not found" });
    }

    res.json({ message: "Equipment deleted successfully", id: Number(id) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;