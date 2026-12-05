import { withClient, getSession, allowedProperties } from "@/lib/session";
import { NextResponse } from "next/server";
import { getEmployeeDirectory, getEmployeeKpis } from "@/services/bamboo/employeeService";
import { handleBambooError } from "@/lib/bamboohr/errors";

async function GET_impl(request) {
  try {
    const { searchParams } = new URL(request.url);
    const withKpis = searchParams.get("kpis") === "true";

    // Location-restricted users only get their own locations' employees
    // (and KPIs computed from just those), enforced here on the server.
    const session = await getSession();
    const allowed = allowedProperties(session);
    const all = await getEmployeeDirectory();
    const employees = allowed ? all.filter((e) => allowed.includes(e.location)) : all;
    const kpis = withKpis ? await getEmployeeKpis(employees) : null;

    return NextResponse.json({ employees, kpis });
  } catch (err) {
    return handleBambooError(err);
  }
}

export const GET = withClient(GET_impl);
