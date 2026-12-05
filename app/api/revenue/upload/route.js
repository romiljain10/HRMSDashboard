import { NextResponse } from "next/server";
import { requireRole, allowedProperties, withClient } from "@/lib/session";
import { parseRevenueUpload } from "@/lib/revenue/parseUpload";
import { getRevenueSnapshotsCollection } from "@/lib/db/collections";

async function POST_impl(request) {
  const session = await requireRole(["Admin", "Payroll Manager"]);
  if (session instanceof NextResponse) return session;

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const { rows, errors } = parseRevenueUpload(buffer);

  if (errors.length > 0) {
    return NextResponse.json(
      { error: "This file has validation errors — nothing was saved.", details: errors },
      { status: 400 }
    );
  }

  if (rows.length === 0) {
    return NextResponse.json({ error: "No data rows found in this file." }, { status: 400 });
  }

  // A location-restricted user may only upload rows for their own locations;
  // the whole file is rejected so nothing is half-saved.
  const allowed = allowedProperties(session);
  if (allowed) {
    const outside = [...new Set(rows.map((r) => r.property).filter((p) => !allowed.includes(p)))];
    if (outside.length > 0) {
      return NextResponse.json(
        {
          error: "Your account is restricted to specific locations — this file has rows for other locations, so nothing was saved.",
          details: outside.map((p) => `Rows for "${p}" are not allowed for your account.`),
        },
        { status: 403 }
      );
    }
  }

  const now = new Date();
  const documents = rows.map((row) => ({
    ...row,
    uploadedBy: session.username,
    uploadedAt: now,
    sourceFileName: file.name || "upload.xlsx",
  }));

  try {
    const collection = await getRevenueSnapshotsCollection();
    const result = await collection.insertMany(documents);
    return NextResponse.json({
      ok: true,
      inserted: result.insertedCount,
      properties: [...new Set(rows.map((r) => r.property))],
    });
  } catch (err) {
    return NextResponse.json({ error: `Database error: ${err.message}` }, { status: 500 });
  }
}

export const POST = withClient(POST_impl);
