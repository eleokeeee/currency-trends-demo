# Apply fixes to the existing GitHub fork

Keep the existing fork and its Git history. The fixed ZIP excludes `.git/`, credentials, Finder metadata and obsolete deployment files. No changes have been pushed or deployed on your behalf.

## Apply the patch

Download `Currency_Website_Fixes.patch` and put it in the existing local `vibecoding-training` folder on your Mac. It will also be visible in the mounted Dev Container project.

In VS Code's container terminal:

```bash
cd /workspaces/vibecoding-training
git branch --show-current
git status --short
```

The branch should be `testing-branch`. The patch is based on the ZIP you supplied. Preserve any newer edits. Check compatibility before applying it:

```bash
git apply --check Currency_Website_Fixes.patch
```

If it prints no error, apply it:

```bash
git apply Currency_Website_Fixes.patch
```

If the check reports an error, stop and share the message rather than forcing the patch. It updates project files and removes the misplaced duplicate workflow/configuration; it does not change remotes, branch names or Git history.

## Verify

Run each command separately:

```bash
npm run build
npm test
npm run dev
```

Eight tests should pass. Open `http://localhost:8000` through the VS Code forwarded port. Try the controls and real navigation sections. Stop the local server with Ctrl+C before continuing in the same terminal.

## Commit and push

Review the changes:

```bash
git diff --stat
git status --short
```

Stage project paths only, leaving the downloaded patch out of the commit:

```bash
git add -A -- .github public scripts test package.json package-lock.json README.md DEPLOYMENT.md .gitignore
git commit -m "Fix currency demo and Cloudflare deployment"
git push origin testing-branch
```

If push is rejected because GitHub has newer commits, run `git pull --rebase origin testing-branch`, then push only after it completes successfully. If conflicts occur, stop and inspect them; do not force push.

## Check deployment

Open the repository's Actions tab. Pushing to `testing-branch` now triggers Deploy to Cloudflare automatically. You can also run the workflow manually, choosing `testing-branch`.

The job exports the page, runs the behavior tests and deploys root `public/` to Worker `training`. After the job turns green, refresh `https://training.eleonakee.workers.dev`. Use the URL in the deployment log if the Cloudflare account differs.

Existing Actions secrets remain on GitHub. Do not copy their values into source files. The site clearly labels demo data; deployment does not turn the synthetic examples into real market observations.

## Full fixed ZIP alternative

`vibecoding-training-fixed.zip` contains the complete corrected source. For manual copying, include hidden folders such as `.github`, preserve the repository's existing `.git/`, and remove these old files if they remain:

- `.github/.github/workflows/deploy-cloudflare.yml`
- `.github/extensions/wrangler.jsonc`

The patch is preferable because it handles those removals and checks compatibility before applying changes.
