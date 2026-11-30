import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/session";
import { testBambooConnection } from "@/lib/bamboohr/testConnection";

// Tests a subdomain + key typed into the form, before anything is saved.
export async function POST(request) {
  const session = await requireOwner();
  if (session instanceof NextResponse) return session;
  const { subdomain, apiKey } = await request.json().catch(() => ({}));
  return NextResponse.json(await testBambooConnection(subdomain, apiKey));
}
