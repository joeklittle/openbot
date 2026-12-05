# California superior court: Legal e-File

Sources: the public Legal e-File pages `legalefile.com/california/` and
`legalefile.com/faqs/efiling-process/` (read 2026-12-05). The screen names below come from those
pages. Items marked **(not confirmed)** were not seen on the live filing screens. Correct this file
after the first supervised filing.

## Site facts

- Sign-in page: `https://california.legalefile.com/cabeta/`.
- Legal e-File passes filings to the court's filing system (Tyler Odyssey eFileCA in many courts).
  Court fees are charged by Tyler's payment service (TOGA), not by Legal e-File. The card is
  pre-authorized on submit and charged only when the court accepts. Legal e-File adds its own
  service fee for each envelope.
- Most courts refuse a single document over 35 MB.
- Filings received before midnight are normally filed on the same court day; after midnight, on the
  next court day. If it is near midnight, tell the user in the approval request.
- The site can convert scanned files to text-searchable PDFs. Do not use the conversion without
  asking the user: it changes the file that the court receives.
- Some filings need a court reporter fee ($30) that the site does not add by itself. Add it under
  "Optional Services" in step 4, "Security & Optional Services", when the filing needs it (for
  example a hearing in a court that requires the fee). Ask when you are not sure.
- When the court's list has no exact document type (for example a writ), the vendor suggests
  "Application" with a clear "Document Description".

## Steps

1. Sign in. If the sign-in page shows, ask the user to sign in in ego lite.
2. Existing case: find the case by case number (search or the case list). Open it and use
   **REFRESH** so the case and the service contacts are current. New case: start a new case filing,
   and select the court location and the case category and type **(not confirmed)**.
3. Check the court, the case number and the caption against the documents.
4. Start a filing. The vendor calls it a single-screen form with numbered sections. For each
   document:
   - Upload the PDF.
   - Select the filing code or document type, from the court's list.
   - Write a "Document Description" that matches the title on the first page.
   - Mark the lead document and add the attachments in the order of the user's files
     **(not confirmed)**.
5. Select the filer and the party on whose behalf you file (`cases.md` > "We represent").
6. "Security & Optional Services": keep the security as "public" unless the user said the document
   is confidential or sealed. Add optional services only as the rules above say.
7. Service: select the e-service contacts of the case. Use the contacts of the earlier filings in
   `cases.md`. If the list changed since then, show the change in the approval request. If a contact
   shows "Service Recipient Invalid", use REFRESH on the case, and select the contacts again.
8. Payment: select the saved payment account. Never type card data.
9. Read the fee summary. This is the last screen before **Sign & File**. Stop here and send the
   approval request. To cancel, use "Save Draft".
10. After approval, click **Sign & File** once.
11. Save the Filing Id and the confirmation text. Set the record status to "submitted".

## After submit

- Status: E-Filing tab > Filing Status. Click the Filing Id to open a filing.
- When accepted, the stamped copies are in "Filing Messages & Documents". Save them in the record
  folder and set the status to "accepted".
- When rejected, the reason is in the same place. Set the status to "rejected" and report it. To
  correct, open the filing from Filing Status (it opens in edit mode), make the change and stop
  before **Sign & File** for a new approval.
- Signed orders often do not come back through e-filing. The court can send them by email or mail
  **(not confirmed for each court)**.
