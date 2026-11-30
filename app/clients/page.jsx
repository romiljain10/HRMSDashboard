"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Plus, KeyRound, Power, PlugZap, Users, LogOut, CheckCircle2, XCircle } from "lucide-react";
import { useCurrentUser } from "@/hooks/useCurrentUser";

const card = { background: "white", borderRadius: 8, border: "1px solid #e2e8f0" };
const input = { width: "100%", padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: 6, fontSize: 13, boxSizing: "border-box" };
const label = { display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 4, marginTop: 10 };
const btn = { display: "inline-flex", alignItems: "center", gap: 5, border: "1px solid #e2e8f0", background: "white", borderRadius: 6, padding: "5px 10px", fontSize: 12, fontWeight: 600, cursor: "pointer", color: "#0f172a" };
const btnPrimary = { ...btn, background: "#2563eb", color: "white", border: "none" };

function genPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const b = new Uint32Array(14);
  crypto.getRandomValues(b);
  return Array.from(b, (n) => chars[n % chars.length]).join("");
}

async function api(url, method = "GET", body) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Request failed.");
  return json;
}

function Modal({ title, onClose, children }) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 60, padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "white", borderRadius: 10, padding: 20, width: "100%", maxWidth: 440, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: "#0f172a", marginBottom: 4 }}>{title}</div>
        {children}
      </div>
    </div>
  );
}

