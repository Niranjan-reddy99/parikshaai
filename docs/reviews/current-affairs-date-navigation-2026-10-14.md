# Current Affairs date navigation

The live staging API confirms five published October 14 articles and additional articles on October 13 and earlier dates. A caDate query intentionally restricts the response to one date. The frontend hid the edition selector whenever the loaded response contained only one day, leaving filtered links without a way to change date.

The edition selector and a compact native calendar picker now remain visible. Choosing a date outside the loaded response requests that date from the API and updates the URL. All dates clears the API date restriction, retains the user's selection and displays the full loaded response, up to the endpoint's 200-item cap. Dates already loaded remain locally selectable without a redundant request or loading flash. The dated demonstration edition is disabled in both staging workflows now that the live published feed is available. Existing production build configuration, article IDs, saved bookmarks and backend data are unchanged.

414 frontend tests and typechecking passed; the student production build passed. Two regression cases verify a single-date page can fetch another date and All dates removes the server restriction. Calendar inputs wrap on small screens, use minimum 44px targets and respect the app's dark/light theme. A logged-in browser session and real iOS/Android calendar interaction were not available in the cloud workspace.

The staging integration contains only the current-affairs view, its CSS and tests, and the two staging workflow flag changes. Baselines were checked against remote staging before applying. No backend repair commits or unrelated redesign changes are included. Roll back this frontend commit if necessary; no database changes or reverse migration are involved.
