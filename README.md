# Currency Lab — training demo

An AI-assisted responsive dashboard based on the [TL Studio vibecoding-training starter](https://github.com/TL-Studio-Company/vibecoding-training). The original GPL v3 license remains in `LICENSE`.

**All currency figures are fictional demo data.** Period buttons rescale sample movements, not real historical observations. No live exchange-rate feed, trading service, user accounts or alert monitoring is provided.

## Features

- Responsive layout and real section links for Trends, Watchlist, Compare and About data.
- Synthetic changes with a matching adaptive chart axis and zero starting baseline.
- Immediate period/currency controls that preserve rapid selection changes.
- Browser-local saved preferences with graceful fallback when storage is blocked.
- Optional server-state synchronization when opened through the Copilot canvas.
- GitHub Actions export, behavior tests and Cloudflare deployment.

## Editable source

Edit `.github/extensions/currency-trends-wireframe/app.html`.

`npm run build` exports that source to `public/index.html`; GitHub Actions runs this export before deploying. Editing only the exported `public/index.html` is temporary: the next build replaces it. The tests verify that source and export agree.

A personal User-scope canvas under `~/.copilot/extensions/` is a separate copy. Changes there do not update this repository automatically. Work in the repository source when updating the published site.

## Local development

Use Node.js 22 or newer. No third-party application dependencies are required.

```bash
npm run build
npm test
npm run dev
```

Open `http://localhost:8000`. In a Dev Container, forward port 8000 through VS Code if necessary. The development server serves the editable source on refresh. You may also serve `public/` with a static server after building.

The public site makes no `/api/state` requests. The canvas server explicitly enables this API only in the Copilot host. Running `extension.mjs` directly with plain Node is not the standalone development command.

## Cloudflare deployment

| Setting | Value |
| --- | --- |
| Configuration | Root `wrangler.jsonc` |
| Worker name | `training` |
| Assets | Root `public/` |
| Workflow | `.github/workflows/deploy.yml` |
| Automatic deployment branch | `testing-branch` |
| Account's website URL | `https://training.eleonakee.workers.dev` |

Set repository Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Keep token values in GitHub Secrets. Register the account's workers.dev subdomain once before deploying. The workflow exports the page, runs tests, and then deploys. Manual run: Actions → Deploy to Cloudflare → Run workflow → choose `testing-branch`.

Keep the root configuration for this website. Changing the Worker name creates a different deployment destination. If you change the publishing branch later, update the workflow and these instructions together.

See `DEPLOYMENT.md` for applying the provided fixes to the existing fork.

## Verification and limitations

The eight automated tests execute the actual inline JavaScript with a small DOM/storage/network adapter. They cover exports, rapid selections, chart scale and bounds, empty selections, saved preferences, navigation destinations and canvas write ordering. They are not browser-rendering tests.

JavaScript syntax and local HTTP behavior were checked. Full visual/mobile browser testing could not run because a runnable browser was unavailable. Check desktop and phone layouts after publishing. The live Cloudflare account and complete Copilot SDK host were not exercised locally.

For a real currency tracker, add a documented rate/history provider, consistent base/quote conventions, observation timestamps and unavailable-data states. Those features are not implemented in this demo.
