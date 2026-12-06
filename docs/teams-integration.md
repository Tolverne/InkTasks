# Microsoft 365 integration plan

Design candidates, not tenant-tested implementation. M0.3a adds the read-only discovery foundation; see [setup guide](m0.3a-microsoft.md). Only User.Read and EduRoster.ReadBasic are requested by discovery; write permissions are deferred.

## Admin prerequisites
Approved custom Teams app sideloading or internal distribution; single-tenant Entra registration; test class and dummy teacher/student accounts; approved HTTPS host. Delegated Graph permissions only initially: User.Read, EduRoster.ReadBasic, EduAssignments.ReadWrite (includes basic capabilities), candidate Files.ReadWrite subject to actual assignment folder access requirements. Admin consent and role restrictions must be verified. Do not request broad Sites.ReadWrite.All by default. No client secret in SPA. Evaluate TeamsJS + MSAL nested app authentication and host support; fall back to approved auth flow/backend if necessary.

## Proposed mapping
- Discover education classes and class membership through Education Graph.
- Create native assignment draft, attach educationTeamsAppResource with the installed app ID and supported launch URLs, publish. Test exact resource behavior with school tenant and clients.
- Obtain assignment resource folder and individual submission resource folder through Graph setup APIs. Store public activity metadata and images in assignment resources; answer JSON in the student's submission resources. Validate direct file access with a second student.
- Keep teacher-only notes/marking drafts in a verified teacher-only location, separate from student-visible resources. Release individual feedback only when returning. Do not infer permissions from folder names.
- Save answers durably, attach resource as required and invoke native submit as student. Map returned native status to domain state.
- Teacher updates points and feedback outcomes, then returns assignment. Cross-check native Grades and assignment status. Refresh state before writes; handle retries, conflicts and partial failures.
- Test native undo turn-in, returned for revision, resubmit, late work, and edits made outside Ink Tasks.

## References
- https://learn.microsoft.com/en-us/graph/api/resources/educationteamsappresource?view=graph-rest-1.0
- https://learn.microsoft.com/en-us/graph/api/educationassignment-post-resources?view=graph-rest-1.0
- https://learn.microsoft.com/en-us/graph/api/educationsubmission-submit?view=graph-rest-1.0
- https://learn.microsoft.com/en-us/graph/api/educationsubmission-return?view=graph-rest-1.0
- https://learn.microsoft.com/en-us/microsoftteams/platform/

M0.1 makes no Graph calls. M0.2 tests package/install; M0.3–M0.5 verify the precise API permissions, endpoints, hosting and launch behavior before real student data is used.

M0.4a: see [mock native assignments](m0.4a-assignments.md). Graph writes remain disabled for live sessions. The app must be installed in the class team before attaching a Teams app resource.

M0.5a implements the mock round trip and candidate file/outcome API contracts. [Live acceptance and unresolved security assumptions](m0.5a-roundtrip.md). No live write scope changes.
