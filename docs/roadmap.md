# Delivery roadmap

Parallel development: M1.x synthetic application features can proceed while the EDU developer tenant is pending. M0.3–M0.5 native integration remains a mandatory gate before classroom use.

| Milestone | Acceptance gate |
| --- | --- |
| M0.1 Foundation | Repository, technical specification, typed model, replaceable adapter, synthetic workflow, test/build commands |
| M0.2 Teams shell | Minimal test canvas with pointer capture, app manifest and icons, HTTPS deployment, app opens inside test Teams client; no real student data |
| M0.3a Authentication architecture | Mock Graph discovery, single-tenant MSAL adapter and read-only diagnostic view; no credentials or live data in public demo |
| M0.3b Live authentication | Approved test tenant, consent, actual Teams host installation and account/class checks |
| M0.4a Mock assignments | Mock draft, app resource, publish/assigned status, journal reconciliation and class-scoped mapping |
| M0.5a Mock round trip | Mock round trip via student/marking ports, Graph folder/file and outcome contracts, failure recovery and live acceptance checklist |
| M0.4b Live native assignment | Teacher creates draft, attaches Teams app resource, publishes, test student opens from ordinary Assignments list |
| M0.5b Live round trip | Isolated student ink storage, native submission, teacher grade, return feedback, Teams gradebook verification; validate unauthorized access fails |
| M1.1 Authoring | Ordered questions, diagram upload above/on locked canvas, paper, points, optional private marking guidance |
| M1.2 Answering | Stylus/mouse, pressure, eraser, undo, resize-safe ink, autosave and restore; explicit save error |
| M1.3 Marking | Question-first and student-first navigation, progress, per-question grades/comments, complete total |
| M1.4 Annotation | Independent teacher ink layer, feedback view, original work unchanged |
| M1.5 Revisions | Local undo/resubmit/reassign, feedback release, released attempt history and conflict handling; native reconciliation is part of M0.5 |
| M1.6 Usability | KaTeX, clipboard images, fast authoring, marking shortcuts and selective bulk return |
| M2 Classroom pilot | School-approved deployment, accessibility/device tests, storage/privacy review, teacher/student acceptance |

M0.5 is a go/no-go gate. If native resource launching or delegated storage is unavailable, document fallback and seek approval before changing product design.
