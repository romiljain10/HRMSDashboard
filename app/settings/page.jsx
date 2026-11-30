"use client";
import AppLayout from "@/components/AppLayout";
import Header from "@/components/Header";
import { Users, Shield, Building2, Bell, CheckCircle, DollarSign, Grid3X3, UserPlus, Trash2, Power, KeyRound } from "lucide-react";
import { useState, useEffect, useCallback } from "react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import AddUserModal from "@/components/AddUserModal";
import PayrollSettingsSection from "@/components/PayrollSettingsSection";
import { useFilteredPayrollDataset } from "@/hooks/useFilteredPayrollDataset";

const roles = [
  { role:"Corporate Admin",  users:2, access:"Full access all properties" },
  { role:"General Manager",  users:1, access:"Full access own property" },
  { role:"HR Manager",       users:1, access:"Employee data + payroll read" },
  { role:"Department Head",  users:6, access:"Own department only" },
  { role:"Payroll Admin",    users:1, access:"Payroll + approvals" },
  { role:"Read Only",        users:3, access:"View dashboards only" },
];

const approvalRules = [
  { rule:"OT > 40 hours/week",             action:"Requires GM approval",          status:"Active" },
  { rule:"New hire onboarding",            action:"Auto-notify HR + Payroll",       status:"Active" },
  { rule:"Rate change > 10%",             action:"Requires Corporate approval",    status:"Active" },
  { rule:"Missing hours by Friday 5PM",   action:"Alert department head",          status:"Active" },
  { rule:"Weekly payroll > $20,000",      action:"Notify ownership group",         status:"Active" },
];

const notifRules = [
  { label:"Weekly Payroll Summary Email",        enabled:true,  recipients:"gm@lbvhotel.com, hr@lbvhotel.com" },
  { label:"OT Alert (threshold exceeded)",       enabled:true,  recipients:"gm@lbvhotel.com" },
  { label:"Pending Approval Reminder (Fri 3PM)", enabled:true,  recipients:"dept-heads@lbvhotel.com" },
  { label:"Missing Hours Alert",                 enabled:true,  recipients:"payroll@lbvhotel.com" },
  { label:"Monthly Payroll Report",              enabled:false, recipients:"ownership@lbvhotel.com" },
  { label:"HR Dashboard Summary",                enabled:true,  recipients:"corporate@lbvhotel.com" },
];

const companyFields = [
  ["Company Name","La Bella Vista Hotel"],
  ["Company ID","LBV"],
  ["Address","2450 Harbor Blvd, Costa Mesa, CA 92626"],
  ["Industry","Hospitality"],
  ["Total Employees","24"],
  ["Fiscal Year Start","January 1"],
  ["Payroll Frequency","Weekly"],
  ["Employment Burden Rate","27.5%"],
  ["Budget Labor %","34.2%"],
  ["Default Pay Period","Monday – Sunday"],
];

const payrollSettings = [
  ["Overtime Threshold","40 hrs/week"],
  ["OT Multiplier","1.5x"],
  ["Holiday Multiplier","1.5x"],
  ["Burden Rate","27.5%"],
  ["Payroll Cut-off","Friday 5:00 PM"],
  ["Pay Date","Following Wednesday"],
];

