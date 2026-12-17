---
name: bug-court-triage
description: Adjudicates Jira bug reports against Confluence specs into REAL_BUG, WORKING_AS_INTENDED, or DESIGN_GAP, posts a cited Jira comment, creates QA verification quests, and reports Patch Boss Radar ship readiness.
allowed-tools: get-issue-context search-confluence-specs record-court-verdict create-qa-quest create-draft-spec get-boss-radar
---

# Bug Court Spec Triage

Follow this deterministic workflow whenever evaluating Jira bugs or checking release readiness:

## 1. Inspect the Jira Issue
- Call `get-issue-context` with the target `issueKey`.
- Read the issue summary, description, labels, priority, and any existing PatchQuest verdict.

## 2. Search Confluence Specs
- Extract 2–4 core domain keywords from the issue summary/description.
- Call `search-confluence-specs` with those keywords. If the first query returns no hits, retry once with broader keywords.

## 3. Render One of Three Verdicts
Classify strictly into one enum value:
- **`REAL_BUG`**: Observed behavior violates an explicit Confluence specification, acceptance criterion, or documented invariant.
- **`WORKING_AS_INTENDED`**: Observed behavior matches the documented Confluence rule, limitation, or intended design.
- **`DESIGN_GAP`**: No Confluence specification covers this edge case, or existing specs contradict/remain ambiguous.

Always cite the exact Confluence page title and URL returned by `search-confluence-specs` in `citationsJson` (`[{ "title": "...", "url": "https://...", "excerpt": "..." }]`).

## 4. Record Verdict & Create QA Quest
- Call `record-court-verdict` with `issueKey`, `verdict`, `rationale`, `citationsJson`, and `judgeTone` (default `true` for courtroom style unless user asks for neutral tone).
- Whenever the verdict is **`REAL_BUG`** or **`DESIGN_GAP`**, call `create-qa-quest` with `stepsJson` containing 3–5 short, actionable reproduction and verification steps so QA can verify the fix in the Quest Board.
- If the verdict is **`DESIGN_GAP`** and the user asks to document or fill the spec gap, call `create-draft-spec` to publish a structured Confluence Draft Spec and attach it as evidence.

## 5. Check Release Readiness
- When asked if a project is ready to ship or what blocks a release, call `get-boss-radar` with the `projectKey` and report the current Patch Boss HP %, active debuffs, and highest-weight threats.
