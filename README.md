# MSS Patient Register • Windows pilot

Extract the complete ZIP into a local folder on Windows 11 x64 with Microsoft Edge installed. Launch the appropriate command file. No Windows administrator access, Python installation or Excel installation is needed. This is unsigned pilot software. Follow your organisation’s software approval process.

## Clinic activity and patient safety

* **Allergies** follow the permanent PAT file across MSS episodes. Record the substance and reaction. Leave the field blank when status is unknown. Use “No known allergies” only after checking. The medication picker displays the entry, including the previous warning during a change. A prescriber must check allergy history, interactions and contraindications independently. Review the combined entry after linking files.
* Select an activity count to open matching visits. **Medical** includes trauma. Follow-ups also count in the medical or dental total. Missing discharge time can mean unfinished data entry. The missing-file check expects examination notes and reports for recorded tests. Check the company manual separately. Incomplete visits today and the existing all-date patient list have different scopes.
* **Pending labs** includes orders without a report and attachments awaiting review. Select **Results still pending** when only some results have arrived. Switch back to Automatic after all are reviewed. Use **Complete without report** for a completed test documented elsewhere. These counts are per visit. Imported test orders can appear in the backlog.
* **Low stock** displays balances at or below the recorded minimum. Manager and Admin record physical counts using the same item name, strength and unit each time. Review the date of each count. This feature does not deduct medication automatically.

## Results, reports and files

**Laboratory history** groups reviewed results by name and unit. The line shows successive readings in order, with equal spacing. Change is the difference from the preceding numeric result. Only simple numeric results and two-sided numeric ranges receive high or low markers. Always verify methods, collection times, units and ranges on the original. Earlier records may lack reviewer information. Corrections replace the displayed reviewer and retain the change in the audit.

A clearly labelled specimen date and time may be suggested on upload. Verify both against the original using day/month/year and 24-hour time. Confirm same-day order manually. **Read selected area** lets you drag over complete rows on an original before saving. It adds missing tests and skips existing names. Cropping can hide dates or adjacent columns. Recheck the entire sheet before confirming.

**Patient documents** searches filenames, PDF text and locally recognised page text on demand. OCR can miss content. Combine selected documents in the displayed order or generate a patient PDF with the clinical summary and active attachments. The PDF uses rendered pages, including previews of Office files. Spreadsheet formatting, formulas, embedded objects, signatures and other original content may be lost. Compare against originals. Turn off photo enhancement when margins or faint marks are important. The exported PDF is unencrypted. Use an approved secure destination and keep the originals.

Exact file duplicates within the same visit and category are blocked on Windows. After uploading a corrected version, select **Link previous version** on the newer attachment and supply the reason. This keeps both files available until explicitly removed. Linked superseded reports are excluded from trend charts and pending review counts. Keep versions of the same specimen together when confirming report order. **Record as sent** is a staff declaration after checking Outlook Sent Items. Confirm recipient, send date and time for each attachment. The draft request is a separate audit event. Neither event proves delivery.

**Statistics → Management** uses the active filters. Print or use the browser's Save as PDF option. Returns are visits preceded by another matching visit on the same PAT file within the displayed window, including same-day returns. Duration excludes missing times and times that cross midnight. Country uses the patient profile. Leave counts sum days issued, without removing overlaps. Seasonal summaries group matching calendar months. The forecast uses the three months before the filter end month or current month. Filtered-out months count as zero. Compare the latest of those months with the two before it to review increased activity. Check data coverage before making clinical or purchasing decisions.

## Operating modes

**Start Register.cmd** keeps standalone operation as the default. For simultaneous full access from the manager PC, see [Two-PC setup and IT checklist](NETWORK.md). Network hosting is opt-in. Pair both computers before using **Start clinic host.cmd** and **Connect manager.cmd**. The clinic database is the single source of shared patient numbers and visits.

Choose **Statistics → Monthly comparison** for totals, differences and percentage changes between two selected calendar months.

Choose **Statistics → Yearly & custom** to compare January through December of a selected year, the last 12 months including the current month, or individual months. For **Choose months**, tick the months you want and change year to add more. Use **Clear months** to start over. Pick an activity such as visits, unique patients, follow-ups, dental, laboratory or radiology. Each row compares the month with the same month one year earlier. The total compares the combined selections. Unique patients count once per combined period. Filters apply to both periods. Zero can indicate missing records. A dash means the prior count was zero. Current and future months can make totals incomplete.

## Personal PINs and handover

Close older releases on both PCs and retire old shortcuts and launchers. They can bypass access control. Install the same version on both PCs. The owner should open **Start Register.cmd** first on the clinic PC, before handing it to staff. Whoever completes initial setup becomes the administrator. Enter your display name and choose a private four-digit PIN. Keep it safe in an approved password manager. There is no default PIN or administrator reset in the app. **Practice.cmd** uses separate accounts and data.

* **Admin** has full clinical, reporting, import, linking and backup access. Use **Staff access** to add named Staff and Manager accounts, disable leavers, or reset a PIN and enable an account. Both Admin and Manager can review the activity audit. Only Admin can create, disable or reset Manager accounts.
* **Manager** has all clinical and reporting tools, import, linking, backups and **Activity audit**. Under **Staff access**, managers can add Staff accounts, disable access and reset or re-enable Staff PINs. They cannot change other managers or the administrator. Disabling an account keeps the audit history.
* **Staff** can search, record and edit visits, handle documents, prepare email drafts and use reports, statistics and calendars.

