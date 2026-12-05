# Court Filing agent: setup

This guide sets up an OpenBot agent that e-files court documents: California superior courts
through Legal e-File, and federal courts through CM/ECF. The agent uses your ego lite browser and
stops for your approval before each submit. Design:
`docs/superpowers/specs/2026-12-05-court-efiling-agent-design.md`.

## Before you start

- Run OpenBot on the same PC as ego lite. The Ego Browser MCP server runs on that PC, so an agent on
  a joined server elsewhere cannot reach it.
- In ego lite, sign in once to Legal e-File (`https://california.legalefile.com/cabeta/`) and to
  PACER. Save a payment method in Legal e-File, and in Pay.gov if you pay federal fees there.
- Have the launch command or the URL of your Ego Browser MCP server. It is the same entry that your
  Cowork or Claude Code configuration uses for `ego_browser`.

## 1. Create the agent

1. Create a new agent named **Court Filing**.
2. Provider: **Claude Code**. It reads skills from `.claude/skills` in the agent workspace.
3. Instructions (paste):

   > You file court documents for this law firm. Use the `court-efiling` skill for every filing,
   > status check and rejected filing. Use only the Ego Browser MCP tools for web pages. Never submit
   > a filing without my approval of that exact filing.

## 2. Add the Ego Browser MCP server

1. Open the MCP servers panel and choose **Connect to a custom MCP**.
2. Name: `ego_browser`.
3. Enter the **Command to launch** and its **Arguments**, or the **Server URL**, from your existing
   ego browser configuration.
4. Click **Test connection**, then save.

MCP servers in OpenBot are set for the whole computer. Other agents can see this server too. The
`court-efiling` skill tells only this agent to use it.

## 3. Install the skill

Copy the folder `docs/court-filing-agent/skills/court-efiling/` of this repository to the agent
workspace as `.claude/skills/court-efiling/`. The result:

```
<agent workspace>/.claude/skills/court-efiling/SKILL.md
<agent workspace>/.claude/skills/court-efiling/references/california-legal-efile.md
<agent workspace>/.claude/skills/court-efiling/references/federal-cmecf.md
<agent workspace>/.claude/skills/court-efiling/references/approval-request.md
<agent workspace>/.claude/skills/court-efiling/references/filing-record.md
<agent workspace>/.claude/skills/court-efiling/references/cases-template.md
```

The agent's Skills panel then lists `court-efiling` as a workspace skill.

## 4. Add your cases

Copy `references/cases-template.md` to `<agent workspace>/cases.md`. Add a section for each active
case: court, site, case number, caption, and the party you represent. The agent adds the other facts
after each filing.

## 5. Add the status routine

In the agent, choose **New routine**:

- Name: **Filing status check**
- Schedule: each workday at 15:40.
- Task:

  > Run the status check of the `court-efiling` skill. Check each state filing with status
  > "submitted" on Legal e-File. Save the stamped copies, update the records, and report each
  > acceptance and rejection with its reason. Do not submit or resubmit anything.

If you are not signed in to Legal e-File in ego lite when the routine runs, the routine reports it
and stops.

## 6. First supervised filings

Do one state filing and one federal filing with the agent while you watch ego lite. The site guides
in `references/` have items marked "not confirmed". After each first filing, ask the agent to correct
the guide with what the live screens showed, and to add a section for the district or court.

## How to use it

In the agent's chat, attach the PDFs and write the case, for example:

> File these in Smith v. Acme. The motion is the lead document.

The agent checks the files, opens the site, fills the filing and sends an approval request. Reply
"approve <ID>" with the ID of the request (for example `approve F-1205-01`) to
file, or tell it what to change. It saves a record in `filings/` and tells you the
filing ID.
