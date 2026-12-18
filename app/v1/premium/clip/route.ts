import { paidRoute } from "@/lib/x402";
import { premiumHandler } from "@/lib/services/premium";

export const { POST, GET } = paidRoute("premium-clip", premiumHandler);