Choose unique PINs. Have each person use **Change PIN** privately after handover. Select **Switch staff** or **Lock** before every change of operator or break. Save work first. The next person types four digits and the register opens automatically. There is no automatic idle lock. Actions are attributed to whoever is signed in. Always lock Windows when leaving the PC. Five incorrect PIN attempts within 15 minutes pause sign-in on both desks for at least one minute. A reset or disable invalidates existing sessions at their next request. A disconnected desk may still display previously loaded information.

**Activity audit** lists the clinic time, display name, role, desk, action and relevant record references. Search by staff, event, PAT or MSS number. Audit starts with this release. Clinical changes and document retrieval are logged on the server. Screen views and search events depend on the connected app reporting them. The register loads all records into the signed-in window. The log cannot prove every read, who was at the keyboard, or whether an Outlook draft was sent. Accounts and activity are included in the encrypted register backups. Restoring an earlier copy also rolls back permissions, PIN changes and audit history. Recheck accounts and access before resuming work.

## Laboratory and radiology

Managers and administrators can open **Test & exam lists** beside **Staff access**. Choose **Laboratory**, **X-ray** or **Ultrasound**. Enter one name and select **Add**, or search for an option and confirm **Remove**. Enter just the area or exam name for radiology. The app supplies the imaging type. The same area can appear under both X-ray and ultrasound.

Changes are recorded in **Activity audit** and saved in the shared Windows register. Reopen the selection window after the other PC refreshes. Removing an option preserves prior visits and statistics. When editing a historical visit, an option no longer on the list appears under **Other procedures**. Anyone can use that field for a one-off entry. Add a removed name again to restore it to the shared list.

Tick **None** beside Laboratory tests or Radiology exams to record that no procedures were performed in that section. Leave the field blank if unknown. The two selections are independent. Applying a procedure clears None. Selecting None over existing procedures asks for confirmation. None appears in Visit details and the edit audit, and is excluded from procedure and investigation visit counts.

## Treatment, medications & advice

Tick any combination of **Consult**, **Medications**, **Wound care**, **IV** and **Dressings**. Use the text box for other treatments, medication details or advice, with or without ticking boxes. Existing notes and imported text remain separate from the selections. Both appear in Visit details. A new visit or follow-up starts with empty treatment fields.

### Medication details

Tick **Medications** to open the medication list. Select a listed medication or choose **Other (type name)** and enter its name. Enter **Strength** as printed on the label, including its unit (for example **500 mg**, **250 mg/5 mL** or **1%**). Enter a positive quantity in **Used**, **Prescribed**, or both, and choose or type a unit. These are separate totals, with no automatic dose calculation. Use separate rows for different strengths or quantity units. Older entries without a strength appear as **Strength not recorded**. Unrelated edits preserve them. Confirm the strengths when revising a medication list. Choose **＋ Add medication** for each additional item, then **Apply medications** and **Save visit**.

Use **Edit medications** to revise entries before saving. Cancel discards changes in the pop-up. To remove the entire list, untick **Medications** and confirm. Each visit has its own list. Older records with only a medication tick and notes keep their original information. Medication changes on saved visits require an explanation and appear in the restricted audit. Custom names are saved for that visit only.

### Automatic medication email

The live Windows register submits an initial message to **dms.mia.somalia@mssteam.net** for each newly completed visit with structured medication entries. This includes follow-ups. The subject follows **Medication summary - Patient name - MSS number - DD/MM/YYYY** using the visit date. The name and number can appear in email notifications. The body contains the patient name, permanent PAT number, MSS number, visit date, medication names, quantities used and prescribed, and units. It excludes attachments and other clinical notes. The main register sends automatically, without an Outlook draft prompt. Use **Practice.cmd** for training. Practice and the phone demo never submit messages.

Completion follows the register's missing-details check. Fill in name, date of birth or estimated age, gender, country, company, SLS number where applicable, visit date, arrival and discharge times, visit type, priority, complaint, diagnosis, treatment and either a consultant or nurse. Incomplete medication visits wait for missing details. Free-text notes alone do not trigger email. Previously completed visits are not bulk emailed on upgrade. After the original submission, every saved change to the structured medication list automatically queues a numbered update to the same manager. This includes additions, removals (even the final medication), medication names, quantities and units. The subject keeps the original format with **UPDATE #** and a reference number appended. The email shows the previous and revised lists and the required visit edit reason. Keep that reason appropriate for email, especially when also editing unrelated fields. Unrelated changes and free-text treatment notes alone do not trigger updates.

The clinic stores each update separately and submits them in order for that visit. Changes before the first submission starts are included in the initial summary. Changes while submission is underway wait for its outcome. An unconfirmed submission blocks later updates for that visit until reviewed. The restricted audit records the editor, changes, reason, recipient, update reference and Outlook submission outcome.

Use an approved classic Outlook for Windows account on the clinic PC. Verify the default sending profile, recipient and organisational encryption rules **before entering live data**. Outlook's Confidential flag does not encrypt mail. Outlook security settings may require approval or block programmatic sending. The clinic PC processes the queue in the background while the register or host is running, including visits saved on the manager PC. Queued items resume on the next launch.

The visit displays pending or submitted status. Submitted means Outlook accepted the message. Delivery can still fail or wait for a connection. Check for bounces. If the register cannot confirm a submission, **Check medication emails** appears on the main page. Inspect the clinic Outbox and Sent Items before marking it submitted or retrying. Retry uses the saved message for that submission. Check the update reference before retrying. The activity audit logs submission attempts and review actions. A database restore can roll back submission history, so reconcile restored queues with Outlook before restarting the live app.

## Corrections and reasons

