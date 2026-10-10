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
entry is excluded from the production build; its script only mounts in Vite
development mode.

Cloud-machine localhost cannot be opened from your computer through this chat.
Do not deploy to staging just to review this tour.
