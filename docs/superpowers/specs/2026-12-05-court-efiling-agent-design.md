# Court filing agent: design

Date: 2026-12-05. Status: draft for approval.

## Intent

The user is an attorney. A secretary does the court e-filings today: they open the vendor site,
read the screens and decide each field. The user wants an OpenBot agent to do this work. The user
gives the agent a set of documents and names the case. The agent files them:

- California state courts through the Legal e-File site (`california.legalefile.com`).
- Federal courts through the CM/ECF system of the correct district, with the user's PACER login.

## Goals

- One agent takes the documents and the case, and does the full filing, as the secretary does.
- The user approves each filing before it goes to the court.
- Each filing has a record: what was filed, where, when, the fees, and the confirmation.

## Non-goals

- Drafting, signing or reviewing the documents.
- Deciding whether to file.
- Service by mail or personal service.
- A change to the OpenBot code. This is a skill and an agent setup.

## Anti-goals (failure even if it works)

- A filing goes to the court without the user's explicit approval of that filing.
- A filing goes into the wrong case or the wrong court.
- The agent types a password, a card number or a login code, or solves a CAPTCHA.

## Constraints

- No public Legal e-File API was found (public vendor pages and court vendor lists only; not
  confirmed with the vendor). The agent uses the web site.
- The agent uses the user's ego lite browser through the Ego Browser MCP server, not the OpenBot
  browser (user decision). The user is signed in there. When a site asks for a password, a login
  code (PACER requires two-factor login) or a CAPTCHA, the agent asks the user to do it in ego lite.
- The Ego Browser MCP runs on the user's PC. So the agent must run on an OpenBot host that can reach
  that MCP server: OpenBot on the same PC, not a joined server elsewhere.
- A filed document cannot be withdrawn, and fees are charged.

## Approaches

- **A. One agent with one skill (chosen by the user).** One "Court Filing" agent. One skill with a
  state part and a federal part. One place for all filings; the agent keeps the case list.
- B. Two agents, state and federal. Shorter skills, but the user must pick the agent, and a case that
  moves from state to federal court has its history in two places.
- C. Fixed recorded click steps. Breaks when a site changes and cannot decide like the secretary.

## Design

### Agent

- Name "Court Filing". Provider: Claude Code (reads `.claude/skills`).
- MCP server: Ego Browser.
- Skill: `court-efiling` in the agent workspace.
- Workspace files:
  - `cases.md`: one row per known case: short name, court, case number, the Legal e-File or CM/ECF
    case name, the filing party the user represents, and notes from earlier filings.
  - `filings/<date>-<case>-<short title>/`: the record of each filing.

### Flow

1. The user attaches the PDFs in the chat and names the case (short name or case number).
2. The agent finds the case in `cases.md`. If the case is new or not clear, it asks the user once.
3. Pre-flight check of the files: each opens, is a PDF with text, and is in the site's size limits.
   The agent proposes which document is the lead document and which are attachments or exhibits.
4. The agent opens the site in ego lite. When it needs a login, it asks the user to sign in.
5. It finds the case on the site and checks that the case number and caption match.
6. It fills the screens as a secretary would: document type, filing party, lead document and
   attachments, and on the state side, the e-service list. When a field is not clear from the
   documents and the case notes (for example a hearing reservation number for a California motion),
   it asks the user. It does not guess.
7. On the last screen before Submit, it stops and asks the user to approve in OpenBot. The request
   shows: court, case number and caption, each document with its type, filing party, fees and
   payment method, and the e-service recipients.
8. Only after an explicit "approve" for this filing does it click Submit. Any change after approval
   needs a new approval.
9. It saves the record: the confirmation or envelope number, the time, the fees, the screen text of
   the confirmation, and the notice of electronic filing (federal) or the receipt (state).
   It adds notes to `cases.md`.

### Payment

The agent uses only a payment method that is already saved on the site, and only after approval.
It never types card data. If no saved method exists, it asks the user to pay in ego lite.

## Calls made by Claude (correct them)

- New cases (a complaint that opens a case) are in scope, but the agent asks more questions for them.
- A routine checks pending state filings once each workday on Legal e-File and reports a
  rejection or an acceptance, and saves the court-stamped copies.
- The approval is an OpenBot question in the chat, so the user can answer from the phone too.
- The skill text is written in this repository's `docs/` for review, then installed on the agent.

## Left to the builder

- The exact wording of the skill and its checklists.
- How the agent reads each site's screens; it learns them on the first runs with the user watching.