Every role, including Manager and Admin, must enter **Reason for edit** when saving an existing visit. Describe why the change is needed in up to 500 characters. For example, “Incorrect spelling of name on the original form.” Avoid including patient details in the explanation. The same rule covers completing an incomplete record, editing a scheduled follow-up, revising confirmed lab results or an existing report order, and linking patient files.

A new visit or follow-up needs a reason only if it changes the shared patient details. Adding a document directly or recording initial lab results is logged separately and requires no correction reason.

The clinic checks edits against the saved record and saves the audit in the same transaction. Open **Activity audit** as Manager or Admin to see the staff member, patient name, PAT and visit references, reason and each field’s **Original** and **Changed to** values. Blank marks an empty field. A second correction starts from the preceding saved value. Search by patient name, number, field, value or explanation. Lab corrections include the row and test. File additions show the change in document count.

The audit now contains confidential clinical history. Protect both the register and its backups. The patient name is captured at the time of each action. Older events with a matching PAT number may show **Current patient name**. Historical values and reasons that were never captured are unavailable. Use this version on both desks.

## Try it first

Open **Practice.cmd**. A practice banner should appear. Use fictional details only. Start with a new SLS dental visit dated 22 December 2026. In an empty practice register it should receive MSS20261222.01RD. Use Follow up the next day, then New Visit on that day for DOS medical. Expect the original number for the follow-up and MSS20261223.01E for the new problem. Close and reopen Practice to confirm persistence. The practice database is separate and stays on the PC.

## Import on an approved test computer

1. Preserve an untouched copy of the workbook. Use a de-identified copy for testing. Open **Start Register.cmd**. Before creating a visit, choose **Import Excel** and select the trusted original-format XLSB. Preview visits, check counts, then confirm. Full import is available only in an empty register. Loading lists alone can be repeated.
2. The importer supports the supplied December layout with the Sheet1 reference lists. It reads cached values without running macros. It combines columns B through D into the displayed MSS identifier. The source details under each visit keep the original cell values in A through Z, including unlabelled fields. Times may be Excel fractions there. The workbook remains the authoritative source for formatting, formulas and macros.
3. Review flagged records against the original. Flags include unusual dates, mismatched suffixes or dates and possible duplicate initial numbers. Flags remain as historical markers. Verify identities independently. Exact matching follow-ups with matching number, name, country, employer and employee field can share a file. Other records start separately. Search by name and use **Link another file** only after confirming identity. Linking keeps the open file's demographics and cannot be undone through the interface.
4. Enter patient names as usual. The app capitalises the start of each word in names and new companies, including after hyphens and apostrophes. It keeps existing capitals and converts typed email addresses to lowercase. Select an active company. Anyone entering a visit can choose **＋ Add new company**, enter the name and save the visit. The register remembers the name for future visits and ignores differences in case or extra spaces. The hidden country and staff lists load from Sheet1. Select the visit type. Tap Laboratory tests or Radiology exams to open a searchable checklist. For radiology, choose X-ray or Ultrasound first. Switching types retains selections from both lists. Tick all procedures performed, add any unlisted procedures separated by semicolons, and choose Apply selections. Cancel discards changes to the checklist. Save the visit to keep the selections. Enter times as HH:MM. For a returning person open their name, then choose **Follow up** on the appropriate visit or **New Visit**. The first preserves the episode number. New Visits share a daily sequence across companies. Issued numbers stay fixed on edits, including date and employer corrections.
5. Statistics use inclusive visit dates. Patient files are not verified unique people. Imported free text may combine items or use abbreviations. Reconcile procedure counts before reporting. A blank investigation field indicates no recorded procedure.

## Date format

The main page displays dates with a full month name, for example 05 December 2026. Other pages and emails use DD/MM/YYYY, for example 05/12/2026. Type eight day-first digits or use the calendar button. Select the year to browse twelve years at a time or type four digits and choose Go. Select the month and day to finish. Use Alt+Down from a date field to open the calendar, or Escape to cancel. Stored dates and the date code within MSS numbers are unchanged. SITREP subjects and bodies use the report date. Medical record email subjects use the date the draft is prepared.

## Client reports

All signed-in staff can open **Client reports**, select **SLS** or **DOS** and choose a month. The app lists one row per saved visit, including repeat visits and follow-ups, by visit date. The visit company must be SLS or DOS (case insensitive). Check the company code if an entry is missing. Moving a visit to a different client or month moves it out of the original report. Report edits stay with the original client and month.

The initial layout is provisional pending the approved Word templates. It includes date, staff member name, MSS number, visit type, follow-up status and SLS employee number where applicable. Clinical notes and contact details are omitted. Confirm the required fields and routing with the project manager before sharing any patient data.

Use **Edit** for a row or **Add report notes** for the month. Give a reason and choose **Save report**. The encrypted register stores report corrections separately and records the changes in the audit. Unedited fields reflect register updates. **Restore visit values** followed by saving clears that row’s corrections and remarks. Correct the visit itself if its date or MSS number needs attention.

Review the client and month before printing or downloading Word. The app generates the file from the current report. Downloaded copies and email attachments are snapshots. Changes made in Word do not sync back. Keep these copies secure. **Email report** asks for one approved recipient and opens a classic Outlook draft with the Word file attached. Verify the recipient and attachment before sending. Practice mode only previews email.

## Daily register

Choose **Daily register** beside **New patient**. The read-only grid opens on today and lists one row per recorded visit in arrival order. Visits without arrival times come last. Counts separate unique patient files, visits and follow-ups. Bookings without a recorded visit stay on the calendar.

