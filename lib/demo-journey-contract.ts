import { z } from "zod";
export const demoJourneyBase = "/api/demo/journey";
export const demoVariantSchema = z.enum(["before", "after"]);
export const demoAuditInput = z.object({ variant: demoVariantSchema }).strict();
export const demoInquiryInput = z.object({ auditId: z.string().regex(/^[a-f0-9]{32}$/) }).strict();
export const demoOrigins = { before: "https://flowledger-before.example.com/", after: "https://flowledger-after.example.com/" } as const;
export const demoReceiptSchema = z.object({ receiptId: z.string().regex(/^[a-f0-9]{32}$/), receivedAt: z.string().datetime(), status: z.literal("received") }).strict();
export const demoPendingSchema = z.discriminatedUnion("kind", [
  z.object({ version: z.literal(1), kind: z.literal("audit"), key: z.string().regex(/^[a-f0-9]{32}$/), variant: demoVariantSchema }).strict(),
  z.object({ version: z.literal(1), kind: z.literal("inquiry"), key: z.string().regex(/^[a-f0-9]{32}$/), auditId: z.string().regex(/^[a-f0-9]{32}$/) }).strict(),
]);
export type DemoPending = z.infer<typeof demoPendingSchema>;
