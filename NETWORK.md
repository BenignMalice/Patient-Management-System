# MSS Patient Register | Two-PC pilot

Use the same Windows x64 release on both computers. Extract the entire ZIP locally. Keep patient files, keys and the live database out of shared folders. Test with fictional records in a separate Windows profile before enabling the live register. The Windows profile selected on the clinic PC determines which register is opened.

## Choose a mode

| Launch file | Where | Effect |
|---|---|---|
| Start Register.cmd | Clinic | Opens the local register. Starts no network listener. |
| Start clinic host.cmd | Clinic | Opens the same local register and enables the paired manager connection. Keep the host console running. |
| Connect manager.cmd | Manager | Prompts for the pairing passphrase, then asks for a personal PIN. |
| Practice.cmd | Either | Opens an independent local practice register. |

The manager must use **Connect manager.cmd** for shared work. Opening **Start Register.cmd** on another PC opens a separate local database. No automatic merging occurs between separate databases.

## Chelsea Village IT checklist

- Confirm both Windows 11 PCs can communicate directly over the MSS Wi-Fi. Request reserved private IPv4 addresses for both Wi-Fi adapters. Keep the correct date and time on both PCs.
- Permit TCP 8443 to the clinic PC's reserved address only from the manager PC's reserved address on the MSS network. Restrict Windows Firewall accordingly. Do not enable public access, router port forwarding or a general inbound Python exception.
- Check endpoint security, disk encryption, Windows profile access, approved backup storage and medical data handling procedures. The software does not change firewall or Wi-Fi settings.
- Both PCs need Microsoft Edge. Use classic Outlook where drafts are required. The clinic PC provides the shared calendar and OneDrive backup location.

## Pair once

1. On the clinic PC, open **Pair clinic.cmd** under the Windows profile that owns the register. Enter its reserved IP. The program displays a path to clinic.pem and a SHA-256 fingerprint. Leave the window open.
2. On the manager PC, open **Pair manager.cmd**. Enter its own reserved IP and create a unique passphrase of at least 15 characters. Keep it private. The window shows manager.pem and its fingerprint.
3. Exchange only the two public PEM files using an approved method. Never copy local.key, secret.bin, the whole pairing folder or the live database. Paste the path to the other PC's public PEM file into each window. If necessary, press Enter to finish later and run the same pairing command again.
4. Compare the entire fingerprint and IP shown for the other PC with that PC's own screen. Type MATCH only when they agree. Repeat on the other computer. These certificates are trusted only by the app.
5. On the clinic PC run **Start clinic host.cmd**. Minimise its console. On the manager PC run **Connect manager.cmd** and enter the passphrase. Confirm the mode displayed in each window.

## Daily use

The clinic host can stay running after the Edge window closes. The host requires the same Windows user to remain signed in and the clinic PC to stay awake. To reopen the local interface without starting a second listener, use Start Register.cmd. Its mode label describes that window. Closing the host console stops remote access. The clinic can continue locally even if Wi-Fi is down. To use standalone mode exclusively, close the host console as well as both app windows before opening Start Register.cmd.

For optional automatic launch, after testing have IT add a shortcut to Start clinic host.cmd in the clinic user's Windows startup folder (shell:startup). Use a delayed logon task if Wi-Fi is slow to connect. Remove that shortcut or disable that task to turn off automatic hosting. There is no system service running before sign-in. After moving the release folder, update any shortcuts and scheduled tasks.

Install this release on both PCs. Create the administrator on the clinic PC first, then create a Manager account under Staff access. Pairing controls device access. The personal PIN determines permissions on either desk. A Manager has full register access, including edits, imports, file linking, clinical documents, statistics, SITREPs and backup controls. Admin and Manager can both view activity and manage Staff access. Only Admin can manage Manager accounts. Changes to backup settings affect the clinic PC. Email drafts open for review on the initiating PC. Follow-up appointments use the clinic PC's configured Outlook calendar. Completed medication visits from either PC are automatically submitted to the manager by the clinic PC through its default classic Outlook account. After submission, edits to medication entries from either PC automatically send a numbered correction including the reason. Keep the host running and use an approved profile. SITREPs and document emails still open as drafts. See README.md for medication email status and recovery.

The app checks for changes every five seconds when running. The check time shows successful contact. While a dialog is open or a filter is in use, close the dialog or leave the filter to refresh. Independent changes can refresh around a visit form. If the same file has changed, the app leaves the draft visible and blocks a stale save. Review the differences before cancelling and reopening. The database checks the version on every write. If two saves overlap, one may need to be re-entered. Always check the saved MSS number.

If disconnected, the manager may still see a stale screen. Stop editing, reconnect, then check whether the last operation was saved before submitting it again. The manager has no offline write queue. To end access close both the manager app and its console. Lock Windows whenever stepping away. Stopping a connection cannot retract files already viewed or downloaded.

## Monthly activity

Choose **Statistics → Monthly comparison**. Select the baseline and comparison months. Change is the second value minus the first, with percentage change relative to the first month. A zero baseline displays a dash for the percentage. Filters such as company and country apply to both months. Counts cover saved visits for the selected calendar months. An unfinished month is partial. An empty month may indicate missing records. Medical includes trauma. Laboratory and radiology count visits with tests recorded. Follow-ups are included in totals. For a calendar year, rolling 12 months or selected months across years, open **Statistics → Yearly & custom**. The same filters apply to each month and its prior-year comparison.

## Revoke or renew

Pairing uses TLS 1.3, client and server certificate checks, exact certificate fingerprints and restricted IPv4 addresses. Certificates expire after one year. The clinic private-key password is protected by Windows DPAPI. The manager key is encrypted with the manager passphrase. Protect both Windows accounts and the pairing directories.

To revoke access, stop the host immediately and disable any automatic launch. With IT, move the clinic pairing directory under %LOCALAPPDATA%\MSS Patient Register\clinic to secure quarantine. For replacement, expiry, lost passphrase or a changed address, retire both pairing directories (clinic on the clinic PC, manager on the manager PC) and repeat pairing. Never remove the parent register folder. Keep the host stopped until the replacement is verified. For a database restore, stop every host, local app and backup job first.

## Before live use

Test a fictional visit in each direction, conflicting edits, concurrent numbering, attachment review, both Outlook workflows, disconnection and reconnection, rejection of unpaired devices, backup and restore. Review confidentiality and audit requirements with IT. This pilot authenticates a paired workstation and manager passphrase. The clinic host checks personal PINs and records activity for both desks. Use Switch staff at handover. See README.md for roles and limits. The activity history is not a certified audit trail.