export default function SettingsPage() {
  const { user: currentUser, loading: userLoading } = useCurrentUser();
  const { locations } = useFilteredPayrollDataset();
  const realLocations = locations.filter((l) => l !== "All Locations");
  const [teamUsers, setTeamUsers] = useState([]);
  const [usersError, setUsersError] = useState("");
  const [usersLoading, setUsersLoading] = useState(true);
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  // Admin password reset: { user } while the dialog is open
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetState, setResetState] = useState({ status: "idle" });

  const [profileName, setProfileName] = useState("");
  const [profileState, setProfileState] = useState({ status: "idle" });

  useEffect(() => {
    if (currentUser?.name) setProfileName(currentUser.name);
  }, [currentUser?.name]);

  async function handleProfileSave(e) {
    e.preventDefault();
    setProfileState({ status: "saving" });
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: profileName }),
      });
      const json = await res.json();
      if (!res.ok) {
        setProfileState({ status: "error", message: json.error });
        return;
      }
      setProfileState({ status: "success" });
      // Header/Sidebar run their own instance of useCurrentUser, so a full
      // reload is the simplest reliable way to show the new name
      // everywhere immediately — the session cookie's already updated.
      setTimeout(() => window.location.reload(), 600);
    } catch {
      setProfileState({ status: "error", message: "Save failed — check your connection and try again." });
    }
  }

  const loadUsers = useCallback(() => {
    if (currentUser?.role !== "Admin") return;
    setUsersLoading(true);
    fetch("/api/auth/users")
      .then((r) => r.json())
      .then((data) => {
        if (data.error) setUsersError(data.error);
        else setTeamUsers(data.users || []);
      })
      .catch(() => setUsersError("Failed to load team access."))
      .finally(() => setUsersLoading(false));
  }, [currentUser]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- standard fetch-on-mount/on-change
    loadUsers();
  }, [loadUsers]);

  async function handleRoleChange(user, newRole) {
    setActionError("");
    const res = await fetch(`/api/auth/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: newRole }),
    });
    const json = await res.json();
    if (!res.ok) setActionError(json.error);
    loadUsers();
  }

  async function handlePropertyChange(user, newProperty) {
    setActionError("");
    const res = await fetch(`/api/auth/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ property: newProperty || null }),
    });
    const json = await res.json();
    if (!res.ok) setActionError(json.error);
    loadUsers();
  }

  async function handleToggleActive(user) {
    setActionError("");
    const res = await fetch(`/api/auth/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !user.active }),
    });
    const json = await res.json();
    if (!res.ok) setActionError(json.error);
    loadUsers();
  }

  function generatePassword() {
    // 14 characters from an unambiguous set (no 0/O, 1/l/I)
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
    const bytes = new Uint32Array(14);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join("");
  }

  function openReset(user) {
    setResetTarget(user);
    setResetPassword("");
    setResetState({ status: "idle" });
  }

  async function handleResetSave() {
    if (resetPassword.length < 8) {
      setResetState({ status: "error", message: "Password must be at least 8 characters." });
      return;
    }
    setResetState({ status: "saving" });
    const res = await fetch(`/api/auth/users/${resetTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: resetPassword }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setResetState({ status: "error", message: json.error || "Couldn't reset the password." });
      return;
    }
    setResetState({ status: "done" });
  }

  async function handleDelete(user) {
    setActionError("");
    const res = await fetch(`/api/auth/users/${user.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) setActionError(json.error);
    loadUsers();
  }

  return (
    <AppLayout>
      <Header title="Settings" subtitle="HRMS configuration, roles & payroll settings" />
      <main className="main-content" style={{ flex:1,overflowY:"auto",padding:"16px 20px",background:"#f0f4f8" }}>

        <div className="grid-2col">
          {/* Company Information */}
          <div style={{ background:"white",borderRadius:8,border:"1px solid #e2e8f0",overflow:"hidden" }}>
            <div style={{ padding:"10px 14px",borderBottom:"1px solid #f1f5f9",fontWeight:700,fontSize:13,color:"#0f172a",display:"flex",alignItems:"center",gap:6 }}>
              <Building2 size={13}/> Company Information
            </div>
            <div style={{ padding:14 }}>
              {companyFields.map(([label, value], i)=>(
                <div key={i} style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8,alignItems:"center" }}>
                  <span style={{ fontSize:11,color:"#64748b",fontWeight:500 }}>{label}</span>
                  <input defaultValue={value} style={{ padding:"4px 8px",border:"1px solid #e2e8f0",borderRadius:5,fontSize:11,color:"#0f172a",outline:"none",width:"100%" }}/>
                </div>
              ))}
              <button style={{ marginTop:6,background:"#2563eb",color:"white",border:"none",borderRadius:5,padding:"6px 14px",fontSize:12,fontWeight:700,cursor:"pointer" }}>Save Changes</button>
            </div>
          </div>

          {/* Payroll Settings */}
          <div style={{ background:"white",borderRadius:8,border:"1px solid #e2e8f0",overflow:"hidden" }}>
            <div style={{ padding:"10px 14px",borderBottom:"1px solid #f1f5f9",fontWeight:700,fontSize:13,color:"#0f172a",display:"flex",alignItems:"center",gap:6 }}>
              <DollarSign size={13}/> Payroll Settings
            </div>
            <div style={{ padding:14 }}>
              {payrollSettings.map(([label, value], i)=>(
                <div key={i} style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8,alignItems:"center" }}>
                  <span style={{ fontSize:11,color:"#64748b",fontWeight:500 }}>{label}</span>
                  <input defaultValue={value} style={{ padding:"4px 8px",border:"1px solid #e2e8f0",borderRadius:5,fontSize:11,color:"#0f172a",outline:"none",width:"100%" }}/>
                </div>
              ))}
              <button style={{ marginTop:6,background:"#2563eb",color:"white",border:"none",borderRadius:5,padding:"6px 14px",fontSize:12,fontWeight:700,cursor:"pointer" }}>Save Changes</button>
            </div>
          </div>

          {/* My Profile — self-service, every role can edit their own name */}
          <div style={{ background: "white", borderRadius: 8, border: "1px solid #e2e8f0", padding: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 13, color: "#0f172a", marginBottom: 10 }}>My Profile</div>
            {userLoading ? (
              <div style={{ fontSize: 12, color: "#94a3b8" }}>Loading...</div>
            ) : (
              <form onSubmit={handleProfileSave} style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
                <div>
                  <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: 4 }}>Display Name</label>
                  <input value={profileName} onChange={(e) => setProfileName(e.target.value)} required
                    style={{ padding: "7px 10px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 12, width: 220 }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: 4 }}>Username</label>
                  <input value={currentUser?.username || ""} disabled
                    style={{ padding: "7px 10px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 12, width: 160, background: "#f8fafc", color: "#94a3b8" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: 4 }}>Role</label>
                  <input value={currentUser?.role || ""} disabled
                    style={{ padding: "7px 10px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 12, width: 140, background: "#f8fafc", color: "#94a3b8" }} />
                </div>
                <button type="submit" disabled={profileState.status === "saving"} style={{ padding: "8px 16px", background: "#2563eb", color: "white", border: "none", borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: profileState.status === "saving" ? "default" : "pointer" }}>
                  {profileState.status === "saving" ? "Saving..." : "Save"}
                </button>
                {profileState.status === "success" && <span style={{ fontSize: 11, color: "#16a34a", fontWeight: 600 }}>Saved — refreshing...</span>}
                {profileState.status === "error" && <span style={{ fontSize: 11, color: "#dc2626" }}>{profileState.message}</span>}
              </form>
            )}
            <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 8 }}>
              Username, role, and password can only be changed by an Admin (Team Access below, if you're an Admin).
            </div>
          </div>

          {/* Payroll Settings — per-state burden rate overrides, Admin-only */}
          <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: -4 }}>Payroll Settings</div>
          <PayrollSettingsSection canEdit={currentUser?.role === "Admin"} />

          {/* Team Access — real self-service user management, Admin-only */}
          <div style={{ background:"white",borderRadius:8,border:"1px solid #e2e8f0",overflow:"hidden" }}>
            <div style={{ padding:"10px 14px",borderBottom:"1px solid #f1f5f9",display:"flex",justifyContent:"space-between",alignItems:"center" }}>
              <div style={{ fontWeight:700,fontSize:13,color:"#0f172a",display:"flex",alignItems:"center",gap:6 }}><Users size={13}/> Team Access</div>
              {currentUser?.role === "Admin" && (
                <button onClick={() => setAddUserOpen(true)} style={{ display:"inline-flex",alignItems:"center",gap:5,background:"#2563eb",color:"white",border:"none",borderRadius:5,padding:"5px 10px",fontSize:11,fontWeight:700,cursor:"pointer" }}>
                  <UserPlus size={12}/> Add User
                </button>
              )}
            </div>
            {actionError && (
              <div style={{ padding:"8px 14px",fontSize:11,color:"#b91c1c",background:"#fef2f2",borderBottom:"1px solid #fecaca" }}>{actionError}</div>
            )}
            {userLoading || usersLoading ? (
              <div style={{ padding:"16px 14px",fontSize:12,color:"#94a3b8" }}>Loading...</div>
            ) : currentUser?.role !== "Admin" ? (
              <div style={{ padding:"16px 14px",fontSize:12,color:"#94a3b8" }}>Only Admins can view team access. Signed in as {currentUser?.name} ({currentUser?.role}).</div>
            ) : usersError ? (
              <div style={{ padding:"16px 14px",fontSize:12,color:"#b91c1c" }}>{usersError}</div>
            ) : (
            <div className="table-scroll">
              <table style={{ width:"100%",borderCollapse:"collapse",minWidth:420 }}>
                <thead><tr style={{ background:"#f8fafc" }}>
                  {["Name","Username","Role","Property","Status",""].map(h=><th key={h} style={{ padding:"7px 14px",textAlign:"left",fontSize:10,fontWeight:700,color:"#64748b",textTransform:"uppercase" }}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {teamUsers.map((u)=>(
                    <tr key={u.id} style={{ borderBottom:"1px solid #f8fafc", opacity: u.active ? 1 : 0.5 }}>
                      <td style={{ padding:"8px 14px",fontSize:13,fontWeight:600,color:"#0f172a" }}>{u.name}</td>
                      <td style={{ padding:"8px 14px",fontSize:12,color:"#475569" }}>{u.username}</td>
                      <td style={{ padding:"8px 14px",fontSize:11 }}>
                        <select value={u.role} onChange={(e) => handleRoleChange(u, e.target.value)}
                          style={{ background: u.role === "Admin" ? "#dbeafe" : u.role === "Payroll Manager" ? "#fef9c3" : "#f1f5f9", color: u.role === "Admin" ? "#1d4ed8" : u.role === "Payroll Manager" ? "#a16207" : "#64748b", padding:"2px 6px", borderRadius:4, fontWeight:600, border:"none", fontSize:11 }}>
                          <option value="Admin">Admin</option>
                          <option value="Payroll Manager">Payroll Manager</option>
                          <option value="Viewer">Viewer</option>
                        </select>
                      </td>
                      <td style={{ padding:"8px 14px",fontSize:11 }}>
                        <select value={u.property || ""} onChange={(e) => handlePropertyChange(u, e.target.value)}
                          style={{ background: u.property ? "#fef2f2" : "#f1f5f9", color: u.property ? "#b91c1c" : "#64748b", padding:"2px 6px", borderRadius:4, fontWeight:600, border:"none", fontSize:11 }}>
                          <option value="">All Properties</option>
                          {realLocations.map((loc) => <option key={loc} value={loc}>{loc}</option>)}
                        </select>
                      </td>
                      <td style={{ padding:"8px 14px",fontSize:11 }}>
                        <span style={{ background: u.active ? "#dcfce7" : "#f1f5f9", color: u.active ? "#16a34a" : "#94a3b8", padding:"2px 7px", borderRadius:999, fontWeight:600 }}>{u.active ? "Active" : "Inactive"}</span>
                      </td>
                      <td style={{ padding:"8px 14px", whiteSpace:"nowrap" }}>
                        <button onClick={() => openReset(u)} title="Reset password" style={{ background:"none", border:"none", cursor:"pointer", color:"#64748b", marginRight:8 }}>
                          <KeyRound size={13} />
                        </button>
                        <button onClick={() => handleToggleActive(u)} title={u.active ? "Deactivate" : "Activate"} style={{ background:"none", border:"none", cursor:"pointer", color:"#64748b", marginRight:8 }}>
                          <Power size={13} />
                        </button>
                        <button onClick={() => handleDelete(u)} title="Delete" style={{ background:"none", border:"none", cursor:"pointer", color:"#dc2626" }}>
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
          </div>

          {/* Approval Rules (Payroll & Employee) */}
          <div style={{ background:"white",borderRadius:8,border:"1px solid #e2e8f0",overflow:"hidden" }}>
            <div style={{ padding:"10px 14px",borderBottom:"1px solid #f1f5f9",fontWeight:700,fontSize:13,color:"#0f172a",display:"flex",alignItems:"center",gap:6 }}>
              <Shield size={13}/> Payroll Approval Rules
            </div>
            <div className="table-scroll">
              <table style={{ width:"100%",borderCollapse:"collapse",minWidth:320 }}>
                <thead><tr style={{ background:"#f8fafc" }}>
                  {["Trigger Rule","Action","Status"].map(h=><th key={h} style={{ padding:"7px 12px",textAlign:"left",fontSize:10,fontWeight:700,color:"#64748b",textTransform:"uppercase" }}>{h}</th>)}
                </tr></thead>
                <tbody>
                  {approvalRules.map((r,i)=>(
                    <tr key={i} style={{ borderBottom:"1px solid #f8fafc" }}>
                      <td style={{ padding:"8px 12px",fontSize:12,fontWeight:600,color:"#0f172a" }}>{r.rule}</td>
                      <td style={{ padding:"8px 12px",fontSize:11,color:"#64748b" }}>{r.action}</td>
                      <td style={{ padding:"8px 12px" }}>
                        <span style={{ background:"#dcfce7",color:"#16a34a",padding:"2px 7px",borderRadius:999,fontSize:10,fontWeight:700,display:"inline-flex",alignItems:"center",gap:3 }}>
                          <CheckCircle size={9}/> Active
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Notification Settings */}
          <div style={{ background:"white",borderRadius:8,border:"1px solid #e2e8f0",overflow:"hidden",gridColumn:"1 / -1" }}>
            <div style={{ padding:"10px 14px",borderBottom:"1px solid #f1f5f9",fontWeight:700,fontSize:13,color:"#0f172a",display:"flex",alignItems:"center",gap:6 }}>
              <Bell size={13}/> Notification Settings
            </div>
            <div style={{ padding:14,display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(300px,1fr))",gap:4 }}>
              {notifRules.map((n,i)=>(
                <div key={i} style={{ display:"flex",alignItems:"center",gap:10,padding:"10px 12px",borderRadius:6,background:"#f8fafc" }}>
                  <div style={{ width:34,height:18,background:n.enabled?"#2563eb":"#e2e8f0",borderRadius:9,position:"relative",cursor:"pointer",flexShrink:0 }}>
                    <div style={{ position:"absolute",width:14,height:14,borderRadius:"50%",background:"white",top:2,left:n.enabled?18:2,transition:"left 0.2s",boxShadow:"0 1px 2px rgba(0,0,0,0.2)" }}/>
                  </div>
                  <div style={{ flex:1,minWidth:0 }}>
                    <div style={{ fontSize:12,fontWeight:600,color:n.enabled?"#0f172a":"#94a3b8",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>{n.label}</div>
                    <div style={{ fontSize:10,color:"#94a3b8",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis" }}>{n.recipients}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>

      {addUserOpen && (
        <AddUserModal onClose={() => setAddUserOpen(false)} onCreated={loadUsers} />
      )}

      {resetTarget && (
        <div style={{ position:"fixed", inset:0, background:"rgba(15,23,42,0.45)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:60, padding:16 }}
             onClick={() => resetState.status !== "saving" && setResetTarget(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ background:"#fff", borderRadius:10, padding:20, width:"100%", maxWidth:400 }}>
            <div style={{ fontWeight:700, fontSize:14, color:"#0f172a", marginBottom:2 }}>Reset password</div>
            <div style={{ fontSize:12, color:"#64748b", marginBottom:12 }}>{resetTarget.name || resetTarget.username} ({resetTarget.username})</div>
            {resetState.status === "done" ? (
              <>
                <div style={{ fontSize:12, color:"#166534", background:"#f0fdf4", border:"1px solid #bbf7d0", borderRadius:6, padding:"8px 10px", marginBottom:10 }}>
                  Password updated. Share it with the user through a separate channel from their login link.
                </div>
                <div style={{ fontFamily:"monospace", fontSize:13, background:"#f1f5f9", borderRadius:6, padding:"8px 10px", marginBottom:12, wordBreak:"break-all" }}>{resetPassword}</div>
                <button onClick={() => setResetTarget(null)} style={{ background:"#2563eb", color:"#fff", border:"none", borderRadius:6, padding:"7px 14px", fontWeight:600, fontSize:12, cursor:"pointer" }}>Done</button>
              </>
            ) : (
              <>
                <label style={{ display:"block", fontSize:10, fontWeight:700, color:"#64748b", textTransform:"uppercase", marginBottom:4 }}>New password (min 8 characters)</label>
                <div style={{ display:"flex", gap:6, marginBottom:8 }}>
                  <input type="text" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} autoComplete="off"
                    style={{ flex:1, border:"1px solid #cbd5e1", borderRadius:6, padding:"7px 9px", fontSize:12, fontFamily:"monospace" }} />
                  <button type="button" onClick={() => setResetPassword(generatePassword())}
                    style={{ background:"#f1f5f9", border:"1px solid #cbd5e1", borderRadius:6, padding:"7px 10px", fontSize:12, fontWeight:600, cursor:"pointer", color:"#334155" }}>Generate</button>
                </div>
                {resetState.status === "error" && <div style={{ fontSize:11, color:"#b91c1c", marginBottom:8 }}>{resetState.message}</div>}
                <div style={{ display:"flex", gap:8, justifyContent:"flex-end", marginTop:6 }}>
                  <button onClick={() => setResetTarget(null)} disabled={resetState.status === "saving"} style={{ background:"#fff", border:"1px solid #cbd5e1", borderRadius:6, padding:"7px 14px", fontSize:12, fontWeight:600, cursor:"pointer" }}>Cancel</button>
                  <button onClick={handleResetSave} disabled={resetState.status === "saving"} style={{ background:"#2563eb", color:"#fff", border:"none", borderRadius:6, padding:"7px 14px", fontWeight:600, fontSize:12, cursor:"pointer", opacity: resetState.status === "saving" ? 0.6 : 1 }}>
                    {resetState.status === "saving" ? "Saving…" : "Set password"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </AppLayout>
  );
}
