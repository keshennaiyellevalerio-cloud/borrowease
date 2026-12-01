const express = require("express");
const cors = require("cors");
require("dotenv").config();
const pool = require("./db");
const equipmentRoutes = require("./routes/equipment");

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

app.use("/api/equipment", equipmentRoutes);

app.listen(PORT, () => {
  console.log(`BorrowEase server running on http://localhost:${PORT}`);
});