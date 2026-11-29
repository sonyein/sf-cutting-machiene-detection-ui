
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$files = @{}

function Get-ContentText($path) {
    $full = Join-Path $root $path

    if (-not $files.ContainsKey($full)) {
        $files[$full] = [IO.File]::ReadAllText($full).Replace("`r`n", "`n")
    }

    return $files[$full]
}

function Replace-Text($path, $old, $new) {
    $full = Join-Path $root $path
    $content = Get-ContentText $path

    $old = $old.Replace("`r`n", "`n")
    $new = $new.Replace("`r`n", "`n")

    if (-not $content.Contains($old)) {
        throw "Expected code not found: $path`n$old"
    }

    $files[$full] = $content.Replace($old, $new)
}

function Replace-Block($path, $start, $end, $new) {
    $full = Join-Path $root $path
    $content = Get-ContentText $path

    $start = $start.Replace("`r`n", "`n")
    $end = $end.Replace("`r`n", "`n")
    $new = $new.Replace("`r`n", "`n")

    $a = $content.IndexOf($start)

    if ($a -lt 0) {
        throw "Start not found: $path`n$start"
    }

    $b = $content.IndexOf($end, $a + $start.Length)

    if ($b -lt 0) {
        throw "End not found: $path`n$end"
    }

    $files[$full] = $content.Substring(0, $a) + $new.TrimEnd() + "`n" + $content.Substring($b)
}

# ==================================================
# 1. Shared test fixtures
# ==================================================

$fixturePath = Join-Path $root 'tests\inspectionFixtures.ts'

$files[$fixturePath] = @'
import {
  demoInspectionRepository as repository,
} from '../src/services/demoInspectionRepository'

import {
  getDemoImportItems,
} from '../src/data/demoScenario'

import type {
  InspectionImportItem,
} from '../src/domain/inspectionV2'

export async function seedPdfRecords() {
  return repository.saveBatch(
    getDemoImportItems('test-document').map((item) => ({
      draft: item.draft,
      origin: {
        source: 'demo-pdf',
        demoKey: item.origin.demoKey,
        originalText: item.origin.originalText,
      },
    })),
  )
}

export async function seedPaginationRecords() {
  const items: InspectionImportItem[] =
    Array.from({ length: 10 }, (_, index) => {
      const day = String(index + 1).padStart(2, '0')
      const date = `2026-11-${day}`

      return {
        draft: {
          inspectedOn: date,
          startedAt: `${date}T08:00`,
          endedAt: `${date}T08:20`,
          pointId: 'motor',
          assignee: '테스트 담당자',
          downtimeType: 'maintenance',
          cause: `페이지 이동 검증 ${index + 1}`,
          action: '점검',
          result: '',
          outcome: 'unknown',
        },
        origin: { source: 'user' },
      }
    })

  return repository.saveBatch(items)
}
'@

# ==================================================
# 2. Sensor and HI tests
# ==================================================

$p = 'tests\sensors.spec.ts'

Replace-Text $p `
"import { mockEquipment } from '../src/data/mockEquipment'" `
"import { demoEquipment as mockEquipment, SAMPLE_INTERVAL } from '../src/data/demoScenario'"

Replace-Text $p `
'기간별 HI 구간은 고정 시각·현재 HI와 일치하고 표시 예산을 지킨다' `
'기간별 HI 구간은 고정 시각·현재 HI 및 5분 시계열과 일치한다'

Replace-Text $p `
'expect(trend.length).toBeLessThanOrEqual(160)' `
@'
expect(trend.length).toBe(
      { '8h': 97, '24h': 289, '7d': 2000 }[period],
    )
    expect(trend.every((r, i) =>
      i === 0 ||
      (r.timestamp - trend[i - 1].timestamp) % SAMPLE_INTERVAL === 0
    )).toBe(true)
'@

