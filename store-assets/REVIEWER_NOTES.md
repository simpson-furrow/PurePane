# PurePane reviewer notes and test instructions

No account, paid feature, external hardware, or test credentials are required.

## Single purpose

PurePane captures the user-selected active webpage and exports the rendered pixels as a PDF, a PNG, or both.

## Test steps

1. Open a normal public webpage with enough content to scroll.
2. Click the PurePane toolbar icon.
3. Leave **Full page**, **Page top**, and **Clean up overlays** selected.
4. Click **Capture page** and keep the tab active while PurePane scrolls.
5. Confirm that the page returns to its starting scroll position and a **Capture ready** tab opens.
6. Change the PDF page format or metadata toggles to confirm that the existing capture can be reconfigured without recapturing.
7. Click **Download PDF** and confirm Chrome opens its save flow.
8. Repeat with **Download PNG** if desired.
9. For visible-area behavior, choose **Visible area** in the popup and capture a normal webpage.

## Expected behavior and limitations

- All processing is local. The extension makes no network requests and requires no backend.
- Full-page capture requires the source tab to stay active and at the same window size while the extension scrolls.
- Chrome prevents content-script injection on protected browser pages, including the Chrome Web Store and `chrome://` pages. This is an expected browser restriction. PurePane detects known protected pages and offers visible-area capture instead.
- A webpage whose primary content scrolls inside a custom nested container may not expand like a normal document-scrolling page.
- Extremely long PNG output is split into numbered PNG sections in a ZIP when browser canvas limits require it.

## Permission summary

PurePane has no host permissions. `activeTab` and `scripting` provide temporary page access only after a user action. `offscreen` performs local canvas/PDF rendering, `downloads` saves explicitly requested output, and `storage` holds local preferences plus short-lived session state.
