# Tests all three parts against a running server and prints PASS or FAIL.
# It creates its own city "Testabad" and permanently deletes it at the end,
# so no other city is changed.
#
#   powershell -ExecutionPolicy Bypass -File demo-test.ps1
param(
    [string]$BaseUrl = 'http://127.0.0.1:3100',
    [string]$EnvFile = "$PSScriptRoot\city-service\.env"
)

$ErrorActionPreference = 'Stop'
$key = (Select-String -Path $EnvFile -Pattern '^ADMIN_API_KEY=(.+)$').Matches[0].Groups[1].Value.Trim()
$admin = @{ 'X-API-Key' = $key }
$script:passed = 0
$script:failed = 0

function Send-Request($Method, $Path, $Body, $Headers = @{}) {
    $options = @{ Method = $Method; Uri = "$BaseUrl$Path"; Headers = $Headers; UseBasicParsing = $true }
    if ($null -ne $Body) {
        $options.Body = ($Body | ConvertTo-Json -Compress)
        $options.ContentType = 'application/json'
    }
    try {
        $response = Invoke-WebRequest @options
        $data = $null
        if ($response.Content) { $data = $response.Content | ConvertFrom-Json }
        return @{ Status = [int]$response.StatusCode; Data = $data }
    } catch {
        if (-not $_.Exception.Response) { throw "Cannot reach $BaseUrl. Is the server running?" }
        return @{ Status = [int]$_.Exception.Response.StatusCode; Data = $null }
    }
}

function Test-Step($Name, $Expected, $Actual) {
    if ("$Expected" -eq "$Actual") {
        $script:passed++
        Write-Host "  PASS  $Name  ->  $Actual" -ForegroundColor Green
    } else {
        $script:failed++
        Write-Host "  FAIL  $Name  ->  expected $Expected, got $Actual" -ForegroundColor Red
    }
}

$script:appearances = 0

# Searches for the test city and counts every time it appears in a response.
function Find-TestCity($Location = '') {
    $result = Send-Request GET "/suggestions?q=testab$Location"
    if ($result.Status -ne 200) { throw "GET /suggestions answered $($result.Status). Rebuild and restart the server." }
    $found = @($result.Data.suggestions | Where-Object { $_.name -like 'Testabad*' })
    $script:appearances += $found.Count
    return $found
}

Write-Host "`nPART 2 - before the city exists" -ForegroundColor Cyan
Test-Step 'search "testab" finds nothing' 0 @(Find-TestCity).Count

$city = @{ name = 'Testabad'; country = 'CA'; region = 'BC'; latitude = 49.3; longitude = -123.1; population = 20000 }

Write-Host "`nPART 1 - create, read, update" -ForegroundColor Cyan
Test-Step 'create without admin key is refused' 401 (Send-Request POST '/cities' $city).Status
$bad = $city.Clone(); $bad.latitude = 100
Test-Step 'create with latitude 100 is refused' 400 (Send-Request POST '/cities' $bad $admin).Status
$created = Send-Request POST '/cities' $city $admin
Test-Step 'create with admin key' 201 $created.Status
if ($created.Status -ne 201) { throw 'Could not create the test city.' }
$id = $created.Data.id
$path = "/cities/$id"

try {
    $read = Send-Request GET $path
    Test-Step "read city $id" 'Testabad 20000' "$($read.Data.name) $($read.Data.population)"
    $updated = Send-Request PATCH $path @{ population = 25000 } $admin
    Test-Step 'update population' 25000 $updated.Data.population

    Write-Host "`nPART 2 - suggestions" -ForegroundColor Cyan
    $plain = @(Find-TestCity)
    Test-Step 'new city is suggested at once' 'Testabad, BC, Canada' $plain[0].name
    Test-Step 'score is between 0 and 1' $true ($plain[0].score -ge 0 -and $plain[0].score -le 1)
    $near = @(Find-TestCity '&latitude=49.3&longitude=-123.1')
    $far = @(Find-TestCity '&latitude=25.76&longitude=-80.19')
    Write-Host "        score near the city: $($near[0].score), far away: $($far[0].score)"
    Test-Step 'nearby location gives a higher score' $true ($near[0].score -gt $far[0].score)

    $null = Send-Request PATCH $path @{ population = 5000 } $admin
    Test-Step 'population 5000 is not suggested' 0 @(Find-TestCity).Count
    $null = Send-Request PATCH $path @{ population = 5001 } $admin
    Test-Step 'population 5001 is suggested' 1 @(Find-TestCity).Count
    Test-Step 'latitude without longitude is refused' 400 (Send-Request GET '/suggestions?q=testab&latitude=49').Status

    Write-Host "`nPART 1 and 2 - soft delete and restore" -ForegroundColor Cyan
    Test-Step 'soft delete' 204 (Send-Request DELETE "${path}?soft=true" $null $admin).Status
    Test-Step 'hidden city cannot be read' 404 (Send-Request GET $path).Status
    Test-Step 'hidden city is not suggested' 0 @(Find-TestCity).Count
    $deleted = Send-Request GET '/cities/deleted?q=testab' $null $admin
    Test-Step 'it is in the deleted list' $true (@($deleted.Data.items | Where-Object { $_.id -eq $id }).Count -eq 1)
    Test-Step 'restore' 200 (Send-Request POST "$path/restore" $null $admin).Status
    Test-Step 'restored city is suggested again' 1 @(Find-TestCity).Count

    Write-Host "`nPART 3 - popularity" -ForegroundColor Cyan
    Start-Sleep -Seconds 2   # counts are saved about once a second
    $popular = Send-Request GET '/suggestions/popular?limit=100'
    $mine = $popular.Data.cities | Where-Object { $_.id -eq $id }
    Test-Step 'count equals the times it was suggested' $script:appearances $mine.count

    $before = $script:appearances
    1..20 | ForEach-Object { $null = Find-TestCity }
    Start-Sleep -Seconds 2
    $popular = Send-Request GET '/suggestions/popular?limit=100'
    $mine = $popular.Data.cities | Where-Object { $_.id -eq $id }
    Test-Step '20 more searches add exactly 20' ($before + 20) $mine.count
} finally {
    Write-Host "`nPART 1 - permanent delete" -ForegroundColor Cyan
    Test-Step 'permanent delete' 204 (Send-Request DELETE "${path}?soft=false" $null $admin).Status
}

Test-Step 'it cannot be restored' 404 (Send-Request POST "$path/restore" $null $admin).Status
Test-Step 'it is not suggested' 0 @(Find-TestCity).Count
$popular = Send-Request GET '/suggestions/popular?limit=100'
Test-Step 'its count is gone' 0 @($popular.Data.cities | Where-Object { $_.id -eq $id }).Count

$color = 'Green'
if ($script:failed -gt 0) { $color = 'Red' }
Write-Host "`nResult: $($script:passed) passed, $($script:failed) failed`n" -ForegroundColor $color
exit $script:failed
