import { withClient } from "@/lib/session";
import { makeTemplateHandler } from "@/lib/weeklyAmount/routeHandlers";

export const GET = withClient(
  makeTemplateHandler({
    amountLabel: "Gratuity Amount ($)",
    sheetName: "Gratuity Data",
    exampleRows: [
      { employeeName: "John Smith", amount: 100 },
      { employeeName: "Sam", amount: 50 },
      { employeeName: "Bob", amount: 75 },
    ],
    fileLabel: "Gratuity",
  })
);
