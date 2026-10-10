# Review onboarding locally

Run these commands in your checkout on your own computer:

```sh
npm install --package-lock=false
npm run dev:student
```

Open `http://localhost:4005/onboarding-preview.html` in that computer's browser.
The tour runs without backend services, authentication, or environment secrets.
Try the exam choices, Practice/Exam toggle, revision checklist, Back/Continue,
step navigation, and Pause control. Skip or finish to reveal Replay and theme
controls. Use the browser's responsive view to review the mobile layout.

This is the same component used after sign-in on desktop and mobile. Demo
selections are examples and do not save account settings. The standalone HTML
entry is excluded from the regular production build. A separate
`vite.onboarding-preview.config.ts` build enables this isolated tour for hosting.
The `Publish onboarding preview` GitHub workflow deploys only a seven-day
Firebase preview channel on the staging site and puts its URL in the run summary.
It never deploys the production or staging live channels.

Cloud-machine localhost cannot be opened from your computer through this chat.
Do not deploy to staging just to review this tour.
