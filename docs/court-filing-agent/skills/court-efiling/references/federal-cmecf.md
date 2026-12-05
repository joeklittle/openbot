# Federal district court: CM/ECF

This file comes from general CM/ECF practice, not from the live screens of the user's districts.
Each district runs its own CM/ECF with its own event names and local rules. Correct this file after
the first supervised filing in each district, and add a section for the district.

## Site facts

- California districts: Central (`ecf.cacd.uscourts.gov`), Northern (`ecf.cand.uscourts.gov`),
  Eastern (`ecf.caed.uscourts.gov`), Southern (`ecf.casd.uscourts.gov`). For another district, use
  `ecf.<court id>.uscourts.gov` from the case caption, and confirm the address with the user the first
  time.
- Sign-in is with the attorney's PACER account, which requires a second login factor. Ask the user
  to sign in in ego lite, and to enter the code.
- The filing is in the attorney's name. The login is the signature. The documents must already have
  the "/s/" signature.
- Size limits differ by district (often 35 to 50 MB for each file) **(not confirmed)**. The
  pre-flight check reports files over 35 MB. On the upload screen, read the district limit. If a file
  is too large, ask the user to split it into parts (for example exhibits in separate attachments).
- Fees (complaint, notice of appeal, pro hac vice) are paid through Pay.gov in the CM/ECF flow. The
  Pay.gov pay button is a submit control (SKILL.md hard rule 1). List the payment in the approval
  request. Use only a saved payment method. If Pay.gov asks for card data, ask the user to enter it.
- Many districts require more than the e-filing for some documents, for example a proposed order
  sent to the judge's email, or a courtesy copy. Read the district's local rules and the judge's
  standing order when the case has a new judge, and add these steps to `cases.md`. Ask when you are
  not sure.

## Steps

1. Open the district's CM/ECF. Sign in (the user does it). If a redaction agreement screen shows, it
   is the attorney's statement: ask the user to check it in ego lite each time.
2. Menu: **Civil** (or **Criminal**). Find the event: search the event list with a word from the
   document title (for example "motion to dismiss", "opposition", "declaration", "notice of
   appearance"). Pick the event that best matches. If two events fit, ask.
3. Enter the case number. Check the case number and the caption on the next screen (hard rule 4).
   If the screen shows a list of related cases, select only the case the user named.
4. Select the filer party (`cases.md` > "We represent").
5. Upload the lead document as "Main Document". Add each other file as an attachment, with a
   category (for example "Exhibit", "Declaration", "Proposed Order") and a description that matches
   its first page.
6. Answer the event questions: related document (link a reply to its motion, an opposition to the
   motion it opposes), hearing date and time, and others. Take the values from the documents. Ask
   when a value is not in the documents.
7. Read the docket text that CM/ECF builds. Change only the free-text part, and only to match the
   document title.
8. Stop on the screen with the warning "Pressing the NEXT button on this screen commits this
   transaction". Read the final docket text. Send the approval request.
9. After approval, click **Next** once.
10. Save the Notice of Electronic Filing (NEF) page text and the document number. The NEF links give one free
    look at each document. Use each link only once, to save the copy. Tell the user that the free
    look is used. Set the record status to "filed".

## New case (complaint)

Most districts let the attorney open a civil case in CM/ECF ("Open a Civil Case" or the same). It
needs the civil cover sheet, the summons, the parties and the fee. Ask the user for each fact that the
documents do not give. Read the district's case-opening instructions first **(not confirmed)**. The
case number arrives after the case is opened; add it to `cases.md`.
