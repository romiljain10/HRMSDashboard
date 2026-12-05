"use client";
import { useState } from "react";
import { X } from "lucide-react";
import PropertyChecklist from "@/components/PropertyChecklist";

export default function EditPropertiesModal({ user, locations, onClose, onSaved }) {
  const [value, setValue] = useState(user.properties || []);
  const [state, setState] = useState({ status: "idle" });

  async function save() {
    setState({ status: "saving" });
    const res = await fetch(`/api/auth/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ properties: value }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setState({ status: "error", message: json.error || "Couldn't save." });
      return;
    }
    onSaved?.();
    onClose();
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 16 }} onClick={onClose}>
      <div style={{ background: "white", borderRadius: 10, width: "100%", maxWidth: 380, padding: 20 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: "#0f172a" }}>Property access</div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "#94a3b8" }}><X size={16} /></button>
        </div>
        <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12 }}>{user.name || user.username}</div>
        <PropertyChecklist locations={locations} value={value} onChange={setValue} />
        <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 8 }}>The change applies the next time this person signs in.</div>
        {state.status === "error" && <div style={{ color: "#b91c1c", fontSize: 12, marginTop: 8 }}>{state.message}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
          <button onClick={onClose} style={{ padding: "7px 12px", background: "white", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 12, cursor: "pointer" }}>Cancel</button>
          <button onClick={save} disabled={state.status === "saving"} style={{ padding: "7px 14px", background: "#2563eb", color: "white", border: "none", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
            {state.status === "saving" ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
