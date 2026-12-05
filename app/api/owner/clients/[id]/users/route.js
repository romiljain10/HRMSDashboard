import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireOwner } from "@/lib/session";
import { getClientById } from "@/lib/db/clients";
import { listUsers, createUser } from "@/lib/db/users";
import { getUsersCollection } from "@/lib/db/collections";
import { hashPassword } from "@/lib/auth";

async function loadClient(id) {
  try {
    return await getClientById(id);
  } catch {
    return null;
  }
}

export async function GET(request, { params }) {
  const session = await requireOwner();
  if (session instanceof NextResponse) return session;
  const { id } = await params;
  if (!(await loadClient(id))) return NextResponse.json({ error: "Client not found." }, { status: 404 });
  const users = await listUsers(id);
  return NextResponse.json({
    users: users.map((u) => ({ id: String(u._id), username: u.username, name: u.name, role: u.role, property: u.property || null, properties: Array.isArray(u.properties) && u.properties.length ? u.properties : (u.property ? [u.property] : []), active: u.active })),
  });
}

// Add a user to a client (usually an Admin when the original one is gone).
export async function POST(request, { params }) {
  const session = await requireOwner();
  if (session instanceof NextResponse) return session;
  const { id } = await params;
  if (!(await loadClient(id))) return NextResponse.json({ error: "Client not found." }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  try {
    const user = await createUser({ ...body, createdBy: session.username, clientId: id });
    return NextResponse.json({ ok: true, user: { id: String(user._id), username: user.username } });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}

// Reset one of the client's users' passwords: { userId, password }.
export async function PATCH(request, { params }) {
  const session = await requireOwner();
  if (session instanceof NextResponse) return session;
  const { id } = await params;
  const { userId, password } = await request.json().catch(() => ({}));
  if (!password || String(password).length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }
  let oid;
  try {
    oid = new ObjectId(String(userId));
  } catch {
    return NextResponse.json({ error: "Invalid user id." }, { status: 400 });
  }
  const col = await getUsersCollection();
  // The user must belong to THIS client — an owner can't reset across clients by mistake.
  const result = await col.updateOne({ _id: oid, clientId: String(id) }, { $set: { passwordHash: await hashPassword(String(password)) } });
  if (result.matchedCount === 0) return NextResponse.json({ error: "User not found in this client." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
