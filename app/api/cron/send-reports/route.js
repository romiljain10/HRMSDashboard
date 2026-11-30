import { NextResponse } from "next/server";
import { getReportSubscriptionsCollection, getClientsCollection } from "@/lib/db/collections";
import { runWithClient } from "@/lib/tenant";
import { sendReportForSubscription, lastCompleteWeek } from "@/lib/reports/sendScheduledReport";

function isDueToday(sub, now) {
  // Never send twice in the same calendar day, regardless of schedule match.
  if (sub.lastSentAt) {
    const last = new Date(sub.lastSentAt);
    if (last.toDateString() === now.toDateString()) return false;
  }
  if (sub.frequency === "weekly") return now.getDay() === sub.dayOfWeek;
  if (sub.frequency === "monthly") return now.getDate() === sub.dayOfMonth;
  return false;
}

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  // Fail closed: without a configured secret nobody can trigger a send run.
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET is not configured on the server." }, { status: 500 });
  }
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const now = new Date();
  const results = { sent: [], failed: [], skipped: 0 };

  // One pass per active client: each runs inside that client's context, so
  // its subscriptions, BambooHR credentials and cache are its own.
  let clients;
  try {
    clients = await (await getClientsCollection()).find({ active: true }).toArray();
  } catch (err) {
    return NextResponse.json({ error: `Database error: ${err.message}` }, { status: 500 });
  }

  for (const client of clients) {
    const clientId = String(client._id);
    await runWithClient(clientId, async () => {
      let collection;
      let subscriptions;
      try {
        collection = await getReportSubscriptionsCollection();
        subscriptions = await collection.find({ active: true }).toArray();
      } catch (err) {
        results.failed.push({ client: client.name, error: `Database error: ${err.message}` });
        return;
      }

      for (const sub of subscriptions) {
        if (!isDueToday(sub, now)) {
          results.skipped += 1;
          continue;
        }

        try {
          await sendReportForSubscription(sub, { now });
          await collection.updateOne({ _id: sub._id }, { $set: { lastSentAt: now } });
          results.sent.push({ client: client.name, id: sub._id, reportKey: sub.reportKey, recipients: sub.recipients });
        } catch (err) {
          results.failed.push({ client: client.name, id: sub._id, reportKey: sub.reportKey, error: err.message });
        }
      }
    });
  }

  return NextResponse.json(results);
}
