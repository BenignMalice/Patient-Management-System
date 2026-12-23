$ErrorActionPreference = 'Stop'
$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
$manager = 'dms.mia.somalia@mssteam.net'
if ($request.recipient -ne $manager) { throw 'Invalid manager address' }
$app = New-Object -ComObject Outlook.Application
$mail = $app.CreateItem(0)
$mail.BodyFormat = 1
$mail.Sensitivity = 3
$mail.Subject = [string]$request.subject
$mail.Body = [string]$request.body
$recipient = $mail.Recipients.Add($manager)
if (-not $recipient.Resolve()) { throw 'Manager address unresolved' }
$entry = $recipient.AddressEntry
$address = $entry.Address
if ($entry.Type -eq 'EX') { $address = $entry.GetExchangeUser().PrimarySmtpAddress }
if ($address -ne $manager -or $mail.Recipients.Count -ne 1 -or $mail.Attachments.Count -ne 0) {
    throw 'Unexpected recipient or attachment'
}
$mail.Send()
