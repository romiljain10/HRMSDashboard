import { NextResponse } from "next/server";
import { requireRole, withClient } from "@/lib/session";
import { listUsers, createUser, ensureUsersImported } from "@/lib/db/users";

async function GET_impl() {
  const session = await requireRole(["Admin"]);
  if (session instanceof NextResponse) return session;

  try {
    await ensureUsersImported();
    const users = await listUsers(session.clientId);
    return NextResponse.json({
      users: users.map((u) => ({
        id: u._id,
        username: u.username,
        name: u.name,
        role: u.role,
        property: u.property || null,
        properties: Array.isArray(u.properties) && u.properties.length ? u.properties : (u.property ? [u.property] : []),
        active: u.active,
        createdAt: u.createdAt,
        createdBy: u.createdBy,
      })),
    });
  } catch (err) {
    return NextResponse.json({ error: `Database error: ${err.message}` }, { status: 500 });
  }
}

async function POST_impl(request) {
  const session = await requireRole(["Admin"]);
  if (session instanceof NextResponse) return session;

  const body = await request.json().catch(() => ({}));
  try {
    const user = await createUser({ ...body, createdBy: session.username, clientId: session.clientId });
    return NextResponse.json({ ok: true, user: { id: user._id, username: user.username, name: user.name, role: user.role } });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}

export const GET = withClient(GET_impl);
export const POST = withClient(POST_impl);