Choose a date or move one day at a time. Scroll horizontally or jump to a column group. The headings and patient names stay visible when scrolling through the clinical columns. Select a name to open that visit. Visit details start expanded and can be collapsed individually. Choose **Back** to return to the same day and scroll position. The Back button also returns to previous pages, including search results and open company groups. Switching staff clears this history. Choose **Documents** to jump to the uploads for each visit. Laboratory and radiology reports also open directly from **Tests**. Repeated laboratory reports follow the confirmed daily order when available. Close the viewer to return to your place. Each row links only to its own visit, even when follow-ups share an MSS number. The grid follows the workbook order, combines the MSS number into one cell and omits the retired stock field. Opening a day is recorded in the audit.

## Daily SITREP

The main page shows today's visits using the local visit date. The total includes follow-ups, with a separate follow-up count. Scheduled appointments only count when an actual visit is saved. Medical and Dental visits are numbered separately from 1 in entry order, including in archived reports and email drafts. Trauma visits count as Medical. This does not change MSS numbers. Each numbered line shows the presenting problem, company and country. An empty field appears as Not recorded.

**Search archive** supports a date picker and text searches by problem, company, country or date. Select a date to open the complete report. The encrypted Windows register builds reports for existing visits, captures days without recorded visits from first use of this feature and updates the daily records when staff correct details. The archive reflects corrections and does not preserve a separate copy of each email. Reports are part of the database backups. The demo uses temporary session data.

Each section shows its own follow-up count. Expand **Fridge temperatures** for saved readings or choose **Email SITREP** to enter AM and PM temperatures in °C for the Medication fridge, Medication logger, Bloods fridge and Bloods logger. **Save readings** stores them for that report date without opening Outlook. **Open Outlook draft** also saves edits before preparing the draft. Blank readings appear as Not recorded. The phone demo keeps readings in the current tab until reset or close.

**Email SITREP** previews a plain-text report for dms.mia.somalia@mssteam.net. Check the free-text complaints for identifying information. Names, PAT and MSS numbers, diagnoses, documents and contact details are not added as separate fields. The main Windows app opens a classic Outlook draft for review and manual sending. Practice mode only shows a preview.

## Incomplete records

The main page shows the computer’s local date (22 December 2026) and a live 24-hour clock. The register opens with patient names hidden. Search by name, company, company number, PAT or MSS number. Company numbers match across all visits, including those with previous employers. Clear the search or return to the register to hide results. Scheduled today opens today’s planned follow-ups in the calendar.

### Symptoms and differential diagnoses

In **Search symptoms**, choose a matching term and add context in **Chief complaint**. For example, select Abdominal pain and add “for 2 days, cramping in nature”. Select another symptom to append it. You can also type the entire complaint directly. The complaint appears in the SITREP, so leave identifiers out.

If a symptom is missing, enter only its name in **Search symptoms** and choose **Add … to symptom list**. Save the visit to make it available to all staff on the register. Use the visit-only option to keep wording out of the shared list. Review pending additions before saving. Removing a symptom from sharing leaves the complaint intact. Existing shared terms remain available after corrections. The phone demo keeps custom terms in its tab session.

In **Differential diagnosis**, search by name or ICD-10 code. Select the name alone or choose **Include** to add the displayed code in brackets. The starter list covers selected ICD-10 terms. Check the code and local coding standard before recording it. The app does not infer a diagnosis from symptoms or validate billing codes.

Type one diagnosis per line. A checked **Remember** entry becomes searchable by all staff when the visit saves, including on a paired PC. Untick visit-specific wording and keep patient details in **Additional comments**. Existing visits and imports are not mined for suggestions. The shared list retains previously saved terms if a visit is later edited. In the phone demo, custom terms last for the demo tab session.

### Monthly medication quantities

Open **Statistics → Medications** and search by medicine, strength or unit. Each combination of medicine, strength and unit has separate monthly averages for quantities used and prescribed. Expand the row to see each month and the period totals. Only structured medication entries count. The date, company and other Statistics filters apply.

For ordering, choose the last **3**, **6** or **12** complete calendar months. These shortcuts keep the other filters. With blank date limits, the range starts and ends in the months of the first and last matching medication entries. The same months apply to every medicine in the report.

Each average divides the corresponding total by the number of calendar months in the range and rounds to two decimal places. A month with no recorded amount counts as zero. A partial month counts as one month and is marked with an asterisk. For example, 30 tablets used in January, none in February and 15 in March give an average of 15 tablets used per month. Confirm the records cover all months and check available stock before ordering. Prescribed quantities may include items already counted as used.

### Statistics for medication planning

Open **Statistics → Symptoms** or **Statistics → Diagnoses**. Set the date range, company or other filters. Each term counts once per visit. A visit with multiple terms appears in several rows. Review the unmatched count before comparing periods. This includes missing data and older records without a recognised match.

Symptoms match the longest known name at the start of an entry, after “and” or “with”, or following a comma, semicolon or line break, so duration and descriptions remain part of the complaint. Diagnoses match full names and recognised ICD-10 entries. These are text matches, including provisional diagnoses. Review clinical records for ambiguous or negated wording. The lists change as new names are added, so historical matches can change.

Choose a row to see monthly counts and medication quantities on those visits. Choose **All filtered visits** for unduplicated overall quantities, including visits without a recognised term. Only structured medication entries count. The register groups medicine names by recorded unit and shows used and prescribed quantities separately. A dash indicates no recorded amount. Avoid adding the two columns or summing across terms. A medication may relate to another condition on the same visit. Check formulation, strength, stock on hand and outstanding orders before planning purchases.