function TestResult({ r }) {
  if (!r) return null;
  const ok = r.ok;
  return (
    <div style={{ marginTop: 8, fontSize: 12, display: "flex", gap: 6, alignItems: "flex-start", color: ok ? "#166534" : "#b91c1c" }}>
      {ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
      <span>{ok ? `Connected — ${r.employeeCount} employees across ${r.locations?.length || 0} location(s).` : r.message}</span>
    </div>
  );
}

function AddClientModal({ onClose, onDone }) {
  const [f, setF] = useState({ name: "", subdomain: "", apiKey: "", username: "", adminName: "", password: genPassword() });
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [created, setCreated] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function runTest() {
    setBusy(true); setTest(null);
    try { setTest(await api("/api/owner/test-credentials", "POST", { subdomain: f.subdomain, apiKey: f.apiKey })); }
    catch (e) { setTest({ ok: false, message: e.message }); }
    setBusy(false);
  }
  async function save() {
    setBusy(true); setErr("");
    try {
      await api("/api/owner/clients", "POST", { name: f.name, subdomain: f.subdomain, apiKey: f.apiKey, admin: { username: f.username, name: f.adminName, password: f.password } });
      setCreated({ username: f.username, password: f.password });
      onDone();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  if (created) {
    return (
      <Modal title="Client created" onClose={onClose}>
        <div style={{ fontSize: 12, color: "#475569", margin: "8px 0" }}>Share these sign-in details with the client through a secure channel. The password won&apos;t be shown again.</div>
        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 6, padding: 10, fontSize: 13, fontFamily: "monospace" }}>
          Username: {created.username}<br />Password: {created.password}
        </div>
        <div style={{ textAlign: "right", marginTop: 14 }}><button style={btnPrimary} onClick={onClose}>Done</button></div>
      </Modal>
    );
  }
  return (
    <Modal title="Add client" onClose={onClose}>
      <label style={label}>Client / company name</label>
      <input style={input} value={f.name} onChange={set("name")} />
      <label style={label}>BambooHR subdomain</label>
      <input style={input} value={f.subdomain} onChange={set("subdomain")} placeholder="acme  (from acme.bamboohr.com)" />
      <label style={label}>BambooHR API key</label>
      <input style={input} type="password" autoComplete="off" value={f.apiKey} onChange={set("apiKey")} />
      <div style={{ marginTop: 8 }}><button style={btn} disabled={busy || !f.subdomain || !f.apiKey} onClick={runTest}><PlugZap size={12} /> Test connection</button></div>
      <TestResult r={test} />
      <div style={{ fontWeight: 700, fontSize: 12, color: "#0f172a", marginTop: 16 }}>First Admin user</div>
      <label style={label}>Username</label>
      <input style={input} value={f.username} onChange={set("username")} autoComplete="off" />
      <label style={label}>Display name</label>
      <input style={input} value={f.adminName} onChange={set("adminName")} />
      <label style={label}>Temporary password</label>
      <div style={{ display: "flex", gap: 6 }}>
        <input style={{ ...input, fontFamily: "monospace" }} value={f.password} onChange={set("password")} />
        <button style={btn} onClick={() => setF({ ...f, password: genPassword() })}>New</button>
      </div>
      {err && <div style={{ color: "#b91c1c", fontSize: 12, marginTop: 10 }}>{err}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button style={btn} onClick={onClose}>Cancel</button>
        <button style={btnPrimary} disabled={busy || !f.name || !f.username || f.password.length < 8} onClick={save}>{busy ? "Saving…" : "Create client"}</button>
      </div>
    </Modal>
  );
}

function CredentialsModal({ client, onClose, onDone }) {
  const [f, setF] = useState({ subdomain: client.bambooSubdomain || "", apiKey: "" });
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function runTest() {
    setBusy(true); setTest(null);
    try { setTest(await api("/api/owner/test-credentials", "POST", f)); } catch (e) { setTest({ ok: false, message: e.message }); }
    setBusy(false);
  }
  async function save() {
    setBusy(true); setErr("");
    try { await api(`/api/owner/clients/${client.id}`, "PATCH", { subdomain: f.subdomain, apiKey: f.apiKey }); onDone(); onClose(); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  }
  return (
    <Modal title={`BambooHR credentials — ${client.name}`} onClose={onClose}>
      <div style={{ fontSize: 12, color: "#64748b", margin: "4px 0 6px" }}>The saved API key is never shown. Enter a new one to replace it.</div>
      <label style={label}>Subdomain</label>
      <input style={input} value={f.subdomain} onChange={(e) => setF({ ...f, subdomain: e.target.value })} />
      <label style={label}>New API key</label>
      <input style={input} type="password" autoComplete="off" value={f.apiKey} onChange={(e) => setF({ ...f, apiKey: e.target.value })} />
      <div style={{ marginTop: 8 }}><button style={btn} disabled={busy || !f.subdomain || !f.apiKey} onClick={runTest}><PlugZap size={12} /> Test connection</button></div>
      <TestResult r={test} />
      {err && <div style={{ color: "#b91c1c", fontSize: 12, marginTop: 10 }}>{err}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button style={btn} onClick={onClose}>Cancel</button>
        <button style={btnPrimary} disabled={busy || !f.subdomain || !f.apiKey} onClick={save}>Save</button>
      </div>
    </Modal>
  );
}

function UsersModal({ client, onClose }) {
  const [users, setUsers] = useState(null);
  const [err, setErr] = useState("");
  const [reset, setReset] = useState(null); // { user, password, done }
  useEffect(() => {
    api(`/api/owner/clients/${client.id}/users`).then((j) => setUsers(j.users)).catch((e) => setErr(e.message));
  }, [client.id]);
  async function doReset() {
    setErr("");
    try { await api(`/api/owner/clients/${client.id}/users`, "PATCH", { userId: reset.user.id, password: reset.password }); setReset({ ...reset, done: true }); }
    catch (e) { setErr(e.message); }
  }
  return (
    <Modal title={`Users — ${client.name}`} onClose={onClose}>
      {err && <div style={{ color: "#b91c1c", fontSize: 12, margin: "6px 0" }}>{err}</div>}
      {!users ? <div style={{ fontSize: 12, color: "#94a3b8", padding: 12 }}>Loading…</div> : (
        <div style={{ marginTop: 8 }}>
          {users.map((u) => (
            <div key={u.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid #f1f5f9", fontSize: 12 }}>
              <div><strong>{u.username}</strong> <span style={{ color: "#64748b" }}>· {u.role}{u.active === false ? " · inactive" : ""}</span></div>
              <button style={btn} onClick={() => setReset({ user: u, password: genPassword(), done: false })}><KeyRound size={12} /> Reset password</button>
            </div>
          ))}
        </div>
      )}
      {reset && (
        <div style={{ marginTop: 12, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 6, padding: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 600 }}>New password for {reset.user.username}</div>
          {reset.done ? (
            <div style={{ fontSize: 12, color: "#166534", marginTop: 6 }}>Updated. Share it securely: <code>{reset.password}</code></div>
          ) : (
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              <input style={{ ...input, fontFamily: "monospace" }} value={reset.password} onChange={(e) => setReset({ ...reset, password: e.target.value })} />
              <button style={btnPrimary} disabled={reset.password.length < 8} onClick={doReset}>Save</button>
            </div>
          )}
        </div>
      )}
      <div style={{ textAlign: "right", marginTop: 14 }}><button style={btn} onClick={onClose}>Close</button></div>
    </Modal>
  );
}

export default function ClientsPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useCurrentUser();
  const [clients, setClients] = useState(null);
  const [err, setErr] = useState("");
  const [modal, setModal] = useState(null); // {type, client?}
  const [tests, setTests] = useState({});

  const load = useCallback(async () => {
    try { setClients((await api("/api/owner/clients")).clients); setErr(""); }
    catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => {
    if (userLoading) return;
    if (!user) router.replace("/login");
    else if (user.role !== "Owner") router.replace("/dashboard");
    else load(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [user, userLoading, router, load]);

  async function toggleActive(c) {
    if (c.active && !window.confirm(`Deactivate ${c.name}? Their users will be locked out immediately.`)) return;
    try { await api(`/api/owner/clients/${c.id}`, "PATCH", { active: !c.active }); load(); } catch (e) { setErr(e.message); }
  }
  async function testSaved(c) {
    setTests((t) => ({ ...t, [c.id]: { ok: false, message: "Testing…" } }));
    try { setTests((t) => ({ ...t, [c.id]: null })); const r = await api(`/api/owner/clients/${c.id}/test`, "POST"); setTests((t) => ({ ...t, [c.id]: r })); }
    catch (e) { setTests((t) => ({ ...t, [c.id]: { ok: false, message: e.message } })); }
  }
  async function signOut() { await fetch("/api/auth/logout", { method: "POST" }); router.replace("/login"); router.refresh(); }

  if (userLoading || !user || user.role !== "Owner") return null;

  return (
    <div style={{ minHeight: "100vh", background: "#f0f4f8" }}>
      <div style={{ background: "white", borderBottom: "1px solid #e2e8f0", padding: "10px 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15, color: "#0f172a" }}><Building2 size={18} color="#2563eb" /> Platform admin · Clients</div>
        <button style={btn} onClick={signOut}><LogOut size={12} /> Sign out</button>
      </div>
      <main style={{ maxWidth: 980, margin: "0 auto", padding: "16px 20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ fontSize: 12, color: "#64748b" }}>Each client has its own BambooHR connection and fully separate data. You can&apos;t view a client&apos;s payroll from here.</div>
          <button style={btnPrimary} onClick={() => setModal({ type: "add" })}><Plus size={13} /> Add client</button>
        </div>
        {err && <div style={{ ...card, padding: 10, color: "#b91c1c", fontSize: 12, marginBottom: 10 }}>{err}</div>}
        <div style={{ ...card, overflow: "hidden" }}>
          <div className="table-scroll">
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
              <thead>
                <tr style={{ background: "#f8fafc" }}>
                  {["Client", "BambooHR", "Users", "Status", ""].map((h) => (
                    <th key={h} style={{ padding: "8px 12px", textAlign: "left", fontSize: 10, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!clients ? (
                  <tr><td colSpan={5} style={{ padding: 20, textAlign: "center", fontSize: 12, color: "#94a3b8" }}>Loading…</td></tr>
                ) : clients.length === 0 ? (
                  <tr><td colSpan={5} style={{ padding: 20, textAlign: "center", fontSize: 12, color: "#94a3b8" }}>No clients yet.</td></tr>
                ) : clients.map((c) => (
                  <tr key={c.id} style={{ borderTop: "1px solid #f1f5f9", opacity: c.active ? 1 : 0.6 }}>
                    <td style={{ padding: "10px 12px", fontSize: 13, fontWeight: 600, color: "#0f172a" }}>{c.name}</td>
                    <td style={{ padding: "10px 12px", fontSize: 12 }}>
                      {c.bambooConnected ? <>{c.bambooSubdomain}.bamboohr.com</> : <span style={{ color: "#b91c1c" }}>Not connected</span>}
                      <TestResult r={tests[c.id]} />
                    </td>
                    <td style={{ padding: "10px 12px", fontSize: 12 }}>{c.userCount ?? 0}</td>
                    <td style={{ padding: "10px 12px", fontSize: 12 }}>
                      <span style={{ padding: "2px 7px", borderRadius: 10, fontSize: 11, fontWeight: 600, background: c.active ? "#dcfce7" : "#f1f5f9", color: c.active ? "#166534" : "#64748b" }}>{c.active ? "Active" : "Inactive"}</span>
                    </td>
                    <td style={{ padding: "10px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                      <button style={{ ...btn, marginRight: 6 }} onClick={() => testSaved(c)}><PlugZap size={12} /> Test</button>
                      <button style={{ ...btn, marginRight: 6 }} onClick={() => setModal({ type: "creds", client: c })}><KeyRound size={12} /> Credentials</button>
                      <button style={{ ...btn, marginRight: 6 }} onClick={() => setModal({ type: "users", client: c })}><Users size={12} /> Users</button>
                      <button style={btn} onClick={() => toggleActive(c)}><Power size={12} /> {c.active ? "Deactivate" : "Activate"}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
      {modal?.type === "add" && <AddClientModal onClose={() => setModal(null)} onDone={load} />}
      {modal?.type === "creds" && <CredentialsModal client={modal.client} onClose={() => setModal(null)} onDone={load} />}
      {modal?.type === "users" && <UsersModal client={modal.client} onClose={() => setModal(null)} />}
    </div>
  );
}
