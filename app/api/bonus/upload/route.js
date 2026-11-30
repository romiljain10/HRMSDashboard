import { withClient } from "@/lib/session";
import { makeUploadHandler } from "@/lib/weeklyAmount/routeHandlers";
import { getBonusesCollection } from "@/lib/db/collections";

export const POST = withClient(
  makeUploadHandler({
    getCollection: getBonusesCollection,
    amountLabel: "Bonus Amount ($)",
    sheetName: "Bonus Data",
  })
);
