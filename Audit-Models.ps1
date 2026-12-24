$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    docker build -q -f Dockerfile.audit -t aarogya-audit .
    if ($LASTEXITCODE) { throw 'Audit image build failed' }
    $mounts = @{
        'ml/check_alignment.py'='check.py'
        'ml/artifacts'='models'
        'aarogya-drishti-ai/oncology_dictionary.json'='dictionary.json'
        'data/oral-screening/processed/manifest.csv'='manifests/manifest.csv'
        'data/oral-screening/processed/attached-480-manifest.csv'='manifests/attached-480-manifest.csv'
        'Oral Cancer Photos'='Oral Cancer Photos'
    }
    $flags = foreach ($item in $mounts.GetEnumerator()) {
        '--mount'
        "type=bind,source=$((Resolve-Path -LiteralPath $item.Key).Path),target=/audit/$($item.Value),readonly"
    }
    $result = docker run --rm --network none --read-only --cpus 2 @flags aarogya-audit
    if ($LASTEXITCODE) { throw 'Audit failed. No report written.' }
    $json = $result -join "`n"
    $report = $json | ConvertFrom-Json
    if ($report.models.Count -ne 2) { throw 'Incomplete audit' }
    [IO.File]::WriteAllText("$PSScriptRoot/src/data/modelAudit.json", $json + "`n")
    $report.models | Select-Object manifest,rows,balanced,saved,changedSplit
} finally { Pop-Location }
