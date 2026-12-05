# Filing record template

Path: `filings/<YYYY-MM-DD>-<case-short-name>-<short-title>/record.md`

```
# <short title>

Status: <draft | submitting | submitted | accepted | rejected | filed | cancelled>
Approval request: <ID>
Browser tab: <tab of this filing>
Case: <case number>, <short caption>
Court: <court>
Site: <Legal e-File | CM/ECF>
Filing ID: <Legal e-File Filing Id | CM/ECF document number>
Submitted: <date and time shown on the confirmation>
Approved by the user: <"approve <ID>", date and time of the message>

## Documents

| # | File | SHA-256 | Document type or event | Pages |
| - | ---- | ------- | ---------------------- | ----- |

## Service

<e-service contacts, or "CM/ECF NEF">

## Fees

<each fee and the total, and the payment method name>

## Result

<accepted or rejected, the date, the rejection reason; names of the saved stamped copies or NEF>
```

Save in the same folder: `confirmation.txt` (the confirmation page text), the NEF or receipt, and
the stamped copies when they arrive.
