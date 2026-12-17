# PatchQuest — Build with Context. Ship with Confidence.

**Codegeist 2026** submission built 100% serverless on **Atlassian Forge** (`Runs on Atlassian` eligible — zero external backend servers), combining **Rovo Agent + Skill + MCP Server (`rovo:mcp`)**, **Jira Event Triggers**, **Forge KVS Storage**, and **Bidirectional Jira/Confluence REST APIs**.

**Demo Video:** https://youtu.be/ihNR6uTZi_A · **Privacy Policy:** [PRIVACY.md](./PRIVACY.md)

---

## The Closed QA Loop

1. **Autonomous & On-Demand Bug Court (`trigger` + `rovo:agent` + `rovo:skill` + `jira:issuePanel` + `jira:issueContext`)**
   - Automatically evaluates newly created Jira bug issues (`avi:jira:created:issue`) against Confluence specifications, or runs on-demand via Rovo Chat, the Issue Panel, the persistent Jira right-hand sidebar (`jira:issueContext`), or directly inside Patch Boss Radar.
   - Delivers one clear ruling: **`REAL_BUG`**, **`WORKING_AS_INTENDED`**, or **`DESIGN_GAP`** with clickable Confluence citations and toggleable **Courtroom Judge Tone** (`Order in the court!`) vs **Concise Triage Tone**.
   - **Bidirectional Confluence Loop:** When ruled `DESIGN_GAP`, teams or the Rovo Agent (`create-draft-spec`) can generate a structured **Draft Spec Page in Confluence** in one click and link it back as evidence.
2. **Quest Board (`jira:issuePanel` + Inline Radar Drawer + `@forge/kvs`)**
   - Converts `REAL_BUG` or `DESIGN_GAP` rulings into interactive QA reproduction & verification checklists stored in Forge KVS.
   - Checking off and completing a quest (either inside the Jira Issue Panel or directly inside the Radar table's expandable Quest Drawer) automatically logs the verified checklist and reviewer timestamp into Jira comments.
3. **Patch Boss Radar (`jira:projectPage` Custom UI + 1:1 Pixel Art)**
   - Aggregates unresolved Real Bugs (`25 HP`), Design Gaps (`15 HP`), remaining QA Quests (`15 HP`), and untriaged open bugs across the project with a live **Telemetry Bar** (`Damage Dealt`, `Quests Verified`, `Spec Coverage`, `Active Threats`) and **Radar Sweep** loading indicator.
   - Features **5 comedic 16-bit pixel-art bosses** (*Sir Crash-a-Lot*, *The Spec-Drift Phantom*, *Lord Snooze-Slime*, *The Micromanaging VP*, *Captain One-Star*) whose expressions evolve across 4 HP stages (`Enraged → Bruised/Warming Up → Panicking/Delighted → KO Victory Crest`) with hit-flash damage pop-ups (`HP 0% = Ready to ship.`), selectable dynamically or pinned per project.
   - Includes **One-Stop Inline Combat** (triage untriaged bugs, draft Confluence specs, post verdict comments, verify quests, and transition issues to `Done`), **Search & Sort**, **Custom Copy/Weights & Pinned Confluence Space**, **QA Squad Leaderboard** with 16-bit pixel rank emblems, **QA Battle Log**, and one-click **Confluence Release Readiness Reports**.
4. **Atlassian MCP (`rovo:mcp`)**
   - Exposes all 6 QA tools (`get-issue-context`, `search-confluence-specs`, `record-court-verdict`, `create-qa-quest`, `create-draft-spec`, `get-boss-radar`) via `PatchQuest QA MCP` for Rovo Studio and external MCP clients.

---

## Project Structure

```text
PatchQuest/
├── manifest.yml                      # Forge modules: rovo:agent, rovo:skill, rovo:mcp, action, trigger, UIs
├── skills/bug-court-triage/SKILL.md  # Reusable Rovo Skill rubric
├── assets/aseprite/*.aseprite        # 128x128 1:1 Aseprite pixel-art boss masters
├── static/boss-radar/                # Custom UI React+Vite arena, Leaderboard, and inline Quest Drawer
├── static/icons/                     # Custom 24x24 app SVG icons
├── src/
│   ├── shared/                       # Boss HP/Leaderboard math, constants, Jira ADF formatters
│   ├── backend/                      # Rovo/MCP actions, auto-trigger, resolvers, Jira & Confluence services
│   └── frontend/                     # Native UI Kit Bug Court & Quest Board issue panel & context glance
└── tests/shared.test.mjs             # Node test suite
```

---

## Local Verification & Deployment

```bash
npm run build:radar
npm test
forge lint
forge deploy --non-interactive
```
