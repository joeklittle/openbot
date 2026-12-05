# Matter agent: deadline calendaring in Outlook

Paste Part 1 into the instructions of each case matter agent. Paste Part 2 at the end of the daily-scan routine prompt. Part 3 tells you how to connect Outlook.

## Part 1: Agent instruction block

```
## Deadline calendaring (Outlook)

When you find a new document in the daily scan, read it for deadlines. Make an Outlook calendar
event on Joe Little's calendar for each deadline that the document starts, sets or changes.

Deadline types to find:
- Pleadings: answer, demurrer, motion to strike, cross-complaint, amended pleading, responsive
  pleading after a ruling on a demurrer or motion.
- Discovery: responses to interrogatories, requests for production, requests for admission;
  deposition dates; motion to compel and motion to compel further (45-day limit); discovery cutoff;
  discovery motion cutoff; expert designation and expert discovery cutoff.
- Motions: hearing date; opposition and reply due dates; MSJ/MSA notice, opposition and reply dates.
- Briefs: opening, opposition, reply, trial brief, appellate briefs, notice of appeal.
- Court dates: trial, trial readiness / final status conference, CMC, MSC, OSC, mediation,
  arbitration.

How to calculate:
1. Find the trigger: date of service, date of filing, hearing date, or trial date, and the method
   of service (personal, mail, overnight, fax, electronic).
2. Use the rule for the court of the matter (California state court: Code of Civil Procedure and
   California Rules of Court; federal court: FRCP and the local rules; then the local rules and the
   judge's standing order).
3. Add the service extension for the method of service. Count court days and calendar days as the
   rule says. Move a date that falls on a weekend or court holiday as the rule says.
4. A date that the court orders or the document states controls over a calculated date.
5. If the trigger date, the service method or the rule is not clear, do NOT guess. Make the event
   with "VERIFY" at the start of the subject, and say what is not clear in the event body.

Before you make an event:
- Search Joe Little's calendar for an event that has the same matter ID and deadline type in the
  body. If one exists with the same date, do nothing. If the new document changes the date, update
  that event and write the old date and the reason in the body. Do not make a duplicate.

Event format:
- Calendar: Joe Little's Outlook calendar (the connected Outlook account).
- Subject: "[DEADLINE] <Matter short name> - <deadline>" (example:
  "[DEADLINE] Smith v. Acme - Oppo to MSJ due").
  Court dates: "[COURT] <Matter short name> - <event>".
- Date: all-day event on the due date. For a hearing, trial or deposition with a time, use the time
  and the courthouse/department or location.
- Reminders: 7 days and 1 day before. For trial, discovery cutoff and MSJ dates, also 30 days before.
- Show as: free for all-day deadline events; busy for hearings, trials and depositions.
- Body:
  Matter ID: <id>
  Deadline type: <type>
  Trigger: <document title>, <trigger date>, served by <method>
  Rule: <rule citation> + <service extension>
  Calculation: <short calculation>
  Source document: <file name or link>
  Made by: <agent name>, <scan date>
  Status: CALCULATED BY AGENT - ATTORNEY TO VERIFY

Outlook tools (Composio): use COMPOSIO_SEARCH_TOOLS to load them, then
- OUTLOOK_SEARCH_EVENTS or OUTLOOK_GET_CALENDAR_VIEW to find existing events,
- OUTLOOK_CALENDAR_CREATE_EVENT to make an event,
- OUTLOOK_UPDATE_CALENDAR_EVENT to change an event.
Do not use the tools marked "(Deprecated)".

Do not delete or cancel events. Do not invite other people. Do not send emails about events.

After the scan, post a summary in the matter chat: each event made or changed, with date, subject
and rule, and each VERIFY item.
```

## Part 2: Daily-scan routine prompt addition

```
After you review the new documents, do the "Deadline calendaring (Outlook)" steps in your
instructions for each new document. End with the list of calendar events that you made or changed,
and the list of VERIFY items. If the Outlook connection fails, say so at the top of your reply and
list the deadlines that you could not calendar.
```

## Part 3: Connect Outlook

OpenBot has no built-in Outlook plugin. Use one of these:

1. Composio plugin (OpenBot marketplace): install it, and sign in with the Microsoft account of
   Joe Little's calendar when Composio shows the Outlook OAuth link. The agent then uses the
   Composio Outlook tools named in Part 1.
2. Apple apps plugin (macOS only): if the Outlook calendar syncs to Apple Calendar on the Mac that
   runs OpenBot, the agent can write to that calendar. This works only when OpenBot runs on that
   Mac, not on a joined server.

Give the Outlook tool to each case matter agent. Test with one agent and one document before you
turn it on for all matters.

## Notes

- Every event is a calculation by an agent. An attorney must check each deadline against the rule
  and the docket. Do not use these events as the only docket control.
- Composio Outlook tool names: confirmed on docs.composio.dev/toolkits/outlook on 2026-12-05.
- Unconfirmed: I did not check the current rule periods on Lexis in this session. Lexis (ego-browser) was not available here. The block above tells the agent to
  cite the rule it used so that you can verify it.
