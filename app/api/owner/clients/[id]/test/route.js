import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/session";
import { getClientById, getBambooCredentials } from "@/lib/db/clients";
import { testBambooConnection } from "@/lib/bamboohr/testConnection";

// Tests the credentials already saved for a client.
export async function POST(request, { params }) {
  const session = await requireOwner();
  if (session instanceof NextResponse) return session;

  const { id } = await params;
  try {
    const client = await getClientById(id);
    if (!client) return NextResponse.json({ error: "Client not found." }, { status: 404 });
    const creds = await getBambooCredentials(id).catch(() => null);
    if (!creds) return NextResponse.json({ ok: false, message: "No BambooHR credentials saved for this client yet." });
    return NextResponse.json(await testBambooConnection(creds.subdomain, creds.apiKey));
  } catch (err) {
    return NextResponse.json({ ok: false, message: err.message });
  }
}
