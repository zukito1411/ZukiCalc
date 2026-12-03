# ZukiCalc maintenance

- Preserve the independent-section calculation model. Never carry one section's leftover into another section's starting amount.
- Store money as exact integer cents. Validate imports and guard aggregate precision.
- Keep personal budgets out of source, examples, screenshots, tests, and deployment assets. Public examples must be generic.
- Maintain responsive Android and desktop layouts, accessible controls, and local saving with JSON backup/restore.
- Preserve the ZUKI family logo with its calculator detail.
- Keep the app installable and offline-capable under the GitHub Pages `/ZukiCalc/` subpath.
- Run `npm test` and `npm run build` before delivering code changes.
- Every push to `main` must run the web build and GitHub Pages deployment. Do not add path filters or CI-skip markers. Pull requests must test/build without deploying.
- After a requested push or publication, check the workflow result and report deployment failures rather than implying the website is live.
- Use the smallest dependency-free implementation that handles the requested behavior. Keep build output out of source control.
