import { withClient } from "@/lib/session";
import { makeListCreateHandlers } from "@/lib/weeklyAmount/routeHandlers";
import { getBonusesCollection } from "@/lib/db/collections";

const handlers = makeListCreateHandlers({ getCollection: getBonusesCollection });
export const GET = withClient(handlers.GET);
export const POST = withClient(handlers.POST);
