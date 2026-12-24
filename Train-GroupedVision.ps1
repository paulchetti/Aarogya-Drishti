$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
docker build -f Dockerfile.audit -t aarogya-audit .
if ($LASTEXITCODE) { throw 'Audit base failed' }
docker build -f Dockerfile.vision -t aarogya-vision .
if ($LASTEXITCODE) { throw 'Vision build failed' }
New-Item -ItemType Directory -Path ml/artifacts/grouped-study -Force | Out-Null
function Invoke-VisionStudy {
    docker run --rm --network none --cpus 5 --memory 4g --mount "type=bind,source=$((Resolve-Path ml).Path),target=/ml,readonly" --mount "type=bind,source=$((Resolve-Path data/oral-screening/raw).Path),target=/raw,readonly" --mount "type=bind,source=$((Resolve-Path ml/artifacts/grouped-study).Path),target=/out" -w /ml aarogya-vision @args
    if ($LASTEXITCODE) { throw 'Vision study failed' }
}
Invoke-VisionStudy vision_cohort.py smart
Invoke-VisionStudy vision_cohort.py code /raw/public-v2/code-v1.zip
Invoke-VisionStudy train_grouped.py
Invoke-VisionStudy compare_real.py
Copy-Item ml/artifacts/grouped-study/development.json src/data/developmentAudit.json
Copy-Item ml/artifacts/grouped-study/report.json src/data/groupedAudit.json
