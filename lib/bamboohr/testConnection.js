// Checks a BambooHR subdomain + API key by reading the employee directory.
// Used by the platform owner's Clients page — either with credentials just
// typed in (before saving) or with a client's stored ones. Never throws:
// returns { ok:false, message } so the UI can show a clear reason.
// Server-only; the key is used for this one request and never returned.

export async function testBambooConnection(subdomain, apiKey) {
  const sub = String(subdomain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.bamboohr\.com$/, "");
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(sub)) return { ok: false, message: "That subdomain looks invalid." };
  if (!apiKey) return { ok: false, message: "Enter the API key." };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`https://${sub}.bamboohr.com/api/v1/employees/directory`, {
      headers: {
        Authorization: "Basic " + Buffer.from(`${String(apiKey).trim()}:x`).toString("base64"),
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: "BambooHR rejected the API key (check the key and that its user can read employees)." };
    }
    if (res.status === 404) return { ok: false, message: "No BambooHR account found at that subdomain." };
    if (!res.ok) return { ok: false, message: `BambooHR returned an error (${res.status}).` };

    const data = await res.json().catch(() => null);
    const employees = Array.isArray(data?.employees) ? data.employees : [];
    const locations = [...new Set(employees.map((e) => e.location).filter(Boolean))].sort();
    return { ok: true, employeeCount: employees.length, locations };
  } catch (err) {
    return { ok: false, message: err.name === "AbortError" ? "BambooHR took too long to respond." : "Couldn't reach BambooHR." };
  } finally {
    clearTimeout(timer);
  }
}
