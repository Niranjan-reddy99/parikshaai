# ParikshaGPT documentation

Start with **architecture**, then open the part you need. Each page says the date it was last
checked against the code and the live setup.

| Page | Read it when you want to know |
|---|---|
| [architecture.md](architecture.md) | how the parts connect, who can do what, free vs Premium, limits, AI models, costs |
| [frontend.md](frontend.md) | which page is which file, phone vs laptop, static pages for Google, the Android app |
| [backend.md](backend.md) | every API address, who may call it, how the server starts, which files are live |
| [database.md](database.md) | the tables, the switches in `app_settings`, scheduled jobs, how to change the database |
| [operations.md](operations.md) | how things go live, where settings live, the daily timeline, common jobs, undoing a release |
| [scripts.md](scripts.md) | the hand-run scripts: which are useful, which were one-time fixes |
| [android-testing.md](android-testing.md) | testing the Android app |

Also: [../CHANGELOG.md](../CHANGELOG.md) (what changed, in plain words) and
[../deploy/cloudrun/README.md](../deploy/cloudrun/README.md) (Cloud Run setup).

## history/

Older plans, reviews and the first project guide. They explain past decisions but are **not**
kept up to date: Render, Firebase sign-in and the single big `main.py` they describe are gone.
Trust the pages above when they disagree.

## Keeping these pages true

- When a change makes a page wrong, fix the page in the same branch.
- Put dates and numbers in with "last checked" so readers know how fresh they are.
- The repository is public: never write keys, passwords or details of unfixed security problems
  in any of these files.
