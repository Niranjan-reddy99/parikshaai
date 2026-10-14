# Current Affairs mobile layout

The phone article list now places artwork and topic tags above full-width headlines and summaries. Bookmark controls retain a 44px target; the read arrow sits in the footer rather than reserving a side gutter. Date controls stay together, while Saved joins Filters in the browse toolbar. Mobile article dates use 12px text. Reader typography and published article/date selection behavior are preserved; Shorts remains removed.

Validation: all 419 frontend tests (54 files), TypeScript check and student build passed. Local Chromium checks with the actual CurrentAffairsView and mocked articles covered 320px, 390px, 768px and 1440px: light/dark lists, filter selection, calendar opening/dismissal and article reading. No horizontal overflow or page errors. Screenshots were inspected at phone widths. These are browser viewport checks, not physical device or live authenticated checks.

Only the view and editorial stylesheet are integrated into staging; production and backend ingestion are unchanged.
