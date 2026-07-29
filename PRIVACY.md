# PurePane Privacy Policy

Effective date: July 29, 2026

PurePane is a Chrome extension for capturing a webpage as a PDF, a PNG, or both. Its single purpose is to create user-requested webpage captures and downloadable files.

## Data PurePane handles

When you start a capture, PurePane temporarily handles:

- the visible content and rendered pixels of the webpage you chose to capture;
- the current page title and URL, which are used for the capture preview, file metadata, and optional URL label;
- selectors for page elements you explicitly choose to hide; and
- extension preferences such as output format, page size, capture behavior, and saved per-site cleanup rules.

Because a captured webpage may contain personal or sensitive information, you should review the page before starting a capture and protect the files you download.

## How the data is used

PurePane uses this data only to provide its user-facing capture, cleanup, preview, and export features. It does not use captured content or browsing information for analytics, advertising, profiling, credit decisions, or any unrelated purpose.

PurePane's use of information complies with the Chrome Web Store User Data Policy, including the Limited Use requirements.

## Local processing and storage

PurePane processes captures entirely on your device. It does not upload captured pixels, webpage content, page titles, URLs, or preferences to the developer or to any third party.

Captured pixels are retained temporarily in extension memory while the results tab is available. They are deleted when you discard the capture, close the results tab after any active download completes, or the 30-minute safety period expires.

Preferences and optional per-site cleanup selectors are stored locally with `chrome.storage.local` until you change or clear them or uninstall the extension. Short-lived capture status and result-tab mappings use `chrome.storage.session` and are cleared with the browser session.

## Sharing and sale

PurePane does not sell, rent, share, or transfer user data. It contains no advertising, analytics, tracking pixels, remote services, or accounts. The developer cannot read your captured content.

Downloaded PDF and PNG files are saved to a location you choose through Chrome. After download, those files are under your control.

## Permissions

PurePane requests only the Chrome permissions needed for its capture feature:

- `activeTab` grants temporary access to the current tab only after you invoke PurePane.
- `scripting` measures and scrolls the selected page and temporarily hides chosen overlays during capture.
- `offscreen` retains capture tiles and renders PDF or PNG output locally.
- `downloads` saves a file only after you choose a download action.
- `storage` saves local preferences, cleanup rules, and short-lived capture state.

PurePane requests no persistent website or host permissions.

## Security

PurePane restricts its extension storage to trusted extension contexts and does not execute remotely hosted code. No captured user data is transmitted over a network.

## Changes

If this policy changes, the effective date above will be updated. Any change that affects the Chrome Web Store privacy disclosures will also be reflected in the extension listing.

## Contact

Questions or privacy requests may be submitted through the [PurePane support page](https://github.com/simpson-furrow/PurePane/issues).
