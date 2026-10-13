# Current-affairs actions tied to content

The user questioned the value of the large Quick check card and generic reading
instructions. Keep the useful source-based quiz, remove the duplicated guidance.

- Removed the large feed promotion and both generic reading-routine guides.
- Each briefing with a valid supplied quiz has a compact, named Quick check
  action that opens that briefing's quiz directly. No quiz is invented for an
  article that lacks one. Feedback and explanations remain in the reader;
  quizzes do not modify exam scores.
- Related-PYQ practice remains a compact action for the filtered edition only
  when linked question IDs exist. Article-specific practice remains in the reader
  and respects the existing backend access rules.
- Feed content uses the available width. The reader's related-story sidebar is
  present only when there are actual stories in the same subject.
- Save, read status, search/filters, source links and shorts are preserved.

Follow-up: removed the reader's Save / Share / Print section button group at the
user's request. Story-list and shorts bookmarks remain. Saving serializes only
an array of article IDs to browser localStorage (pariksha_current_affairs_saved_v1),
not text, images or PDFs. It is browser-local, not account-scoped or cross-device,
and clearing site data removes it. The Saved filter searches the loaded feed,
not a complete archive; bookmarking is not an offline article download. Reader
toolbar removal was checked at 390/1440px with quiz/back navigation intact;
type checking, the 11 current-affairs tests and the student build passed.

Validation: type checking, 11 current-affairs tests and student build passed.
Mocked browser checks at 320/390/768/1024/1440px cover both feed themes, direct
quiz entry, correct feedback/explanation, list/shorts navigation, return position
and no horizontal overflow. No live account writes or news publishing were run.

Scope: staging-redesign and its existing hosted preview; this follow-up does not
publish the ordinary staging site. The branch first fast-forwarded to the checked
staging integration to retain the recent access and navigator fixes. Rollback:
revert this cleanup commit and republish the redesign preview; no data migration.