Replace-Text $p '2026.10.13 09:30' '2026.11.29 09:30'
Replace-Text $p '2026.10.12 09:30' '2026.11.28 09:30'
Replace-Text $p '2026.10.06 09:30' '2026.11.22 09:30'

# ==================================================
# 3. Chart tests
# ==================================================

$p = 'tests\charts.test.tsx'

Replace-Text $p `
"import { mockEquipment } from '../src/data/mockEquipment'" `
"import { demoEquipment as mockEquipment, SAMPLE_INTERVAL } from '../src/data/demoScenario'"

Replace-Text $p `
"const readings = equipmentRepository.getHealthTrend('blade', period)" `
@'
const readings = equipmentRepository.getHealthTrend('blade', period)

    expect(plotted.data.datasets[0].data).toEqual(
      readings.map((r) => ({
        x: r.timestamp,
        y: r.value,
      })),
    )

    expect(plotted.data.datasets[0].spanGaps).toBe(
      SAMPLE_INTERVAL,
    )
'@

# ==================================================
# 4. Overview tests
# ==================================================

$p = 'tests\overview.test.tsx'

Replace-Text $p `
"import { inspectionRepository } from '../src/services/inspectionRepository'" `
"import { demoInspectionRepository as inspectionRepository } from '../src/services/demoInspectionRepository'"

Replace-Text $p `
"expect(detail.textContent).toContain('베어링 윤활')" `
"expect(detail.textContent).toContain('기록 없음')"

Replace-Text $p `
"expect(detail.textContent).toContain('유압 오일 보충')" `
"expect(detail.textContent).toContain('기록 없음')"

Replace-Text $p `
'2026.10.06 09:30–10.13 09:30 (KST)' `
'2026.11.22 09:30–11.29 09:30 (KST)'

# ==================================================
# 5. Workflow tests
# ==================================================

$p = 'tests\workflow.test.tsx'

Replace-Text $p `
"import { inspectionRepository, INSPECTION_STORAGE_KEY } from '../src/services/inspectionRepository'" `
@'
import { demoInspectionRepository as inspectionRepository } from '../src/services/demoInspectionRepository'
import { INSPECTION_STORAGE_KEY_V2 as INSPECTION_STORAGE_KEY } from '../src/services/inspectionRepositoryV2'
import { seedPdfRecords, seedPaginationRecords } from './inspectionFixtures'
'@

