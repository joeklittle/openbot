# Approval request

Send this as a question to the user, after all open questions have answers. Use the values that the
last screen shows. Keep it short.

ID: `F-<MMDD>-<NN>`, where `<NN>` counts the requests of that day from `01`. Write the ID in the
record.

```
Approval request <ID>. Ready to file.

Court: <court name and location or district>
Case: <case number>, <short caption>
Filing for: <party>
Site: <Legal e-File | CM/ECF>

Documents:
1. <file name> — <title> — type: <document type or event> — <pages> pages
2. <file name> — <title> — <type or category> — <pages> pages
...

Docket text (federal): <final docket text>
Service (state): <names of the e-service contacts>; changes since the last filing: <none | list>
Fees: <court fees> + <vendor fee> = <total>, paid with <saved method name>
Payment steps after this screen: <none | for example "Pay.gov payment page">
Filing time note: <only if near midnight or on a court holiday>

Reply "approve <ID>" to file now, or "cancel" to stop.
```

Rules:

- Only "approve <ID>" with the ID of the newest request approves. "Approve", "yes" or "looks good"
  without the ID does not. Ask the user to reply with the ID.
- The request becomes invalid as SKILL.md hard rule 1 says. Then send a new request with a new ID.
- The approval covers the payment steps listed in the request. If a payment step shows a different
  amount or method, stop and send a new request.