### User manual and document requirements

Choose **User manual** in the navigation bar for step-by-step guidance. Under **Document requirements**, choose a company and select **Edit requirements**. Any signed-in staff member can save these instructions. The audit records the author and the original and updated text. Keep patient information out of shared instructions. On the visit form, select a company and expand **Document requirements** to check saved instructions without leaving the form.

Managers and admins see the **Manager and admin guide** below the company instructions. Open a topic for numbered steps. **Find a topic** searches the headings and instructions in both the management and general sections. Try “reset PIN”, “monthly comparison” or “OneDrive”. Clear the search to see all topics again. Staff see only the general topics and shared document requirements.

For SLS, the initial instructions say to scan the documents after the visit and send them to the project manager, who forwards them to the client. If the patient needs a referral, prepare a medical report and send it to the client. These instructions can be updated. They do not trigger automatic emails.

### Company directory

All staff can open **Companies** and search by company name. Only managers and administrators can view the company profile and search by contact, phone or email. Use the status filter to include archived companies. Expand a company to see its patients. Each file appears once per company with its visit count and most recent visit there. If the company changed between visits, either group opens the same full record. Visits without a company appear under Unassigned.

When staff add a new company during a visit, the **Patient register** shows managers and administrators the company name and who added it. Choose **Complete company details** to open the profile. The reminder stays until you save a phone number or email for the office or a contact. Archived companies are excluded. The Windows app also checks earlier staff additions recorded in the audit when upgrading.

Managers and administrators can add and edit companies. Record the full name, office phone and email, billing address and instructions. Use **＋ Add contact** for each additional person or department. Record names, job titles, phones and emails. Tick **Manager**, **Reports** and **Invoices** as applicable for each contact. These designations tell managers and administrators who should receive reports and invoices. They do not send messages or change automatic Outlook recipients. Keep patient information out of company profiles.

**Archive** removes a company from new visit choices while retaining contacts and history. To bring it back, select **Archived**, expand the company and choose **Restore**. Companies with visits keep their register code to preserve history and numbering. Edit **Company name** or **Full company name** to update the staff visit list, directory, patient search and statistics. The register code remains linked to all visits. Staff can see both names while contact details remain restricted. **Delete company** permanently removes an unused company and its contacts after confirmation. The audit records company changes and the staff member responsible.

For incomplete files, expand Review details. Filter by name, PAT or MSS number, company or missing detail. Complete record opens the specific visit and highlights missing fields. Return to the register after saving to see the updated count. Each file counts once. Shared patient details appear against the most recent visit, while individual visit gaps appear against the affected visit.

The reminders check name, birth date or estimated age, gender, country, company, SLS company number for SLS only, visit date, arrival and discharge times, visit type, priority, complaint, diagnosis, treatment and at least one consultant or RN / ALS / ILS entry. They do not make optional fields mandatory. Older Excel files can have many reminders because they lacked birth date and gender. Record only confirmed details.

## Permanent patient numbers and MSS numbers

Each patient file receives a permanent number such as PAT-000001 on first save. Numbers increase across all dates within that register. Older files are numbered automatically on opening the updated app. Excel imports also receive a number for each distinct file. The original MSS numbers, scheduled visits and attachments remain linked through the existing patient file.

Find the person by PAT number, any linked MSS number, company number, company or name. Choose New Visit to issue a fresh MSS number under the same PAT number. Choose Follow up on an existing visit to reuse its MSS number. Corrections to names and other details do not change either number.

Different files may belong to the same person. Verify identity before using Link another file. Open the file whose patient number and demographics should be kept, then search for the duplicate by name, PAT number or full MSS number. After confirmation, all visits move to the open file. Former patient numbers remain searchable and are never reassigned by the running register. Linking cannot be undone in the app. When restoring older backups, reconcile patient and MSS numbers issued after the backup before resuming data entry.

## Patient details and follow-up dates

Optional email and phone fields are shared across all visits. Edit any visit to update them. The patient email is separate from the manager address.

Gender choices are Male and Female. Earlier values are preserved until a replacement is selected. Date of birth and gender belong to the patient file and are optional for older records. Age today is calculated in completed years using the PC date. For a 29 February birthday the year increments on 1 March in a non-leap year. If the date of birth is unknown, leave it blank and enter the patient’s age today in whole years. Use 0 for a child under one year. The register saves the reported age and the clinic PC’s date when the entry is saved, even for a backdated visit. The estimate advances on each anniversary of that date. For example, 28 entered on 23/12/2026 displays as an estimated 29 from 23/12/2027. The file shows the original age and entry date. Use the same 1 March rule for a 29 February entry.

An unchanged follow-up keeps the original reference date. Correcting the age starts a new estimate from the date of correction. Entering a confirmed date of birth replaces the estimate. Changes to saved patient details need a reason and appear in the activity audit. Leaving both fields empty keeps the age unknown. The date of birth must not be later than today or a recorded visit.

Choose **Follow-up required? → Yes**, select a date on or after the visit and save. This schedules a return without creating another visit or assigning an MSS number. Use the existing **Follow up** button to record actual attendance.

Choose **Follow up** on the relevant visit or **Record follow-up** in Calendar. Under **Chief complaint**, the read-only summary shows the selected visit’s date, complaint and diagnosis. If no diagnosis was recorded, the summary says so. In **Current condition and new symptoms**, describe how the patient feels now and add symptoms as needed. Enter the current assessment separately.

