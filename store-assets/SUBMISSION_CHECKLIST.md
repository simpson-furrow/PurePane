# PurePane Chrome Web Store submission checklist

## 1. Final local verification

- [ ] Run `npm run check`.
- [ ] Run `npm test`.
- [ ] Run `npm run package:store`.
- [ ] Run `npm run assets:store`.
- [ ] Run `npm run verify:store`.
- [ ] Load `dist/` unpacked in Chrome and perform one last full-page PDF and PNG capture.
- [ ] Confirm `release/purepane-0.3.0-chrome-web-store.zip` is the file you will upload.

## 2. Publish the policy and support pages

- [ ] Push the `docs/` directory to the default GitHub branch.
- [ ] In the GitHub repository, open **Settings → Pages**.
- [ ] Under **Build and deployment**, choose **Deploy from a branch**.
- [ ] Select the default branch and the `/docs` folder, then save.
- [ ] Wait for the Pages deployment to finish.
- [ ] Open these URLs in a private browser window and confirm they work without a GitHub login:
  - `https://simpson-furrow.github.io/PurePane/`
  - `https://simpson-furrow.github.io/PurePane/privacy.html`
  - `https://simpson-furrow.github.io/PurePane/support.html`
- [ ] Confirm the linked GitHub Issues support page is public. If the repository is private, replace the support links and dashboard Support URL with a public support channel.

## 3. Prepare the developer account

- [ ] Sign in to the Chrome Web Store Developer Dashboard using the permanent Google account that should own PurePane.
- [ ] Accept the developer agreement and pay the one-time registration fee shown by Google, if not already registered.
- [ ] Enable 2-Step Verification on that Google account.
- [ ] In **Account**, set the publisher name.
- [ ] Add and verify the contact email.
- [ ] Complete any trader/non-trader declaration or identity verification the dashboard requests.
- [ ] Enable review and publication notification emails.

## 4. Upload the package

- [ ] Click **Add new item**.
- [ ] Upload `release/purepane-0.3.0-chrome-web-store.zip`.
- [ ] Confirm the Package tab shows PurePane version `0.3.0`, Manifest V3, and no host permissions.

Do not zip the `dist` directory itself as a parent folder. The supplied release ZIP already has `manifest.json` at its root.

## 5. Complete Store listing

Copy the values from `store-assets/LISTING.md`.

- [ ] Detailed description
- [ ] Category: Productivity
- [ ] Language: English
- [ ] Store icon: `dist/icons/icon-128.png`
- [ ] Screenshots:
  - `store-assets/output/01-capture-popup-1280x800.png`
  - `store-assets/output/02-settings-1280x800.png`
- [ ] Small promo tile: `store-assets/output/promo-small-440x280.png`
- [ ] Homepage URL
- [ ] Support URL
- [ ] Mature content: no

## 6. Complete Privacy practices

- [ ] Paste the single-purpose statement from `store-assets/LISTING.md`.
- [ ] Paste each permission justification into its matching field.
- [ ] Select **No, I am not using remote code**.
- [ ] Disclose **Website content**.
- [ ] Disclose **Web history** for the current page URL/title used during a user-requested capture.
- [ ] Complete every limited-use certification truthfully.
- [ ] Enter the public privacy policy URL.
- [ ] Re-read the dashboard summary and confirm it matches `docs/privacy.html` and actual extension behavior.

## 7. Complete Distribution and test instructions

- [ ] In-app purchases: no.
- [ ] Visibility: Public, unless intentionally starting Unlisted.
- [ ] Regions: all regions.
- [ ] Paste `store-assets/REVIEWER_NOTES.md` into Test instructions, removing Markdown headings if the field expects plain text.
- [ ] Confirm no credentials are required.

## 8. Submit safely

- [ ] Resolve every red validation message in the dashboard.
- [ ] Click **Submit for review**.
- [ ] For the first release, uncheck automatic publishing to use deferred publishing.
- [ ] Save a screenshot or PDF of the final dashboard declarations for your release records.
- [ ] Monitor the verified developer email and the dashboard status.

If approved with deferred publishing, publish within 30 days or Google will return the staged submission to draft.

## 9. If review asks for clarification

- Reply directly and narrowly to the stated issue.
- Reuse the permission explanations and local-data details in `LISTING.md`.
- If code or the manifest changes, increment the manifest version above `0.3.0`, rebuild the ZIP, upload the complete new package, and resubmit.
- If only listing metadata changes, update the relevant dashboard field and resubmit without changing the package version unless the dashboard requires a new upload.
