# Ink Tasks

## M0.5a — Microsoft 365 round trip
Create a simulated native assignment, upload activity files, switch student/teacher roles, save/submit/mark/return/revise and inspect mock native grades. Uses the existing UI against a mock Graph/file service; no live writes. See [M0.5a guide and tenant acceptance checklist](docs/m0.5a-roundtrip.md).

## M0.4a — Native assignment simulator
Create/attach/publish mock Graph assignments from saved local activities, inspect status and recover lost responses. No actual Microsoft writes. See [M0.4a guide](docs/m0.4a-assignments.md).

## M0.3a — Microsoft discovery foundation
Read-only Microsoft Graph client, MSAL sign-in adapter and class discovery simulator. Public deployment stays synthetic. See [setup and test guide](docs/m0.3a-microsoft.md) before enabling live diagnostics on an approved host.

A lightweight stylus-first assignment extension for Microsoft Teams classrooms.

## M1.6 — Classroom usability
Math notation with KaTeX, paste diagrams, quick-add question lines, duplicate questions and saved activities, search/filter, marking shortcuts, selective bulk return. See [M1.6 guide](docs/m1.6-usability.md).

## M1.4–M1.5 — Teacher ink and returned work
Annotate submitted ink on a protected overlay, save with marks, return complete grades, request revisions and review released attempt history. Students can undo submission before marking starts. All local, synthetic-only. See [feedback and revision guide](docs/m1.4-m1.5-feedback.md).

## M1.3 — Teacher marking
Teacher > Mark work opens the published activity list and marking matrix. Review submitted ink, mark by question or student, save question marks and comments, view totals and progress. Private local drafts only; returning work follows later. See [M1.3 guide](docs/m1.3-marking.md).

## M1.2 — Student answering
Switch between Teacher and three simulated students. Published activities open with individual canvases, serialized autosave, resume and direct submission locking. Existing M1.1 activities are preserved; data stays in this browser's IndexedDB. See [M1.2 test guide](docs/m1.2-student.md).

## M1.1 — Teacher activity editor
Create, save, reopen, preview and locally publish synthetic activities with diagrams, marks and private marking notes. See [M1.1 authoring guide](docs/m1.1-authoring.md). Drafts and published snapshots are stored in browser IndexedDB; not synced or backed up. The Teams canvas test remains available below the editor.

## M0.2 — Teams canvas test
React/TypeScript/Vite frontend, vector handwriting test, TeamsJS host integration, personal and configurable classroom tabs, installable manifest package and manual GitHub Pages deployment. No live authentication, Microsoft Graph calls, cloud storage or native assignments. Synthetic work only.

### Run locally
Node.js 22.16+ and npm:
```sh
npm install
npm test
npm run dev
```
Open the URL printed by Vite. Draw on the sample canvas and try the M0.1 local workflow. Build with npm run build. To create the Teams package, run python scripts/package_teams.py after building (Python 3). Output: dist/InkTasks.zip.

### Deploy and install
See [M0.2 installation and test checklist](docs/m0.2-installation.md). GitHub Pages must be configured to use GitHub Actions and the deployment workflow manually run on main. The URL is https://tolverne.github.io/InkTasks/ once deployment succeeds.

### Project documentation
- [Technical specification](docs/architecture.md)
- [Roadmap and acceptance gates](docs/roadmap.md)
- [Microsoft 365 integration plan](docs/teams-integration.md)

M0.1 is the domain/adapter foundation. M0.2 adds a temporary canvas, not a finished classroom app. Never enter real student data in this development build.
