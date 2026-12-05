import { NextResponse } from "next/server";
import { getPayrollTrend } from "@/services/bamboo/payrollService";
import { handleBambooError } from "@/lib/bamboohr/errors";
import { getSession, resolveAllowedProperties, withClient } from "@/lib/session";

async function GET_impl(request) {
  try {
    const { searchParams } = new URL(request.url);
    const end = searchParams.get("end");
    const weeks = Number(searchParams.get("weeks")) || 6;
    const requestedProperty = searchParams.get("property");

    const session = await getSession();
    const props = resolveAllowedProperties(session, requestedProperty);

    const trend = await getPayrollTrend({ end, weeks });

    if (props) {
      const weeksFiltered = trend.weeks.map((w) => ({
        ...w,
        employeeCosts: w.employeeCosts.filter((e) => props.includes(e.location)),
      }));
      return NextResponse.json({ ...trend, weeks: weeksFiltered });
    }

    return NextResponse.json(trend);
  } catch (err) {
    return handleBambooError(err);
  }
}

export const GET = withClient(GET_impl);
