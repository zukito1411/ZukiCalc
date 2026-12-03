# ZukiCalc

<img src="public/icons/logo.png" alt="ZukiCalc calculator and ZUKI cube logo" width="100" />

**A space for every budget. A clear view of what is left.**

[Open ZukiCalc](https://zukito1411.github.io/ZukiCalc/) · [Build and deployment](https://github.com/zukito1411/ZukiCalc/actions/workflows/deploy-pages.yml)

ZukiCalc is an installable, offline-capable personal budget calculator for Android and desktop browsers. Give each section a name and starting amount, add expenses, and see its leftover immediately. The total at the bottom adds the leftovers; no section borrows from another.

## Features

- Create, edit, duplicate, reorder, and remove budget sections.
- Add named expenses and edit their amounts directly.
- Exact cent-based calculations and clear overspending indicators.
- Automatic saving on the current device, including offline use.
- JSON backups with replace or merge import, validation, and recovery handling.
- A visual theme picker with 11 choices, responsive layouts, keyboard navigation, and accessible controls.
- Philippine peso by default, plus USD, EUR, GBP, JPY, SGD, and AED display options. Changing currency changes the label only; it does not convert values.
- Android home-screen installation, maskable icons, and an update prompt that keeps saved budgets.

## Use and install

1. Open [ZukiCalc](https://zukito1411.github.io/ZukiCalc/) and select **Add section**.
2. Enter a name and starting amount.
3. Choose **Add expense**, then enter each field name and amount.
4. See the **Leftover** at the bottom of each section and **Total leftover** after all sections.

For Android, use **Install app** or Chrome's menu → **Install app / Add to Home screen**. Desktop Chrome and Edge offer an install option in the address bar or browser menu. The app needs one successful online visit before its offline assets are available.

Use **Backup** to save a separate backup snapshot on this browser and inspect its section/expense counts, then choose **Save JSON file** or **Copy JSON** for an external copy. The export uses the latest edited values. Browser downloads may require confirmation; verify the JSON exists in Downloads. Use **Import** to restore the saved device backup or choose a JSON file on another device, then replace the budget or add its sections. Keep a backup before clearing browser data. There is no account or automatic cross-device sync. A browser profile, another browser, and an installed app on another device can have separate data.

### Choose a theme

Select the palette icon in the header to open **Switch theme**. Choose a preview card to apply the look immediately: Automatic, Light, Dark, Corporate Blue, Forest Green, Royal Purple, Ocean Teal, Rose Gold, Sunset Amber, Midnight Blue, or Graphite. **Automatic** follows your device's light/dark setting, including changes while the app is open. Your selection is saved on this device and shared between tabs of this app. Existing Light and Dark preferences are preserved. Themes are also available offline after an online update.

## Privacy and data

Budget data stays in this browser's local storage. ZukiCalc has no budget server, analytics, trackers, or third-party fonts. GitHub Pages serves only the application files. The public example budget is generic; personal budget files do not belong in this repository.

Amounts are stored as whole cents. Supported limits are 100 sections, 200 expenses per section, and a maximum individual amount of 9,999,999,999.99. Aggregate totals are checked for safe integer precision. All supported currencies display two decimal places.

## Development

Requires Node.js 22 or newer. There are no runtime or build dependencies to install.

```sh
npm test
npm run build
npm run dev
```

The development server serves `dist` at `http://localhost:5173` by default. Run `npm run build` after editing, then reload the browser. `--host`, `--port`, `--strictPort`, `HOST`, and `PORT` are supported.

```sh
npm run dev -- --host 127.0.0.1 --port 4173 --strictPort
```

## Automatic GitHub Pages deployment

Every push to `main` runs the **Build and deploy ZukiCalc** workflow:

1. Run calculation, validation, and PWA tests.
2. Build the application into `dist`.
3. Upload the Pages artifact and deploy it to GitHub Pages.

Pull requests run the checks and build without publishing. Manual runs are available under **Actions**. There are no path filters, so every main-branch push triggers the web workflow. Repository **Settings → Pages → Source** must be **GitHub Actions**.

The build uses relative paths so the app works under `/ZukiCalc/` and generates a service-worker cache version from the application contents. Updates wait for the user's **Update app** action. Device budgets survive app updates because the service worker manages application files only.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/budget.js` | Calculation, validation, and backup data model |
| `src/app.js` | UI, local saving, imports, installation, and update flow |
| `src/themes.js` | Saved appearance, system preference, and browser theme color |
| `src/styles.css` | Responsive layouts, theme palettes, and preview cards |
| `public/manifest.webmanifest` | Installable app identity |
| `public/sw.js` | Service-worker source template |
| `public/icons/` | ZukiCalc brand and device icons |
| `scripts/build.mjs` | Dependency-free production packaging |
| `.github/workflows/deploy-pages.yml` | Main-branch build and Pages deployment |

The logo follows the ZukiBox and ZukiMix angular ZUKI cube identity, with a calculator badge for ZukiCalc, now on a slate-gray background across the header, favicon, and PWA icons.
