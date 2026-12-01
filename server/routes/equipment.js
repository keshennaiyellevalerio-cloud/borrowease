const express = require("express");
const router = express.Router();
const pool = require("../db");

// GET /api/equipment - list all laboratory equipment
router.get("/", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT * FROM equipment");
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/equipment - add a new equipment item
router.post("/", async (req, res) => {
  try {
    const { name, category, quantity, status } = req.body;

    if (!name) {
      return res.status(400).json({ error: "Equipment name is required" });
    }

    const [result] = await pool.query(
      "INSERT INTO equipment (name, category, quantity, status) VALUES (?, ?, ?, ?)",
      [name, category || "General", quantity ?? 1, status || "available"]
    );

    const [created] = await pool.query("SELECT * FROM equipment WHERE id = ?", [
      result.insertId,
    ]);

    res.status(201).json(created[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;