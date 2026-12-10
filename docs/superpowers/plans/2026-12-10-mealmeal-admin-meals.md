# Admin xem món ăn — Implementation Plan

**Spec:** `docs/superpowers/specs/2026-12-10-mealmeal-admin-meals-design.md`

**Goal:** `/admin/user?uid=` shows any user's last 30 days with expandable meals.

## Task 1: Server — data loader and route

- `src/lib/server/friends.ts`: export `readGoals`.
- `src/lib/admin-types.ts`: add `AdminUserDays`; `ADMIN_ERROR_MESSAGE.INVALID_INPUT = "Yêu cầu không hợp lệ."`.
- `src/lib/server/admin-user-days.ts`: `loadUserDays(admin: AdminHandles, uid: string, to: DateKey): Promise<AdminUserDays>` — meals in `[addDays(to, 1 - FRIEND_DAYS), to]`, `readGoals`, `auth.getUser(uid)` (`auth/user-not-found` → `email: null`), `friendDayRange` + `friendMeals`.
- `src/lib/server/admin-http.ts`: move `AdminError`, `authorize`, `NO_STORE` out of the stats route; add `handleAdmin(name, req, work)` wrapper (connection → authorize → work → JSON; error mapping; `admin ${name} ${outcome} ${ms}ms` log). Stats route uses it.
- `src/app/api/admin/user-days/route.ts`: `GET` → `uid` (≤128, no `/`) and `to` (real date) params, `getAdmin()` or 503, `loadUserDays` failure → 502.
- Tests: `tests/admin-route.test.ts` (existing still pass, message updated), new `tests/admin-user-days-route.test.ts` (401/403/400 uid/400 to/503/502/200 passes args), `tests-rules/admin-user-days.test.ts` (emulator: shows meals regardless of `shareMeals`, no description/notes, email null for unknown uid).

## Task 2: Client and UI

- `src/lib/admin-client.ts`: `fetchAdminUserDays(uid, to, getToken?)`, sharing the send/retry code with `fetchAdminStats`.
- `src/components/friends/FriendDayList.tsx`: `FriendDayList({ days, meals, today })` moved out of `FriendDaysScreen`.
- `src/components/admin/UserList.tsx`: card is a `Link` to `/admin/user?uid=`.
- `src/components/admin/AdminUserScreen.tsx` + `src/app/admin/user/page.tsx` (Suspense).
- Tests: `tests/admin-client.test.ts` for the new call; `e2e/admin.spec.ts` admin opens own card, expands today, sees "Cơm trắng".

## Task 3: Docs

README Trang quản trị paragraph, AGENTS.md spec/plan line, admin spec pointer.

Each task: `npm run typecheck && npm run lint && npm test`, then commit.
