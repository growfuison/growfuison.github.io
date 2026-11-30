# growfuison.github.io

## AK ZUNO storefront

The storefront is at `/akzuno/`. The source stays on GitHub. Deploy commercial
intake on Cloudflare Workers Free with static assets and D1. GitHub Pages limits
exclude commercial stores, so keep the legacy Pages workflow out of the release
branch's deployment path.

### Deploy on Workers Free

1. Confirm the existing Cloudflare account is on Workers Free. Create the
   `akzuno-orders` D1 database in that account and put its ID in
   `wrangler.toml`. Select a free `workers.dev` subdomain if prompted.
2. Run `npx wrangler@4 d1 migrations apply akzuno-orders --remote` and
   `npx wrangler@4 deploy`. Intake defaults to closed.
3. Verify the public catalogue, mobile layout, privacy notice and closed
   intake. Configure an owner-approved public `BUSINESS_EMAIL` in the Worker
   variables. The operator sends customer updates from that address.
4. Set `ORDER_INTAKE` to `open` for the deployment only after the store has
   confirmed the contact and which product types it can fulfill. Preserve any
   dashboard variables during subsequent deployments or set them in the deploy
   configuration. Submit a marked synthetic request, verify the private D1
   record and status link, and confirm the operator can update the status.
   Close intake if the production check fails.

### Order operations

Use the Cloudflare dashboard's D1 console with the store owner's account.
The request receipt confirms storage and provides a private customer tracking
link. Email follow-up is manual. Review requests and disclose the verified
plan, region, validity, price and delivery terms before sending an offer.
Update `status` and `updated_at` together after each step.

```sql
SELECT id, category, product, plan, region, email, status, created_at
FROM orders WHERE status IN ('received', 'reviewing')
ORDER BY created_at;

UPDATE orders SET status = 'reviewing', updated_at = CURRENT_TIMESTAMP
WHERE id = 'replace-with-request-id' AND status = 'received';
```

Status sequence: received → reviewing → offer_sent → processing → delivered.
Use closed for cancelled or unfulfillable requests. Tell the customer by email
when the offer is ready or delivery changes. Update processing after payment
verification outside the site. Requests expire from tracking after 90 days
and the scheduled job removes expired records daily. Keep the D1 dashboard and
customer data restricted to authorized operators.
