import { useEffect, useState } from "react";
import axios from "axios";

const API_URL = "http://localhost:5000/api/equipment";

export default function App() {
  const [equipment, setEquipment] = useState([]);
  const [editingId, setEditingId] = useState(null);

  const [itemCode, setItemCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [labLocation, setLabLocation] = useState("");
  const [totalQuantity, setTotalQuantity] = useState(1);
  const [availableQuantity, setAvailableQuantity] = useState(1);
  const [itemCondition, setItemCondition] = useState("good");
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

  function resetForm() {
    setEditingId(null);
    setItemCode("");
    setName("");
    setCategory("");
    setLabLocation("");
    setTotalQuantity(1);
    setAvailableQuantity(1);
    setItemCondition("good");
    setStatus("available");
  }

  function startEdit(item) {
    setEditingId(item.id);
    setItemCode(item.item_code);
    setName(item.name);
    setCategory(item.category);
    setLabLocation(item.lab_location);
    setTotalQuantity(item.total_quantity);
    setAvailableQuantity(item.available_quantity);
    setItemCondition(item.item_condition);
    setStatus(item.status);
    setError("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!itemCode.trim() || !name.trim() || !category.trim() || !labLocation.trim()) {
      return;
    }

    const totalQty = Number(totalQuantity) || 1;
    const availQty = editingId ? Number(availableQuantity) : totalQty;

    const payload = {
      item_code: itemCode.trim(),
      name: name.trim(),
      category: category.trim(),
      lab_location: labLocation.trim(),
      total_quantity: totalQty,
      available_quantity: availQty,
      item_condition: itemCondition,
      status,
    };

    try {
      setError("");
      if (editingId) {
        const res = await axios.put(`${API_URL}/${editingId}`, payload);
        setEquipment((prev) =>
          prev.map((item) => (item.id === editingId ? res.data : item))
        );
      } else {
        const res = await axios.post(API_URL, payload);
        setEquipment((prev) => [res.data, ...prev]);
      }
      resetForm();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to save equipment");
    }
  }

  async function handleDelete(id) {
    if (!window.confirm("Delete this equipment item?")) return;
    try {
      setError("");
      await axios.delete(`${API_URL}/${id}`);
      setEquipment((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) resetForm();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to delete equipment");
    }
  }

  return (
    <div style={{ maxWidth: 1050, margin: "2rem auto", padding: "0 1rem", fontFamily: "sans-serif" }}>
      <h1>BorrowEase — Lab Equipment Inventory</h1>

      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1.5rem" }}
      >
        <input
          type="text"
          placeholder="Asset Code (e.g. LAB-001)"
          value={itemCode}
          onChange={(e) => setItemCode(e.target.value)}
          required
        />
        <input
          type="text"
          placeholder="Equipment Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          type="text"
          placeholder="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          required
        />
        <input
          type="text"
          placeholder="Lab Location"
          value={labLocation}
          onChange={(e) => setLabLocation(e.target.value)}
          required
        />
        <input
          type="number"
          min="1"
          title="Total Quantity"
          value={totalQuantity}
          onChange={(e) => setTotalQuantity(e.target.value)}
          style={{ width: 70 }}
          required
        />
        {editingId && (
          <input
            type="number"
            min="0"
            max={totalQuantity}
            title="Available Quantity"
            value={availableQuantity}
            onChange={(e) => setAvailableQuantity(e.target.value)}
            style={{ width: 70 }}
            required
          />
        )}
        <select value={itemCondition} onChange={(e) => setItemCondition(e.target.value)}>
          <option value="good">good</option>
          <option value="fair">fair</option>
          <option value="damaged">damaged</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="available">available</option>
          <option value="maintenance">maintenance</option>
          <option value="retired">retired</option>
        </select>
        <button type="submit">{editingId ? "Update Equipment" : "Add Equipment"}</button>
        {editingId && (
          <button type="button" onClick={resetForm}>
            Cancel
          </button>
        )}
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
              <th>Code</th>
              <th>Name</th>
              <th>Category</th>
              <th>Lab Location</th>
              <th>Available / Total</th>
              <th>Condition</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {equipment.map((item) => (
              <tr key={item.id}>
                <td>{item.item_code}</td>
                <td>{item.name}</td>
                <td>{item.category}</td>
                <td>{item.lab_location}</td>
                <td>
                  {item.available_quantity} / {item.total_quantity}
                </td>
                <td>{item.item_condition}</td>
                <td>{item.status}</td>
                <td>
                  <button type="button" onClick={() => startEdit(item)} style={{ marginRight: 6 }}>
                    Edit
                  </button>
                  <button type="button" onClick={() => handleDelete(item.id)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}