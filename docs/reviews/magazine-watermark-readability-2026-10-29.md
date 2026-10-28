# Magazine watermark readability

The repeated watermark grid crossed lesson text throughout the page. The old
footer also painted a white rectangle over the bottom of the original image.

The renderer now places two centred marks at about 9% opacity instead of a
tiled grid at about 27%. The full label, including masked email and reader ID,
remains in a separate footer added below the page. Long footer labels wrap to
fit the page width. Original stored pages are unchanged.

Verification: 40 related backend tests passed. Regression checks verify that
bottom-of-page content remains visible, body marks remain faint, and different
reader IDs still produce different image pixels even with the footer cropped.
Sample and fictional personalised previews were rendered from the user's actual
booklet and visually checked on content pages 4 and 6.

This is a backend delivery change. Deploy the staging backend to apply it to
existing issues; no SQL, PDF upload or re-publication is needed. Source work is
on staging-redesign and integration is staging-only. No access, referral,
payment, premium or production changes are included.
