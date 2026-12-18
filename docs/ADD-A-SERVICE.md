# Add a new paid service (3 steps)

Say you want to sell a weather lookup at $0.10/call.

## 1. Register it in `lib/agent-config.ts`

Add an entry to `SERVICES`:

```ts
{
  slug: "weather",
  name: "Weather Lookup",
  description: "Current weather for any city. Pay per call — no API key, no account.",
  priceEnv: "PRICE_WEATHER",
  defaultPrice: "$0.10",
  inputExample: { city: "Houston" },
  inputSchema: { city: { type: "string", description: "City name." } },
  inputRequired: ["city"],
  outputExample: { city: "Houston", tempF: 91, conditions: "Sunny" },
},
```

The homepage, `/openapi.json`, and `/.well-known/x402` update automatically.

## 2. Write the logic in `lib/services/weather.ts`

Copy `lib/services/api-bridge.ts` and rename the handler. Rules that keep
buyers happy and payments correct:

- Validate input first; return **400** for bad input (never charged).
- Do the work; on any failure return `fail("...")` (**502**, never charged).
- Return `NextResponse.json(...)` on success — only 2xx settles payment.

## 3. Create the route `app/api/weather/route.ts`

```ts
import { paidRoute } from "@/lib/x402";
import { weatherHandler } from "@/lib/services/weather";

export const { POST, GET } = paidRoute("weather", weatherHandler);
```

Done. Test in free mode, then deploy. After its first settled mainnet
payment, the service is eligible for Bazaar auto-indexing.