New follow-ups retain a link to the selected visit. Its summary also appears in patient history and when editing the follow-up. Corrections to the selected visit are reflected in the summary. Repeated returns show one previous visit at a time. Only the current complaint goes into the daily SITREP, and historical symptoms and diagnoses are not counted again in statistics.

Open **Calendar** to see how many follow-ups are planned for each day and the month’s schedule. Choose a day to see the patient names, MSS numbers, companies and original visits. Both the day and month schedules show the differential diagnosis from the visit that scheduled each return, including any saved codes. If the diagnosis is missing, the schedule shows the chief complaint separately. This information stays in the app and is not added to Outlook appointments. Use **Today**, **Next scheduled**, the month arrows or **Go to date** to navigate. Select **Show month** to return to the full monthly schedule.

Select a name to open the corresponding visit. **Edit schedule** opens the original visit to change the date or set Follow-up required to No. **Record follow-up** opens a return visit with the original MSS number. Saving the follow-up marks its appointment **Attended** and links to the actual return visit. Opening or cancelling the form leaves it scheduled. A new problem does not complete the appointment. For multiple bookings, choose the specific appointment in Calendar. Schedule the next return on the new visit.

All staff can make the following changes with a reason recorded in Activity audit.

* **Did not attend** marks an outstanding appointment due today or earlier. It creates no visit or MSS number. Choose **Reopen** if the patient arrives late or the absence was entered incorrectly.
* **Reschedule** moves the booking to a different date from today onwards. After a missed appointment, the original day keeps a missed entry and the new day shows a scheduled return.

Calendar numbers and **Scheduled today** count outstanding bookings. A dot marks a day with only attended or missed bookings. The day and month schedules show attendance totals. Completed appointments stay on the scheduled day. SITREP and visit statistics count only actual visits by visit date. Attendance tracking applies to follow-ups saved with this release. Older records have no explicit appointment links, so the app does not infer past attendance. The calendar uses saved register data even while Outlook is unavailable.

In the main Windows register, saving automatically attempts to create a private all-day appointment in the default calendar of classic Outlook for Windows. First confirm that the shared Windows profile uses an approved clinical Outlook account. The subject is MSS follow-up. The body contains the patient name and MSS number only. No invitations are sent. Outlook private flags do not prevent every delegate or administrator from reading the details. Verify calendar permissions and the organisation’s privacy policy.

Use **Reschedule** in Calendar to update the linked Outlook date. Attendance status stays in the register. Changing the requirement to No removes the linked event. Sync is one-way. Avoid moving the appointment or converting it into a meeting. Editing a shared patient name also updates the linked appointment details. Changes made in Outlook do not update this register. Saved to Outlook indicates local Outlook acceptance. Check cloud synchronisation separately.

Classic Outlook must be configured and Windows must permit the included PowerShell script and Outlook automation. New Outlook alone and web Outlook do not support this integration. If sync fails, the visit remains saved with a pending indicator. Check the Outlook profile and use Retry Outlook sync. Pending changes are retried on opening the main register and saving visits. Practice mode and the phone preview never send appointments. Existing Excel follow-up flags describe earlier attendance and do not schedule events.

Test with a fictional visit in an empty test Windows profile with a test calendar before live use. Check creation, date changes, cancellation and pending retries. The Linux tests use a mock calendar.

## Aliases and visit documents

Patient attachments support Word (.docx), PDF, Excel (.xlsx, .xls and .xlsb), UTF-8 CSV and plain text, JPEG, PNG, GIF, BMP, WebP and HEIC. Use trusted, unencrypted, macro-free files. Select different formats together under the same document type. Use separate selections for different categories.

For an existing visit, review each file and choose **Confirm and continue**, then **Confirm and save all** on the last file. Cancelling before the last confirmation discards the whole selection. Each original is stored separately. For visit forms, confirmed files remain queued until you save the visit.

Spreadsheet previews show cell values in sections. Use the worksheet picker and page buttons, including for hidden worksheets. Formulas are not recalculated. Long cells may be shortened and charts, images and formatting can be missing. Attach only patient-specific files. The original workbook, including hidden information, is included when sharing. Attaching a spreadsheet does not import visits or extract lab results.

In an empty main register, preview the workbook and choose **Import with aliases** to replace patient name and employee fields, including those in the displayed Excel source. Matching names receive consistent aliases. Files remain separate when identity has not been confirmed. This is pseudonymisation only. Clinical text, dates, staff names and original MSS numbers can identify patients. Handle the register as confidential. Importing the original names is also available. Neither option changes the workbook.

On a new visit or under **Edit** on any saved visit, use the upload buttons next to patient details, examination notes, medical report, laboratory results, radiology report, admission, surgery, medevac and other documents. Use **Examination notes** for treatment documentation and for the notes from each follow-up visit. Files are associated with the specific visit, including when different visits share one MSS number. Select multiple files or add them in batches up to 15 MB per file and 60 MB total per save. Review each preview against the displayed patient and visit. Select **Confirm document** to queue the file. Cancelling leaves previously confirmed files in place. Select a queued filename to review it again or **Remove** to discard it. If patient details or the visit destination change, review affected files again before saving. **Save visit** stores the visit and its new files together. If a file is rejected, correct the selection and retry. Leaving the form discards queued files. In the phone demo use only fictional files. Demo attachments disappear on refresh.

