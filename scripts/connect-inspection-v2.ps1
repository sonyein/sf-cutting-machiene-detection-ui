
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot

$files = @{}

function Replace-Exact {
    param(
        [string]$Path,
        [string]$Old,
        [string]$New
    )

    $full = Join-Path $root $Path

    if (-not $files.ContainsKey($full)) {
        $files[$full] = [IO.File]::ReadAllText($full)
    }

    $content = $files[$full]

    if (-not $content.Contains($Old)) {
        throw "Expected code not found: $Path`n$Old"
    }

    $files[$full] = $content.Replace($Old, $New)
}

# App.tsx

Replace-Exact 'src\App.tsx' @'
import type { EquipmentSnapshot, InspectionRecord, PointId } from './domain/types'
'@ @'
import type { EquipmentSnapshot, PointId } from './domain/types'
import type { InspectionRecordV2 as InspectionRecord } from './domain/inspectionV2'
'@

Replace-Exact 'src\App.tsx' @'
import { inspectionRepository, INSPECTION_STORAGE_KEY } from './services/inspectionRepository'
'@ @'
import { demoInspectionRepository as inspectionRepository } from './services/demoInspectionRepository'
import { INSPECTION_STORAGE_KEY_V2 as INSPECTION_STORAGE_KEY } from './services/inspectionRepositoryV2'
'@

Replace-Exact 'src\App.tsx' @'
const [saved, setSaved] = useState<InspectionRecord | null>(null)
'@ @'
const [saved, setSaved] = useState<InspectionRecord | null>(null)
  const [editing, setEditing] = useState<InspectionRecord | null>(null)
'@

Replace-Exact 'src\App.tsx' @'
const navigateHistory = useCallback((id: PointId, record?: string) => { window.location.hash = `/history?point=${id}${record ? `&record=${encodeURIComponent(record)}` : ''}` }, [])
'@ @'
const navigateHistory = useCallback((id: PointId | null, record?: string) => {
    const params = new URLSearchParams()
    if (id) params.set('point', id)
    if (record) params.set('record', record)
    window.location.hash = `/history${params.size ? `?${params.toString()}` : ''}`
  }, [])
'@

Replace-Exact 'src\App.tsx' @'
const inspect = useCallback((id: PointId) => { setSaved(null); setInspectionPoint(id) }, [])
'@ @'
const inspect = useCallback((id: PointId) => {
    setSaved(null)
    setEditing(null)
    setInspectionPoint(id)
  }, [])
  const edit = useCallback((record: InspectionRecord) => {
    setSaved(null)
    setEditing(record)
    setInspectionPoint(record.pointId ?? 'blade')
  }, [])
  const closeInspection = useCallback(() => {
    setInspectionPoint(null)
    setEditing(null)
  }, [])
'@

Replace-Exact 'src\App.tsx' @'
const onSaved = useCallback((record: InspectionRecord) => { setInspectionPoint(null); setSaved(record) }, [])
'@ @'
const onSaved = useCallback((record: InspectionRecord) => {
    setInspectionPoint(null)
    setEditing(null)
    setSaved(record)
  }, [])
'@

Replace-Exact 'src\App.tsx' @'
onInspect={inspect} onDiagnosis={navigatePoint}
'@ @'
onInspect={inspect} onDiagnosis={navigatePoint} onEdit={edit}
'@

Replace-Exact 'src\App.tsx' @'
initialPoint={inspectionPoint} onClose={() => setInspectionPoint(null)} onSaved={onSaved}
'@ @'
initialPoint={inspectionPoint} record={editing ?? undefined} onClose={closeInspection} onSaved={onSaved} onDeleted={closeInspection}
'@

# OverviewPage.tsx

Replace-Exact 'src\pages\OverviewPage.tsx' @'
import type { EquipmentSnapshot, InspectionRecord, PointId, TrendPeriod } from '../domain/types'
'@ @'
import type { EquipmentSnapshot, PointId, TrendPeriod } from '../domain/types'
import type { InspectionRecordV2 as InspectionRecord } from '../domain/inspectionV2'
'@

Replace-Exact 'src\pages\OverviewPage.tsx' @'
latest.source === 'mock' ? '예시 이력' : '사용자 입력'
'@ @'
latest.source === 'mock' ? '예시 이력' : latest.source === 'demo-pdf' || latest.source === 'pdf' ? 'PDF 등록' : '직접 입력'
'@

Replace-Exact 'src\pages\OverviewPage.tsx' @'
조치 후 HI · 기록값
'@ @'
가동 재개 후 HI
'@

Replace-Exact 'src\pages\OverviewPage.tsx' @'
latest.hiAfter === null ? '미입력'
'@ @'
latest.hiAfter === null ? '미수집'
'@

# DiagnosisPage.tsx

Replace-Exact 'src\pages\DiagnosisPage.tsx' @'
import type { DiagnosticPoint, InspectionRecord, PointId, TrendPeriod } from '../domain/types'
'@ @'
import type { DiagnosticPoint, PointId, TrendPeriod } from '../domain/types'
import type { InspectionRecordV2 as InspectionRecord } from '../domain/inspectionV2'
'@

Replace-Exact 'src\pages\DiagnosisPage.tsx' @'
latest.source === 'mock' ? '예시 이력' : '사용자 입력'
'@ @'
latest.source === 'mock' ? '예시 이력' : latest.source === 'demo-pdf' || latest.source === 'pdf' ? 'PDF 등록' : '직접 입력'
'@

# Write only after all replacements are validated

foreach ($path in $files.Keys) {
    [IO.File]::WriteAllText(
        $path,
        $files[$path],
        [Text.UTF8Encoding]::new($false)
    )

    Write-Host "Updated: $path" -ForegroundColor Green
}

Write-Host "Inspection V2 connected." -ForegroundColor Green
