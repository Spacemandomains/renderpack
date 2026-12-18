import { paidRoute } from "@/lib/x402";
import { purchaseHandler } from "@/lib/services/purchase";

export const { POST, GET } = paidRoute("credits-purchase", purchaseHandler);
