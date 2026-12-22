$ErrorActionPreference = 'Stop'
# Patient details arrive as JSON on standard input, never as command arguments.
$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
if ($request.id -notmatch '^[a-f0-9]{32}$') { throw 'Invalid visit' }
$app = New-Object -ComObject Outlook.Application
$calendar = $app.Session.GetDefaultFolder(9)
$store = $calendar.StoreID
if ($request.store -and $store -ne $request.store) { throw 'Calendar account changed' }
$field = 'MSSRegisterVisitId'
if (-not $calendar.UserDefinedProperties.Find($field)) {
    $null = $calendar.UserDefinedProperties.Add($field,1)
}
$items = $calendar.Items
$item = $items.Find("[$field] = '$($request.id)'")
if ($item -and ($item.MeetingStatus -ne 0 -or $item.Recipients.Count -ne 0)) {
    throw 'Appointment was converted to a meeting'
}
if ($null -eq $request.event) {
    if ($item) { $item.Delete() }
} else {
    $day = [DateTime]::ParseExact($request.event.date,'yyyy-MM-dd',[Globalization.CultureInfo]::InvariantCulture)
    if (-not $item) {
        $item = $items.Add(1)
        $property = $item.UserProperties.Add($field,1,$false)
        $property.Value = $request.id
    }
    $item.Subject = 'MSS follow-up'
    $item.Sensitivity = 2
    $item.Body = "Patient: $($request.event.name)`r`nMSS number: $($request.event.number)"
    $item.AllDayEvent = $true
    $item.Start = $day
    $item.End = $day.AddDays(1)
    $item.BusyStatus = 0
    $item.Save()
}
@{store=$store} | ConvertTo-Json -Compress
