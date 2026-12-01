import { useEffect, useState } from "react";
import axios from "axios";

const API_URL = "http://localhost:5000/api/equipment";

export default function App() {
  const [equipment, setEquipment] = useState([]);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("General");
  const [quantity, setQuantity] = useState(1);
  const [status, setStatus] = useState("available");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function fetchEquipment() {
    try {
      setError("");
      const res = await axios.get(API_URL);
      setEquipment(res.data);
    } catch (err) {
      setError(err.response?.data?.error || "Failed to load equipment");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchEquipment();
  }, []);

  async function handleAddEquipment(e) {
    e.preventDefault();
    if (!name.trim()) return;

    try {
      setError("");
      const res = await axios.post(API_URL, {
        name: name.trim(),
        category: category.trim() || "General",
        quantity: Number(quantity) || 1,
        status,
      });

      setEquipment((prev) => [...prev, res.data]);
      setName("");
      setCategory("General");
      setQuantity(1);
      setStatus("available");
    } catch (err) {
      setError(err.response?.data?.error || "Failed to add equipment");
    }
  }

  return (
    <div style={{ maxWidth: 800, margin: "2rem auto", padding: "0 1rem", fontFamily: "sans-serif" }}>
      <h1>BorrowEase — Lab Equipment Inventory</h1>

      <form onSubmit={handleAddEquipment} style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1.5rem" }}>
        <input
          type="text"
          placeholder="Equipment name (e.g. Digital Microscope)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          type="text"
          placeholder="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        />
        <input
          type="number"
          min="1"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          style={{ width: 80 }}
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="available">available</option>
          <option value="maintenance">maintenance</option>
        </select>
        <button type="submit">Add Equipment</button>
      </form>

      {error && <p style={{ color: "crimson" }}>{error}</p>}

      {loading ? (
        <p>Loading equipment...</p>
      ) : equipment.length === 0 ? (
        <p>No equipment in inventory yet. Add your first item above.</p>
      ) : (
        <table border="1" cellPadding="8" cellSpacing="0" width="100%">
          <thead>
            <tr>
              <th>ID</th>
              <th>Name</th>
              <th>Category</th>
              <th>Quantity</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {equipment.map((item) => (
              <tr key={item.id}>
                <td>{item.id}</td>
                <td>{item.name}</td>
                <td>{item.category}</td>
                <td>{item.quantity}</td>
                <td>{item.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}