# MSS Patient Register • Windows pilot

Extract the complete ZIP into a local folder on Windows 11 x64 with Microsoft Edge installed. Launch the appropriate command file. No administrator access, Python installation or Excel installation is needed. This is unsigned pilot software. Follow your organisation’s software approval process.

## Try it first

Open **Practice.cmd**. A practice banner should appear. Use fictional details only. Start with a new SLS dental visit dated 22 December 2026. In an empty practice register it should receive MSS20261222.01RD. Use Follow up the next day, then New problem on that day for DOS medical. Expect the original number for the follow-up and MSS20261223.01E for the new problem. Close and reopen Practice to confirm persistence. The practice database is separate and stays on the PC.

## Import on an approved test computer

1. Preserve an untouched copy of the workbook. Use a de-identified copy for testing. Open **Start Register.cmd**. Before creating a visit, choose **Import Excel** and select the trusted original-format XLSB. Preview visits, check counts, then confirm. Full import is available only in an empty register. Loading lists alone can be repeated.
2. The importer supports the supplied December layout with the Sheet1 reference lists. It reads cached values without running macros. It combines columns B through D into the displayed MSS identifier. The source details under each visit keep the original cell values in A through Z, including unlabelled fields. Times may be Excel fractions there. The workbook remains the authoritative source for formatting, formulas and macros.
3. Review flagged records against the original. Flags include unusual dates, mismatched suffixes or dates and possible duplicate initial numbers. Flags remain as historical markers. Verify identities independently. Exact matching follow-ups with matching number, name, country, employer and employee field can share a file. Other records start separately. Search by name and use **Link another file** only after confirming identity. Linking keeps the open file's demographics and cannot be undone through the interface.
4. The hidden country and staff lists load from Sheet1. Select the visit type, choose tests or exams, and use semicolons to separate extra procedures. Enter times as HH:MM. For a returning person open their name, then choose **Follow up** on the appropriate visit or **New problem**. The first preserves the episode number. New problems share a daily sequence across companies. Issued numbers stay fixed on edits, including date and employer corrections.
5. Statistics use inclusive visit dates. Patient files are not verified unique people. Imported free text may combine items or use abbreviations. Reconcile procedure counts before reporting. A blank investigation field indicates no recorded procedure.

## Privacy and limits

Staff share one register under the same Windows profile on a single PC. There are no individual app accounts or staff access restrictions. The Edge app window uses a local loopback service with a session token. The register stays open during inactivity. Anyone at the unlocked PC can see and edit records. The manual Lock button clears the screen and discards unsaved changes. Close and relaunch to return. Lock Windows when leaving the PC. The open app sends a keepalive every four minutes. The service shuts down after about 20 minutes without requests, for example after closing the window.

Windows DPAPI protects the SQLite payload under the current Windows profile. The files are in %LOCALAPPDATA%\MSS Patient Register (register.sqlite and practice.sqlite). That protection does not extend to the original workbook, browser profile, temporary files or other programs running as the same user. Do not copy the database to another account, sync it, or put it on a shared drive. Loss of the Windows profile can make records unrecoverable.

Use synthetic data until Windows operation, privacy controls, identity reconciliation, access roles, backups and restore have been validated by your organisation. No shared numbering across computers, automatic backup, certified audit trail, production access controls or clinical decision support is provided. No automated upload to GitHub. Never commit patient files.

## Source and verification

The package includes the application source. The runtime is CPython 3.13.12 Windows embeddable x64 with the parent directory added to python313._pth, plus pyxlsb 1.0.10 with its licence files. Run python -m unittest for numbering and file tests. smoke.py uses Playwright and Linux Chromium with a temporary synthetic database and a mock encryption function. It does not test Windows DPAPI.
