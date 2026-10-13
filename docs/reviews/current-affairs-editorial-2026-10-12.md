# Editorial Current Affairs layout

The user requested a more professional, engaging page after seeing the large
stack of banners and controls. Changes are limited to staging-redesign's preview.

The masthead is now compact and unboxed. The dated curated-source disclosure
uses a native expandable source-notes section, preserving its date and preview
status. Removed the duplicated latest-edition stamp and repeated section date.
Search, saved stories, date selection, More filters and the reading-format switch
keep their established actions.

The first filtered story becomes one illustrated lead card; remaining stories
use a two-column grid on wide screens and one column on narrower screens. There
is no duplicate lead record or artificial importance ranking. Original subject
scenes depict generic defence, economics, science, environment, polity or globe
symbols. They are labelled as subject illustrations, not event photographs.

Headlines, summaries, sources, subject tags and story actions have distinct visual
hierarchy. Save targets are 44px; focus indicators and reduced-motion styling are
preserved. Restrained hover treatments do not move the layout. Colors, fonts,
quizzes, reader/shorts behavior, bookmark storage and access policy are unchanged.

Validation: type checking, 11 current-affairs tests and the student build passed.
Mocked Chromium checks at 320/390/768/1024/1440px cover both feed themes, source-note
disclosure, one lead record, direct quizzes with feedback/explanations, reader
return position, shorts navigation and no horizontal overflow. Desktop light/dark
and mobile screenshots were reviewed. No live account writes or content ingestion.

The five PIB preview briefings remain the dated 11 October source edition; this
visual refresh does not supply new news or a daily publishing pipeline. Rollback
by reverting this source commit and publishing the redesign preview again; no
migration or data rollback is required.
