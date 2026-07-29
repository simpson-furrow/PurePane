# PurePane Chrome Web Store listing

Use this file as the copy/paste source for the Developer Dashboard.

## Product details

**Name (from manifest)**

PurePane

**Summary (from manifest, 69 characters)**

Capture visible or full webpages as pixel-faithful PDF and PNG files.

**Category**

Productivity

**Language**

English

**Detailed description**

PurePane turns the current webpage into a pixel-faithful PDF, a continuous PNG, or both. It captures the rendered page instead of invoking webpage print styles, so the result stays close to what you see in Chrome.

Features:

• Capture the full page or only the visible area
• Start a full-page capture at the page top or your current position
• Hide common cookie notices, chat bubbles, and floating overlays
• Choose additional page elements to remove before capture
• Keep fixed headers and other fixed elements from repeating
• Export A4 or US Letter PDFs in portrait or landscape
• Use smart page breaks to keep page elements together where possible
• Export a continuous high-resolution PNG, with automatic ZIP sections for exceptionally long pages
• Optionally add the source URL and local ISO 8601 capture time
• Save per-site cleanup rules and capture defaults locally

PurePane works locally. It has no accounts, uploads, remote services, analytics, advertising, or capture history. Captured pixels remain in temporary extension memory and expire after 30 minutes or when the capture is discarded.

Chrome blocks page scripting on protected browser surfaces such as the Chrome Web Store and chrome:// pages. PurePane offers visible-area capture where Chrome allows it and explains when full-page capture is unavailable.

## URLs

Publish the `docs/` directory with GitHub Pages first, then use:

- Homepage: `https://simpson-furrow.github.io/PurePane/`
- Privacy policy: `https://simpson-furrow.github.io/PurePane/privacy.html`
- Support: `https://simpson-furrow.github.io/PurePane/support.html`

If the Pages URL differs because the repository or account name changes, replace all three URLs before submission.

## Graphic assets

Upload:

- Store icon: `dist/icons/icon-128.png`
- Screenshot 1: `store-assets/output/01-capture-popup-1280x800.png`
- Screenshot 2: `store-assets/output/02-settings-1280x800.png`
- Small promo tile: `store-assets/output/promo-small-440x280.png`

The marquee tile and YouTube promotional video are optional and intentionally omitted for the first submission.

## Privacy practices

**Single purpose**

PurePane captures the webpage the user explicitly selects and exports its rendered pixels as a PDF, a PNG, or both.

**Permission justifications**

- `activeTab`: Grants temporary access to the current tab only after the user clicks PurePane or invokes its shortcut. PurePane needs that temporary access to capture the visible pixels and to read the current page title and URL for the user-requested output. It requests no persistent host access.
- `downloads`: Starts a Chrome-managed file download only after the user clicks Download PDF or Download PNG on the results page.
- `offscreen`: Creates a local offscreen document to retain captured pixel tiles temporarily and render PDF or PNG output. A Manifest V3 service worker has no DOM or canvas for this work.
- `scripting`: Injects PurePane's bundled content script into the active tab after a user action. The script measures and scrolls the page, temporarily hides selected overlays, identifies page-break hints, and restores the page when capture finishes.
- `storage`: Stores capture preferences and optional per-site cleanup selectors in local extension storage. It also stores short-lived capture status and result-tab mappings in session storage. Storage access is restricted to trusted extension contexts.

**Host permissions**

None.

**Remote code**

Select: **No, I am not using remote code.**

**User data categories**

Disclose these categories because Chrome's policy treats local processing as data handling:

- Website content: rendered page pixels and page content selected for capture.
- Web history: the current page URL and title handled only when the user invokes a capture.

Do not select financial information, authentication information, personal communications, location, health information, or user activity as separate collection purposes. PurePane may visually capture such material if it happens to appear on a page, but it does not inspect, classify, transmit, or separately collect those categories; they remain part of the user-selected website-content image.

**Data-use certifications**

Truthfully certify that:

- the data is used only for PurePane's single capture/export purpose;
- the data is not sold or transferred to third parties;
- the data is not used or transferred for purposes unrelated to the single purpose;
- the data is not used or transferred for creditworthiness or lending; and
- these disclosures match the published privacy policy.

## Distribution

- Visibility: **Public** (choose **Unlisted** first only if you want a soft launch; review requirements are the same)
- Regions: all regions
- In-app purchases: no
- Mature content: no
- Deferred publishing: recommended for the first submission, so approval does not immediately make the listing live