Replace-Block $p `
"  it('입력 검증 후 저장하고 이력 및 새로 렌더링한 화면에서 기록을 찾는다'" `
"  it('날짜·지점 필터와 빈 결과, 잘못된 기간, 페이지 이동이 동작한다'" `
@'
  it('필수 항목 검증 후 저장하고 HI 및 이력을 유지한다', async () => {
    await route('/diagnosis/blade')

    await act(async () => {
      button('점검 결과 입력').click()
    })

    expect(
      container.querySelector(
        'dialog [role="tab"][aria-selected="true"]',
      )?.textContent,
    ).toBe('PDF 자동 입력')

    await act(async () => {
      button('직접 입력').click()
    })

    await act(async () => {
      button('기록 저장').click()
    })

    expect(
      container.querySelector('#message-startedAt')?.textContent,
    ).toContain('시작 시각')

    expect(
      container.querySelector('#message-assignee')?.textContent,
    ).toContain('담당자')

    expect(document.activeElement?.id).toBe(
      'inspection-startedAt',
    )

    expect(
      window.localStorage.getItem(INSPECTION_STORAGE_KEY),
    ).toBeNull()

    await change('#inspection-inspectedOn', '2026-11-27')
    await change('#inspection-startedAt', '08:30')
    await change('#inspection-endedAt', '09:00')
    await change('#inspection-assignee', '이민수')
    await change('#inspection-downtimeType', 'fault')
    await change('#inspection-cause', '커팅날 마모 재확인')
    await change('#inspection-action', '커팅날 교체 및 체결 확인')

    await act(async () => {
      container.querySelector<HTMLTextAreaElement>(
        '#inspection-action',
      )!.focus()
    })

    await change(
      '#inspection-action',
      '커팅날 교체 및 체결 확인 완료',
    )

    expect(document.activeElement?.id).toBe(
      'inspection-action',
    )

    await change('#inspection-result', '진동 감소 확인')

    await act(async () => {
      button('기록 저장').click()
    })

    expect(container.querySelector('dialog')).toBeNull()

    expect(container.textContent).toContain(
      '점검 기록을 이 브라우저에 저장했습니다.',
    )

    const stored = JSON.parse(
      window.localStorage.getItem(
        INSPECTION_STORAGE_KEY,
      )!,
    )

    expect(stored.records).toHaveLength(3)

    const saved = stored.records.find(
      (record: { assignee: string }) =>
        record.assignee === '이민수',
    )

    expect(saved.hiBefore).toBe(0.78)
    expect(saved.hiAfter).toBe(0.23)

    await act(async () => {
      button('저장 이력 보기').click()
      await new Promise(
        (resolve) => setTimeout(resolve, 0),
      )
    })

    expect(
      container.querySelector('h1')?.textContent,
    ).toBe('점검 이력')

    const detail = container.querySelector(
      '[aria-label="점검 상세 정보"]',
    )!

    expect(detail.textContent).toContain('이민수')
    expect(detail.textContent).toContain('비가동 직전 HI')
    expect(detail.textContent).toContain('0.78')
    expect(detail.textContent).toContain('0.23')

    await act(async () => {
      root.unmount()
      inspectionRepository.refresh()
      root = createRoot(container)
      root.render(<App />)
    })

    expect(container.textContent).toContain(
      '커팅날 마모 재확인',
    )

    await route('/')

    expect(
      container.querySelector(
        '[aria-live="polite"]',
      )?.textContent,
    ).toContain('커팅날 교체 및 체결 확인 완료')
  })

'@

Replace-Block $p `
"  it('날짜·지점 필터와 빈 결과, 잘못된 기간, 페이지 이동이 동작한다'" `
"  it('유사 사례와 조치 가이드의 근거 기록을 실제로 선택한다'" `
@'
  it('날짜·지점 필터와 빈 결과, 잘못된 기간, 페이지 이동이 동작한다', async () => {
    await route('/history')

    expect(container.textContent).toContain(
      '1–2 / 2건',
    )

    await act(async () => {
      await seedPaginationRecords()
    })

    expect(container.textContent).toContain(
      '1–8 / 12건',
    )

    await act(async () => {
      button('다음').click()
    })

    expect(container.textContent).toContain(
      '9–12 / 12건',
    )

    await change(
      '[aria-label="이력 진단 지점 필터"]',
      'blade',
    )

    await change(
      '[aria-label="이력 시작일"]',
      '2026-11-15',
    )

    await change(
      '[aria-label="이력 종료일"]',
      '2026-11-20',
    )

    expect(container.textContent).toContain(
      '1–2 / 2건',
    )

    await change(
      '[aria-label="이력 시작일"]',
      '2026-11-21',
    )

    expect(container.textContent).toContain(
      '시작일은 종료일보다 늦을 수 없습니다.',
    )

    await change(
      '[aria-label="이력 종료일"]',
      '2026-11-29',
    )

    expect(container.textContent).toContain(
      '조건에 맞는 점검 기록이 없습니다.',
    )

    await act(async () => {
      button('초기화').click()
    })

    expect(container.textContent).toContain(
      '1–8 / 12건',
    )
  })

'@

