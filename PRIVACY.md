# PatchQuest Privacy Policy

**Effective Date:** December 17, 2026  
**Contact:** `fivewincow@gmail.com`

## 1. Architecture & Data Residency (`Runs on Atlassian`)

PatchQuest is built **100% natively on Atlassian Forge** (`nodejs24.x` runtime) with zero external backend servers, zero external databases, and zero outbound network egress. All app execution and data storage stay strictly inside your Atlassian Cloud environment.

## 2. Data Accessed & Stored

Using least-privilege Forge permissions (`storage:app`, Jira work/user read-write, and Confluence search/read/page-write), PatchQuest only accesses content required to run Bug Court, Quest Board, and Patch Boss Radar:

- **Jira Issues & Comments:** Bug issue summaries, descriptions, priorities, statuses, and user-approved triage or `[QA Verified]` verification comments.
- **Confluence Specifications:** Page titles, URLs, and excerpts matched during Bug Court checks, plus release reports or draft specs explicitly triggered by a user or Rovo Agent action.
- **App Storage (`@forge/kvs`):** Project-scoped Bug Court verdicts, QA verification checklists, QA Battle Log events, custom project settings, and optional contributor display labels (`verifiedBy`, `resolvedBy`, `actor`) used solely for the in-project QA Squad Leaderboard.

## 3. No External Sharing or Tracking

- PatchQuest does **not** transmit, sell, log, or cache personal data on any external server or third-party analytics service.
- All data stored in `@forge/kvs` is isolated to the installed Atlassian site and deleted automatically if the app is uninstalled or when storage keys are cleared by an administrator.
