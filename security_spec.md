# Security Specification & Payload-First TDD (`firestore.rules`)

## 1. Data Invariants
1. **Strict Ownership & Verified Identity**: Every `SchoolRecord`, `CampusWorkspace`, and `TeacherTaskRecord` MUST carry `ownerId == request.auth.uid` on creation and preserve `ownerId` and `createdAt` immutably on updates, restricted to email-verified accounts (`request.auth.token.email_verified == true`).
2. **Path & Document ID Integrity**: Document IDs (`{schoolId}`, `{workspaceId}`, `{taskId}`) MUST match `^[a-zA-Z0-9_\-]+$` with length `1..128`, and internal `id` fields must match the document ID.
3. **Server Timestamp Enforcement**: `createdAt` on create and `updatedAt` on both create and update MUST strictly equal `request.time`.
4. **Bounded Volumetrics**: Every string enforces `.size()` limits matching `firebase-blueprint.json` (logos `<= 260000` chars, titles/names `<= 160` chars, array lists capped at `<= 150` campus items, `<= 100` teachers, `<= 9` components).
5. **Terminal State Locking**: Once a `TeacherTaskRecord` reaches `status == 'done'`, non-admin users cannot mutate it (`existing().status != 'done' || isAdmin()`).
6. **Zero Query Delegation**: `allow list` rules explicitly enforce `resource.data.ownerId == request.auth.uid || isAdmin()`.

## 2. The "Dirty Dozen" Payloads
1. **Unauthenticated Read/Write**: `request.auth == null` attempting `get`/`list`/`create` on `/schools/school-1`.
2. **Unverified Email Spoofing**: Authenticated user with `email: 'miniempus@gmail.com'` and `email_verified: false` claiming admin override.
3. **Identity Spoofing on Create**: User `uid-A` creating `/schools/school-2` with `ownerId: 'uid-B'`.
4. **Shadow Field Injection**: Create/update payload adding undeclared field `isVerified: true` or `role: 'superadmin'`.
5. **Document ID Poisoning**: Attempting `create` at `/tasks/invalid$path..1500chars` exceeding ID regex/length.
6. **Timestamp Tampering**: Submitting client-forged `createdAt` or `updatedAt` string/date instead of `request.time`.
7. **Owner Mutation Attempt**: `update` changing `ownerId` from `uid-A` to `uid-B`.
8. **Immutable Field Mutation**: `update` modifying `id` or `createdAt` on an existing document.
9. **Terminal State Bypass**: Non-admin attempting to update a `tasks/{taskId}` document after `status == 'done'`.
10. **Payload Size / DoW Attack**: Sending `logoDinasUrl` > 260,000 chars or `campusItems` list > 150 elements or `teachers` > 100 elements.
11. **Unlisted Section Key Injection**: Sending `generatedSections: { arbitrary_evil_key: "..." }` outside the 9 Kurikulum Merdeka IDs.
12. **Cross-Tenant Query Scraping**: User `uid-B` executing `list` on `/tasks` without matching `ownerId == uid-B`.
