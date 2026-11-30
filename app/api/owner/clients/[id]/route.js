import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/session";
import { updateClient, publicClient } from "@/lib/db/clients";

// Rename, activate/deactivate, or replace the BambooHR subdomain / API key.
// The key is write-only: it is encrypted on save and never sent back.
export async function PATCH(request, { params }) {
  const session = await requireOwner();
  if (session instanceof NextResponse) return session;

  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  try {
    const updated = await updateClient(id, {
      name: body.name,
      active: body.active,
      subdomain: body.subdomain,
      apiKey: body.apiKey,
    });
    return NextResponse.json({ ok: true, client: publicClient(updated) });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