For previous visits, open the patient's history and use **＋ Lab results** or **＋ Radiology report** for direct upload without editing clinical details. For other categories, select the correct visit and choose **Add document**. Choose a category, select a trusted file up to 15 MB, check the preview and choose **Confirm and save**. Unreadable previews block confirmation. Repeat to add more files. The register uses the patient name, MSS number and category for each document, for example Darryl Test - MSS20261222.01 - Medical Report.pdf. Existing documents receive names when the register opens. Corrections to patient names update these filenames inside the register. Repeated names receive numbered suffixes. Windows filename restrictions may shorten names or replace unsupported characters. Originals and previously downloaded copies are unchanged. Open a document by filename. Use + or − to zoom, scroll in either direction, rotate in quarter turns or choose **Fit** to see the whole page. **Print** opens the print dialog for the complete rotated document, regardless of zoom. For multi-page PDFs, use **Print page** for the displayed page or **Print all** for up to 30 pages. For longer PDFs download the original to print all pages. Print requests are audited even if cancelled. Rotation does not change the original. HEIC photos and simplified Word previews are decoded locally. Word previews reflow plain text and show common embedded images separately. Layout, signatures and other content may be missing. Use a PDF when page appearance matters. Use a compatible viewer for the original Word file. Avoid opening untrusted files. Basic file signature checks do not scan for malware.

Each saved document stays with its visit, including when a patient file is linked. The Windows register encrypts the original bytes with DPAPI and stores them in the same SQLite database. Hourly snapshots include attachments, so monitor OneDrive storage carefully. Source files, photo metadata, external viewers and exported copies may contain identifiers. The app does not protect downloaded copies.

### Remove a document from a saved visit

Any signed-in staff member can choose **Remove** next to a filename. Verify the patient, MSS number, visit date and document. Enter a reason and choose **Remove document**. Keep the original for upload to the correct visit. Removal does not recall emails, drafts, downloads or printed copies.

The file and its reviewed lab results disappear from the active visit, daily register and email selection. Other files retain their relative lab order. The Windows register keeps the encrypted original and metadata in its history. Managers and administrators can search **Activity audit** for **Removed document**, the filename, staff member, patient or reason.

## Offline lab result review (experimental)

In the Windows register, use **＋ Lab results** on a saved visit or upload under Laboratory results when entering a visit. Saving the document or visit automatically opens review for new supported lab reports, one at a time. Cancelling leaves the original attachment in place without saving the proposed values. Choose **Extract results** beside the document to try again later. Printed JPEG, PNG, WebP, BMP, HEIC and PDF reports up to four pages are supported. Use a well-lit, straight, uncropped scan. The reader uses selectable PDF text when available. Photos and scans get two recognition passes, including one that darkens red printing. If no results are detected, it tries other page orientations. Slightly tilted photos and scans are automatically straightened for recognition when the reader detects a consistent angle. The reader also adjusts for uneven lighting on recognition copies. On ruled tables, the reader removes long grid lines from a temporary copy. Original files are preserved. DOCX remains attachment-only.

Check the cropped source row above each suggestion and review the full original for missing results. When readings disagree or a possible previous result is detected, the disputed result is left blank for manual entry. When the reader detects multiple date or time headings over a result, it shows the headings above the row and leaves the value blank. Check column headings and dates even on unflagged rows. Remove rows with no current result. Check the patient and visit manually, even when the software detects a matching MSS number. If it detects a conflicting number, automatic entry stops. Verify each test, decimal, exponent, unit and reference range. A colon between digits or a flattened exponent such as 103/µL can trigger a blank field for manual verification. Never infer the missing punctuation or exponent. For up to 12 disputed numbers per page, the reader can check enlarged crops of the original and processed image. If both agree and an initial reading supports the digits and decimal position, an optional **Use** button appears. Check the original row, sign and decimal before using it. The field stays blank until you choose or enter a value. Multiple-date and ambiguous columns are excluded. Check percentage and absolute counts separately. The reader can miss results or associate numbers with the wrong row, especially in dense tables. Highlighted uncertainty is only a hint. Never infer missing units or treat a blank as zero. Correct or remove rows, add missed results and tick each verification box. If the original is incomplete or unclear, cancel and request a complete copy. This feature has been tested with synthetic reports only.

If a patient has multiple lab reports on one visit date, including across different MSS numbers, check the collection times and use **Move earlier** or **Move later**. **Confirm order** saves the sequence and starts reviewing new reports. Cancel leaves the reports attached and the sequence unconfirmed. Use **Confirm report order** or **Change report order** in the history to return. Numbers refer to whole reports, independent of MSS numbers and upload filenames.

**Save reviewed results** stores checked rows under the original document in the encrypted register. Corrections retain the previous values in the change log. These results do not change test orders, statistics or email attachments. The app does not interpret abnormal values. No OCR service or cloud upload is required. Existing OneDrive backups still apply.

The Windows ZIP includes the offline assets. For source builds, run `npm ci --ignore-scripts` followed by `python prepare_ocr.py` once to stage Tesseract.js, the English model, PDF.js and licence notices in `ocr/`. Keep that directory next to app.py. The Linux integration test `python smoke_labs.py` uses Chromium, Playwright, Pillow, DejaVu Sans and ReportLab with synthetic documents and mock encryption.

## Email selected documents to a manager

Open a patient with saved documents, choose **Email documents to manager**, verify the prefilled manager email address (dms.mia.somalia@mssteam.net) and tick the desired attachments across that patient's visits. No files are preselected. Upload a ROMIF under Patient details or select ROMIF under Add document on a saved visit. If the selected attachments omit a ROMIF, tick the acknowledgement to continue without one. Changing the selection clears the acknowledgement. The combined limit is 15 MB before email encoding. Mailbox limits can be lower.

