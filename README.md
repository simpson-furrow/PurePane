# PurePane

PurePane is a private, local-only Chromium extension that scrolls a webpage once and retains its rendered pixels temporarily so the user can download a PDF, a continuous PNG, or both. It does not invoke webpage print styles and never uploads a capture.

## Install locally

1. Run `npm install` and `npm run build` in this directory.
2. Open `chrome://extensions` or the equivalent page in Edge/Brave.
3. Enable **Developer mode**.
4. Choose **Load unpacked** and select the absolute `dist` directory in this project.
5. Pin PurePane to the toolbar.

For local `file://` pages, enable **Allow access to file URLs** in the extension details.

## Use

- Open the toolbar popup and choose full page or visible area.
- For full page, choose **Page top** or **Right here**.
- Optionally set a delay or choose elements to remove.
- Select **Capture page** and keep the source tab active at the same size while PurePane scrolls.
- PurePane restores the source page and opens a **Capture ready** tab.
- Choose PDF or PNG only when you are ready to download.

The results page can change paper format, smart page breaks, and URL/time metadata without recapturing. PNG is continuous and high-resolution; exceptionally long images are delivered as numbered PNG sections in a ZIP.

The quick-capture shortcut is `Command+Shift+Y` on macOS and `Ctrl+Shift+Y` elsewhere. Use **Customize** in PurePane to open Chromium's native shortcut settings.

## Settings

The dedicated settings page controls:

- A4 or US Letter, portrait or landscape (A4 portrait by default)
- Smart PDF page breaks
- URL and local ISO 8601 timestamp metadata for PDF and PNG
- Overlay cleanup and fixed-element defaults
- Saved per-site cleanup rules
- Shortcut customization

## Privacy and permissions

- `activeTab`: temporary page access only after a toolbar or shortcut action.
- `scripting`: measures, cleans, and scrolls the selected page.
- `offscreen`: temporarily retains capture tiles and creates local output files.
- `downloads`: opens a save dialog only after the user chooses PDF or PNG.
- `storage`: stores preferences and optional per-site cleanup selectors locally.

No host permissions, remote services, analytics, advertising, or capture history are used. Capture pixels are held in memory until the results tab is discarded/closed or the 30-minute safety expiry is reached.

## Development

```sh
npm run check
npm test
npm run build
npm run verify-build
```

Load `dist`, not the source directory. Rebuild and reload the extension after source changes.

## Chrome Web Store release

Submission copy, privacy declarations, reviewer instructions, and listing assets live in `store-assets/`. The public privacy/support site is in `docs/`.

```sh
npm run package:store
npm run assets:store
```

The upload-ready ZIP is written to `release/`. The generated store images are written to `store-assets/output/`. See `store-assets/LISTING.md` for the dashboard fields and URLs.

## Current browser limitations

Full-page capture requires page scripting, which Chromium blocks on protected browser surfaces such as the Chrome Web Store and certain `chrome://` pages. PurePane identifies known protected pages in the popup and offers visible-area capture instead. Pages whose primary content scrolls inside a custom nested container are not yet expanded like normal document-scrolling pages. Elements taller than a complete PDF sheet must still be split even when smart page breaks are enabled.

## License

PurePane is available under the [MIT License](LICENSE).
