$ErrorActionPreference = 'Stop'
$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
$app = New-Object -ComObject Outlook.Application
$mail = $app.CreateItem(0)
$mail.BodyFormat = 1
$mail.Sensitivity = 3
$mail.Subject = 'Confidential documents for review'
$mail.Body = 'Please review the attached documents in confidence.'
$null = $mail.Recipients.Add($request.recipient)
foreach ($file in $request.paths) {
    $null = $mail.Attachments.Add([string]$file, 1)
}
if ($mail.Attachments.Count -ne $request.paths.Count -or $mail.Recipients.Count -ne 1) {
    throw 'Check the draft attachments and recipient'
}
$mail.Save()
$mail.Display($false)
