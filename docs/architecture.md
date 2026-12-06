# Ink Tasks — technical specification (M0.1)

## Purpose and boundaries
A native-feeling Teams activity for brief classroom exercises and homework. A teacher authors ordered questions with marks, optional diagram/image above or on locked canvas, paper style and canvas size. Students write with a stylus, autosave, then submit without exporting or managing files. Teachers mark by question across a class or by student, provide marks, comments and separate ink annotations, and return via Teams. No AI, OCR, PDF workflow, separate gradebook or account directory.

## Architecture
- UI: React/TypeScript, static Vite build; eventually Teams theme and accessible keyboard controls. Feature screens for authoring, answering, marking, returned feedback.
- Domain: serializable versioned records and pure rules, independent of React, Teams and storage. Question IDs stable across rendering. Canvas logical dimensions fixed for a published activity; points normalized to [0,1], stroke width in logical canvas pixels. Eraser operations affect ink only, not locked image or question layer. Teacher ink is a separate layer.
- Ports: asynchronous actor-bound classroom operations and image asset interface. Local implementation exercises the lifecycle on synthetic records; future Microsoft adapter maps operations to Graph and SharePoint.
- Production: Teams/Graph owns class roster, assignment status and overall grades; Ink Tasks owns question content, vector ink, per-question marks and annotation data. Microsoft IDs mapped to opaque domain IDs; no assumption that team ID and education class ID always match.
- No custom backend initially if supported auth and storage work; a narrowly scoped backend is a contingency, not a prerequisite.

## Data model
Activity holds student-visible prompts and image asset references, due date and points; TeacherNotes separate. Submissions hold per-question vector ink, status, revision and submit time. Marking references the exact submitted revision, stores per-question points (zero is distinct from missing mark), feedback and annotation strokes. Images stored as separately permissioned assets, never arbitrary remote URLs. Published content is immutable in M0; future changes require explicit version policy. The local adapter copies records at boundaries. Schema version starts at 1.

## Lifecycle
Draft → published → per-student working → submitted → returned. Submitted work locks. Teacher may request revision from submitted or returned; this reopens editing and invalidates draft marking. Future native undo-turn-in, reassign, late work, multiple attempts and externally changed grades require reconciliation. Local revision counter rejects stale answer writes and marks tied to old submissions. Real adapter must use conditional writes/ETags and retain attempt history rather than overwrite an earlier returned record. Save ink successfully before native submit; if native submit fails, report saved/not submitted and retry safely after refreshing status. Return only after complete marks and persisted feedback; handle partial failures without reporting false success.

## Privacy and security
Production access must be enforced by Microsoft permissions, not UI routes, query parameters or client-supplied actor role. Students can read only their own submission and released feedback; teacher notes and marking drafts must not be shared with students. Use delegated permissions, least privilege, single school tenant, approved HTTPS host, no secrets in frontend, no real student data in GitHub or logs, no external analytics. Validate image type/size and sanitize content before rendering. School must approve retention and data handling. Test teacher plus two student accounts, including direct resource URLs and cross-student access attempts. Local adapter has illustrative checks only and no real persistence; do not deploy for real work.

## M0.1 scope
Domain rules, async ports, in-memory adapter, synthetic shell, tests and documented gates. Image asset implementation, autosave persistence, real canvas, accessibility and Teams app manifest are later milestones. No dependency lockfile yet; direct versions pinned, CI uses npm install until a lockfile is generated and reviewed. Production dependencies and security must be reviewed before pilot.
