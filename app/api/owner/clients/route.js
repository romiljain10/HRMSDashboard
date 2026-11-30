import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/session";
import { listClients, createClient, publicClient } from "@/lib/db/clients";
import { createUser } from "@/lib/db/users";
import { getClientsCollection, getUsersCollection } from "@/lib/db/collections";
import { ObjectId } from "mongodb";

export async function GET() {
  const session = await requireOwner();
  if (session instanceof NextResponse) return session;
  try {
    return NextResponse.json({ clients: await listClients() });
  } catch (err) {
    return NextResponse.json({ error: `Database error: ${err.message}` }, { status: 500 });
  }
}

/**
 * Creates a client and its first Admin user in one step. If creating the
 * Admin fails (e.g. username taken) the client is removed again so a
 * half-created client never lingers.
 */
export async function POST(request) {
  const session = await requireOwner();
  if (session instanceof NextResponse) return session;

  const body = await request.json().catch(() => ({}));
  const { name, subdomain, apiKey, admin } = body;
  if (!admin?.username || !admin?.password) {
    return NextResponse.json({ error: "Enter a username and password for the client's first Admin." }, { status: 400 });
  }

  let client;
  try {
    client = await createClient({ name, subdomain, apiKey, createdBy: session.username });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }

  try {
    await createUser({
      username: String(admin.username).trim(),
      password: admin.password,
      name: admin.name || admin.username,
      role: "Admin",
      property: null,
      createdBy: session.username,
      clientId: String(client._id),
    });
  } catch (err) {
    await (await getClientsCollection()).deleteOne({ _id: new ObjectId(String(client._id)) });
    return NextResponse.json({ error: `Client not created: ${err.message}` }, { status: 400 });
  }

  return NextResponse.json({ ok: true, client: publicClient(client, { userCount: 1 }) });
}
