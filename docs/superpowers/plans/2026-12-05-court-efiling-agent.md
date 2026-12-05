# Court Filing Agent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `court-efiling` skill and setup steps for a "Court Filing" OpenBot agent that e-files California state documents through Legal e-File and federal documents through CM/ECF, in the user's ego lite browser, with an approval before each Submit.

**Architecture:** No OpenBot code changes. A skill folder (Agent Skills format) holds the procedure, with one reference file for each site and templates for the approval request and the filing record. A setup guide tells the user how to create the agent, add the Ego Browser MCP server, install the skill, and add the daily status routine.

**Tech Stack:** Markdown skill files (Agent Skills specification), OpenBot agent settings, Ego Browser MCP (`ego_navigate`, `ego_snapshot`, `ego_click`, `ego_fill`, `ego_select_option`, `ego_press_key`, `ego_get_text`, `ego_screenshot`, `ego_tabs`, `ego_new_tab`, `ego_run_script`, `ego_finish`, `ego_status`).

**Spec:** `docs/superpowers/specs/2026-12-05-court-efiling-agent-design.md`

## Global Constraints

- Skill folder name and frontmatter `name`: `court-efiling`. `description`: 1 to 1024 characters.
- Never click the final Submit without an explicit approval of that exact filing; any change after approval needs a new approval.
- Never type a password, card number or login code; never solve a CAPTCHA. Ask the user to do it in ego lite.
- Pay only with a payment method already saved on the site, and only after approval.
- Never guess a field; ask the user.
- The agent runs on OpenBot on the same PC as ego lite.
- Records go to `filings/<YYYY-MM-DD>-<case-short-name>-<short-title>/`; cases go to `cases.md`.
- Files live in `docs/court-filing-agent/`.

## Review Focus

- Case number or caption on the site does not match `cases.md` or the documents: stop and ask, never file.
- The same documents were already filed (a record exists with the same files): warn and ask before a second filing.
- A PDF is scanned (no text), locked, or over the site's size limit: report it before opening the site.
- The site session expires or the PACER login code is asked in the middle of a filing: ask the user to sign in, then check the screens again from the start of the page, not from memory.
- The user says "approve" to an old approval after the agent changed a field: ask again.

---

### Task 1: The skill

**Files:**
- Create: `docs/court-filing-agent/skills/court-efiling/SKILL.md`
- Create: `docs/court-filing-agent/skills/court-efiling/references/california-legal-efile.md`
- Create: `docs/court-filing-agent/skills/court-efiling/references/federal-cmecf.md`
- Create: `docs/court-filing-agent/skills/court-efiling/references/approval-request.md`
- Create: `docs/court-filing-agent/skills/court-efiling/references/filing-record.md`
- Create: `docs/court-filing-agent/skills/court-efiling/references/cases-template.md`

**Interfaces:**
- Produces: skill `court-efiling`; workspace files `cases.md` and `filings/…/record.md`, which Task 2 refers to.

- [ ] **Step 1:** Write `SKILL.md`: frontmatter; the 9-step flow of the spec; the hard rules from Global Constraints; the Review Focus checks; when to read each reference.
- [ ] **Step 2:** Write the two site references: how to find the court and the case, the screens in order, the fields and how to decide them, e-service (state), NEF (federal), and what to save. Mark each site detail that was not confirmed on the live site.
- [ ] **Step 3:** Write the approval request, filing record and `cases.md` templates.
- [ ] **Step 4: Verify**

Run: `head -4 docs/court-filing-agent/skills/court-efiling/SKILL.md` and count the description length.
Expected: `name: court-efiling`, description 1 to 1024 characters, each reference named in `SKILL.md` exists.

- [ ] **Step 5:** Commit.

### Task 2: Setup guide and status routine

**Files:**
- Create: `docs/court-filing-agent/README.md`

**Interfaces:**
- Consumes: the skill folder and workspace file names of Task 1.

- [ ] **Step 1:** Write the setup: create the agent "Court Filing" with Claude Code; add the Ego Browser MCP server; copy the skill to `.claude/skills/court-efiling` of the agent workspace; copy `cases-template.md` to `cases.md`; first supervised filing.
- [ ] **Step 2:** Write the routine: each workday, check pending state filings on Legal e-File, report acceptances and rejections, save stamped copies, update the records. It never files.
- [ ] **Step 3: Verify:** each path named in the README exists in the skill folder.
- [ ] **Step 4:** Commit and push.

### Task 3: First supervised run (with the user, on the PC)

- [ ] Run one state filing and one federal filing with the user watching. Correct the site references with what the live screens show. This cannot run in the cloud session: the Ego Browser MCP is on the user's PC.