**Open Outlook draft** uses classic Outlook for Windows and requires an approved PowerShell configuration, as with calendar integration. Verify the sending account, recipient, patient, attachments and any required organisational email encryption before sending manually in Outlook. The subject uses Medical Records - Patient Name - DD/MM/YYYY with the local date when the draft is created. Both subject and filenames identify the patient and may appear in message notifications. Outlook's Confidential flag does not encrypt email. Practice and mobile previews never email files.

The app creates temporary decrypted files inside the current user's local application data directory, attaches copies to a saved Outlook draft and cleans up the temporary directory on normal return. An interruption may leave temporary files. The Outlook draft, synchronised mailbox copies and downloads are outside register protection. Check Drafts if Outlook does not appear before trying again.

## Hourly OneDrive backups

Before using the main register, check that the Windows profile is connected to an approved OneDrive account. With one detected account the app uses it automatically. With several, open **Backup alert** and choose the correct folder. The selected path is remembered in local backup-state.sqlite. If it disappears the app reports an error instead of silently switching accounts. Practice data is excluded.

* With the main register running, the service checks every minute and saves one snapshot per UTC clock hour starting after the first save. It retries failed copies. Multiple windows share the schedule. The first copy can occur partway through an hour.
* For hourly backups while the app is closed, extract the package to a permanent local folder and run **Enable hourly backups.cmd** once from the same Windows account. This registers or updates the current user's MSS Register Hourly Backup task in Task Scheduler. Re-run after moving the app. Check the task's last result and disable it there if needed. The PC must be awake and the same Windows user signed in. Missed hours cannot be reconstructed.
* Open **Backups** in the header to check the destination, last local backup time and filename, or use **Back up now**. Files appear in **OneDrive → MSS Register Backups** with UTC timestamps. Only saved changes are included. SQLite creates each snapshot from the encrypted database and checks integrity before the final rename. Check OneDrive sync separately. Copies are retained until manually removed. Monitor disk space and apply your approved retention policy.

## Emergency recovery

Managers and administrators see **Backup alert** if the last scheduled copy failed, the latest copy is missing or it is over 90 minutes old. Confirm both the local timestamp and OneDrive sync. SQLite checks file structure when making the copy. The recovery tool also verifies that it can read the clinical data and that active attachments are present. An append-only database rule blocks ordinary update and delete operations on the audit. It cannot protect against someone who controls the Windows profile or database schema.

1. **Prepare before a failure.** On the clinic PC, close all register windows and run **Register recovery.cmd**. Choose 1, enter your Admin PIN, choose an approved secure folder and use a unique long passphrase of at least 16 characters. Store the passphrase separately in an approved password vault. A portable .mss file is a manual, encrypted point-in-time copy, separate from hourly Windows-bound backups. Refresh it regularly and test on an isolated approved Windows profile. Neither the app nor OneDrive can recover a forgotten passphrase.
2. **Stage a trusted backup.** Close the app and stop the network host. Pause the scheduled task and allow the service to exit. Preserve the original register folder before making any changes. On the original Windows profile, choose 2 with a fully downloaded .sqlite backup. On a replacement PC use the portable .mss file and its passphrase before launching the app for the first time. The tool asks for the current Admin PIN when a live register exists. It creates a separate Recovered folder under %LOCALAPPDATA%\MSS Patient Register and leaves the live database untouched.
3. **Switch only with IT oversight.** Keep the previous database, journal, WAL and SHM files together in a separate protected folder. With all register processes stopped, copy the staged register.sqlite to the local register folder. Never operate directly on OneDrive. Use Start Register first. Check accounts, audit, patient totals, recent visits, documents and MSS numbering. Reconcile any later visits with staff before issuing numbers. Check Outlook and any outstanding email jobs before retrying. Recovered queued and in-progress medication emails require review. Recheck any disabled users and reset PINs as necessary.
4. **Resume service.** If checks fail, stop the app and restore the preserved local folder. Otherwise configure the approved OneDrive location, run a new backup and re-enable the task. Pair the manager PC again on a replacement clinic PC. Validate both directions of synchronisation before resuming normal use.

## Privacy and limits

Clinic staff share one Windows profile. PINs control access within the app. Anyone who controls that Windows profile or the program files may bypass the controls or change the history. The audit is not tamper-proof. Protect the computers, backups and software with your IT team. The Edge app window uses a local loopback service with a launch token and an individual session. The open app sends a keepalive every four minutes. The local launcher (except the clinic host) shuts down after about 20 minutes without requests, for example after closing the window.

Windows DPAPI protects the SQLite payload under the current Windows profile. The files are in %LOCALAPPDATA%\MSS Patient Register (register.sqlite and practice.sqlite). That protection does not extend to the original workbook, browser profile, temporary files or other programs running as the same user. Keep the live database out of synced and shared folders. Loss of the Windows profile can make records unrecoverable.

Use synthetic data until Windows operation, privacy controls, identity reconciliation, access roles, backups and restore have been validated by your organisation. Separate standalone databases do not share numbering. There is no certified audit trail or clinical decision support. No automated upload to GitHub. Never commit patient files.

## Source and verification

The package includes the application source. The runtime is CPython 3.13.12 Windows embeddable x64 with the parent directory added to python313._pth, plus pyxlsb 1.0.10 with its licence files. Run python -m unittest for numbering and file tests. smoke.py uses Playwright and Linux Chromium with a temporary synthetic database and a mock encryption function. It does not test Windows DPAPI.

The network pilot bundles cryptography, cffi and pycparser in the Windows runtime. For source tests install cryptography and run python -m unittest plus python smoke_network.py on a machine with loopback networking. The TLS tests use temporary keys, two browser sessions and mock Windows encryption.