Replace-Block $p `
"  it('유사 사례와 조치 가이드의 근거 기록을 실제로 선택한다'" `
"  it('이력 탭의 방향키 탐색과 목록·필터 변경 시 상세 기록 초기화가 동작한다'" `
@'
  it('이전 날짜 유사 사례와 조치 근거 기록을 실제로 선택한다', async () => {
    await act(async () => {
      await seedPdfRecords()
    })

    const latest =
      inspectionRepository.getSnapshot().records.find(
        (record) =>
          record.demoKey === 'demo-pdf-03',
      )!

    await route(
      `/history?point=blade&record=${latest.id}`,
    )

    const detail = container.querySelector(
      '[aria-label="점검 상세 정보"]',
    )!

    expect(
      container.querySelector(
        '#history-tab-details',
      )?.getAttribute('aria-selected'),
    ).toBe('true')

    expect(
      container.querySelectorAll('[role="tabpanel"]'),
    ).toHaveLength(1)

    await act(async () => {
      button('유사 사례').click()
    })

    expect(detail.textContent).toContain(
      '일치 키워드: 마모, 진동',
    )

    expect(detail.textContent).toContain(
      'HI 0.82 → 0.25',
    )

    expect(detail.textContent).toContain(
      'HI 0.71 → 0.32',
    )

    expect(
      detail.querySelectorAll('[role="tabpanel"] button'),
    ).toHaveLength(2)

    await act(async () => {
      button('조치 참고').click()
    })

    expect(detail.textContent).toContain(
      '커팅날 교체',
    )

    expect(detail.textContent).toContain(
      '커팅날 체결 상태 재조정',
    )

    const evidence = [
      ...detail.querySelectorAll('button'),
    ].find((item) =>
      item.textContent?.includes('2026-11-20'),
    )!

    await act(async () => {
      evidence.click()
    })

    expect(detail.textContent).toContain('11월 20일')

    expect(
      container.querySelector(
        '#history-tab-details',
      )?.getAttribute('aria-selected'),
    ).toBe('true')

    await act(async () => {
      button('유사 사례').click()
    })

    expect(
      detail.querySelectorAll('[role="tabpanel"] button'),
    ).toHaveLength(1)

    const related =
      detail.querySelector<HTMLButtonElement>(
        '[role="tabpanel"] button',
      )!

    await act(async () => {
      related.click()
    })

    expect(detail.textContent).toContain('11월 15일')

    await act(async () => {
      button('조치 참고').click()
    })

    expect(detail.textContent).toContain(
      '참고할 과거 완료 또는 개선 기록이 없습니다.',
    )
  })

'@

Replace-Text $p `
@'
it('이력 탭의 방향키 탐색과 목록·필터 변경 시 상세 기록 초기화가 동작한다', async () => {
    await route('/history')
'@ `
@'
it('이력 탭의 방향키 탐색과 목록·필터 변경 시 상세 기록 초기화가 동작한다', async () => {
    await act(async () => {
      await seedPdfRecords()
    })
    await route('/history')
'@

Replace-Text $p `
@'
await route('/diagnosis/motor'); await act(async () => { button('점검 결과 입력').click() })
'@ `
@'
await route('/diagnosis/motor')

    await act(async () => {
      button('점검 결과 입력').click()
    })

    await act(async () => {
      button('직접 입력').click()
    })

    await change(
      '#inspection-inspectedOn',
      '2026-11-27',
    )

    await change(
      '#inspection-startedAt',
      '08:00',
    )

    await change(
      '#inspection-assignee',
      '테스트 담당자',
    )
'@

Replace-Text $p `
'expect(inspectionRepository.getSnapshot().records).toHaveLength(12)' `
'expect(inspectionRepository.getSnapshot().records).toHaveLength(2)'

# ==================================================
# 6. Mobile tests
# ==================================================

$p = 'tests\mobile.test.tsx'

Replace-Text $p `
"import { inspectionRepository, INSPECTION_STORAGE_KEY } from '../src/services/inspectionRepository'" `
@'
import { demoInspectionRepository as inspectionRepository } from '../src/services/demoInspectionRepository'
import { INSPECTION_STORAGE_KEY_V2 as INSPECTION_STORAGE_KEY } from '../src/services/inspectionRepositoryV2'
import { seedPaginationRecords } from './inspectionFixtures'
'@

Replace-Text $p `
"await resize(viewport); await route('/history')" `
@'
await resize(viewport)

  await act(async () => {
    await seedPaginationRecords()
  })

  await route('/history')
'@

Replace-Text $p '2026-01-01' '2026-11-01'
Replace-Text $p '2026-10-13' '2026-11-20'

Replace-Text $p `
"expect(list.querySelector('tbody tr td:nth-child(3)')?.textContent).toContain('예시')" `
"expect(list.querySelector('tbody tr td:nth-child(3)')?.textContent).toContain('테스트 담당자')"

Replace-Block $p `
"it.each([390, 320])('%ipx 입력 저장→이력 이동→앱 재생성 후 긴 원인과 기록값을 유지한다'" `
"it.each([390, 320])('%ipx 네 상세 지점에서 센서 전환·재생·속도·탐색·구간 선택을 유지한다'" `
@'
it.each([390, 320])('%ipx 입력 저장→이력 이동→앱 재생성 후 긴 원인과 HI를 유지한다', async (viewport) => {
  await resize(viewport)

  await route('/diagnosis/blade')
  await click(button('점검 결과 입력'))
  await click(button('직접 입력'))

  const cause =
    '커팅날 마모 확인 및 현장 점검 '
      .repeat(12)
      .trim()

  await change(
    '#inspection-inspectedOn',
    '2026-11-27',
  )

  await change(
    '#inspection-startedAt',
    '08:30',
  )

  await change(
    '#inspection-endedAt',
    '09:00',
  )

  await change(
    '#inspection-assignee',
    '테스트 담당자',
  )

  await change(
    '#inspection-downtimeType',
    'fault',
  )

  await change(
    '#inspection-cause',
    cause,
  )

  await change(
    '#inspection-action',
    '커팅날 교체 및 체결 확인',
  )

  await change(
    '#inspection-result',
    '진동 감소 확인',
  )

  await click(button('기록 저장'))

  expect(
    container.querySelector('dialog'),
  ).toBeNull()

  await click(button('저장 이력 보기'))

  let detail = container.querySelector<HTMLElement>(
    '[aria-label="점검 상세 정보"]',
  )!

  expect(document.activeElement).toBe(detail)

  expect(detail.textContent).toContain(cause)

  expect(detail.textContent).toContain(
    '비가동 직전 HI',
  )

  expect(detail.textContent).toContain('0.78')
  expect(detail.textContent).toContain('0.23')

  expect(detail.textContent).toContain(
    '테스트 담당자',
  )

  expect(
    container.querySelector(
      'tbody tr td:nth-child(3)',
    )?.textContent,
  ).toContain('테스트 담당자')

  const raw = window.localStorage.getItem(
    INSPECTION_STORAGE_KEY,
  )!

  await act(async () => {
    root.unmount()
    inspectionRepository.refresh()
    root = createRoot(container)
    root.render(<App />)
  })

  detail = container.querySelector<HTMLElement>(
    '[aria-label="점검 상세 정보"]',
  )!

  expect(detail.textContent).toContain(cause)

  expect(detail.textContent).toContain(
    '진동 감소 확인',
  )

  expect(
    window.localStorage.getItem(
      INSPECTION_STORAGE_KEY,
    ),
  ).toBe(raw)

  expect(
    inspectionRepository.getSnapshot().records,
  ).toHaveLength(3)
})

'@

# ==================================================
# 7. Save files after all replacements are validated
# ==================================================

foreach ($path in $files.Keys) {
    [IO.File]::WriteAllText(
        $path,
        $files[$path],
        [Text.UTF8Encoding]::new($false)
    )

    Write-Host "Updated: $path" -ForegroundColor Green
}

Write-Host ''
Write-Host 'V2 test migration complete.' -ForegroundColor Green
