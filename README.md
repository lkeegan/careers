# Careers

Everyone opens the same page and enters a name. The lobby shows who is online and who has chosen a secret formula. Any seated player can start once all players are online and ready. The table holds two to six players. Each player chooses an individual 60-point formula.

The game assumes a trusted group. There are no accounts. A browser remembers its seat, and another device can take over an offline seat and see its formula. Any seated player can end the shared game after confirming.

## Install as an app

The game can be added to a home screen or desktop from the Pages URL.

- iPad or iPhone: in Safari, choose **Share → Add to Home Screen**.
- Android or desktop Chrome: choose **Install app** from the browser menu.

Every load checks for the latest version. An app left open keeps its version until it is closed and reopened. Playing needs a connection.

## Local development

The game is written in TypeScript. Use Node.js 24 and pnpm 11. The exact pnpm version is pinned in `package.json`. From the repository root, run these commands.

```sh
pnpm install --frozen-lockfile
pnpm start
```

Open the URL Wrangler prints, usually `http://localhost:8787`. Wrangler serves the browser files and runs the Worker and Durable Object locally. No Cloudflare account is needed for local play.

- To test multiple players on one computer, open separate browser profiles. Tabs in the same profile share a seat.
- To play on a trusted local network, run `pnpm run lan` and open the computer’s LAN address on the other devices.
- Run `pnpm test` for the engine, lobby and randomized game tests, and `pnpm run typecheck` to check the types. Node runs the TypeScript directly, so the tests do not check types themselves.
- Run `pnpm run test:browser` to play through the main screens in Chrome and in Safari’s engine. It needs Chrome, and `pnpm exec playwright install --with-deps webkit` once. Add `--project chrome` to use Chrome alone.
- Run `pnpm run build` to generate the static frontend in `dist/`. The frontend needs a running Worker for multiplayer.

## Deployment

The frontend runs on GitHub Pages. A Cloudflare Worker handles WebSocket connections at `/api/socket` and routes them to one Durable Object. The table persists across reconnects and expires after 30 days without a move.

### Cloudflare Worker

1. Run `pnpm install --frozen-lockfile` and authenticate with `pnpm exec wrangler login`.
2. Run `pnpm run deploy` from the repository root. It checks the types and runs the tests first. Wrangler uses `wrangler.jsonc` to deploy `careers-worker` and create its Durable Object binding and storage.
3. Copy the deployed HTTPS Worker URL for the Pages build. For automatic Worker deployments, connect the repository to Cloudflare Workers Builds using branch `main`, the repository root and deploy command `pnpm run deploy`.

The Worker accepts WebSocket connections from its own origin, `https://keegan.ch`, `https://www.keegan.ch` and `https://lkeegan.github.io`. For a different Pages host, add its origin to `src/server/worker.ts` and redeploy the Worker.

### GitHub Pages

1. In the repository’s **Settings → Pages**, select **GitHub Actions** as the source.
2. If the Worker URL differs from `https://careers-worker.liam-9fd.workers.dev`, set the repository variable `WORKER_URL` under **Settings → Secrets and variables → Actions → Variables**. Use the HTTPS origin without the socket path.
3. Push to `main` or manually run **Deploy to GitHub Pages** from the Actions tab. The [workflow](.github/workflows/deploy.yml) checks the types, tests the game, plays it in Chrome and in Safari’s engine, builds the frontend and publishes only `dist/`. Pull requests run the checks without publishing.

After deployment, open the Pages URL in two browser profiles. Join with different names, save both formulas and check that either player can start the same game.
