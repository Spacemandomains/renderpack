# Go-live checklist

1. **Wallet** — create/open a Coinbase Wallet and copy the **Base address**
   (`0x…`). Only the public address goes in `PAY_TO_ADDRESS`. Never share
   the seed phrase with anyone, ever.
2. **CDP keys (for Bazaar cataloging)** — at https://cdp.coinbase.com
   create a free API key; set `CDP_API_KEY_ID` and `CDP_API_KEY_SECRET`
   in Vercel. The secret is shown once — store it only in Vercel.
   (No CDP keys? Set `FACILITATOR_URL=https://facilitator.payai.network`
   instead — payments work, Bazaar auto-indexing does not.)
3. **Mainnet switch** — set `X402_NETWORK=eip155:8453` and
   `SERVICE_ORIGIN=https://your-domain.vercel.app`.
4. **Deploy** — push to GitHub, import into Vercel, set all env vars for
   Production + Preview, deploy.
5. **Verify unpaid** — `curl -X POST https://your-domain.vercel.app/api/text-insight -H 'Content-Type: application/json' -d '{}'`
   must return **HTTP 402** naming your address and price.
   Run `node scripts/validate.mjs https://your-domain.vercel.app`.
6. **Test payment** — make one real paid call with an x402 buyer tool or
   wallet holding a little USDC on Base. Confirm the USDC lands in your
   wallet and the response is correct.
7. **List it** — see `docs/DIRECTORIES.md`. The first settled payment is
   what triggers Coinbase Bazaar indexing; verify your endpoints appear
   in the Bazaar catalog before submitting elsewhere.

Testnet first if you prefer: leave `X402_NETWORK=eip155:84532` and use
Base Sepolia test USDC — everything behaves identically with fake money.
