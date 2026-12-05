"use client";

/**
 * Pick which locations a user may see. Nothing ticked = every location
 * ("All Properties"); otherwise only the ticked ones.
 */
export default function PropertyChecklist({ locations, value, onChange }) {
  const selected = value || [];
  const all = selected.length === 0;

  function toggle(loc) {
    onChange(selected.includes(loc) ? selected.filter((l) => l !== loc) : [...selected, loc]);
  }

  const row = { display: "flex", alignItems: "center", gap: 8, padding: "5px 8px", fontSize: 12, color: "#0f172a", cursor: "pointer" };
  return (
    <div>
      <div style={{ border: "1px solid #e2e8f0", borderRadius: 6, maxHeight: 190, overflowY: "auto" }}>
        <label style={{ ...row, borderBottom: "1px solid #f1f5f9", fontWeight: 600, background: all ? "#f0f9ff" : "white" }}>
          <input type="radio" checked={all} onChange={() => onChange([])} />
          All properties
        </label>
        {locations.map((loc) => (
          <label key={loc} style={row}>
            <input type="checkbox" checked={selected.includes(loc)} onChange={() => toggle(loc)} />
            {loc}
          </label>
        ))}
      </div>
      <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 4 }}>
        {all
          ? "Sees every property."
          : `Sees only the ${selected.length} ticked propert${selected.length === 1 ? "y" : "ies"} — everything else is hidden on every page.`}
      </div>
    </div>
  );
}
