
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$files = @{}

function Replace-Text($path, $old, $new) {
    $full = Join-Path $root $path

    if (-not $files.ContainsKey($full)) {
        $files[$full] = [IO.File]::ReadAllText($full).Replace("`r`n", "`n")
    }

    $old = $old.Replace("`r`n", "`n")
    $new = $new.Replace("`r`n", "`n")

    if (-not $files[$full].Contains($old)) {
        throw "Expected code not found: $path`n$old"
    }

    $files[$full] = $files[$full].Replace($old, $new)
}

# ==================================================
# 1. Rule-based diagnosis
# ==================================================

$p = Join-Path $root 'src\data\overviewGuidance.ts'

$files[$p] = @'
import type { PointId } from '../domain/types'
import type {
  SensorConfig,
  SensorSignal,
} from '../services/sensorRepository'

import { sensorRepository } from '../services/sensorRepository'
import {
  extractSignalFeatures,
  signalWindow,
} from '../domain/signal'

export const DIAGNOSIS_WINDOW_SECONDS = 30

type DiagnosisSignal = Pick<
  SensorSignal,
  'config' | 'readings'
>

type SensorEvaluation = {
  label: string
  sensorId: SensorConfig['id']
  outside: boolean
  missing: boolean
  evidence: string
}

type Guidance = {
  evidence: string[]
  action: string
  summary: string
}

// Illustrative inspection rules.
// These rules identify inspection candidates,
// not confirmed fault causes.

const inspectionRules: Record<
  PointId,
  Partial<Record<SensorConfig['id'], string>>
> = {
  blade: {
    vibration: '커팅날 마모 및 체결 상태 확인',
    current: '절삭 부하 및 전류 상태 확인',
  },

  hydraulic: {
    pressure: '유압 오일 및 누유 확인',
    displacement: '프레스 구동 및 변위 확인',
    vibration: '프레스 체결 및 진동 상태 확인',
  },

  motor: {
    vibration: '베어링 및 회전체 정렬 확인',
    current: '모터 부하 및 전류 확인',
  },

  feed: {
    position: '이송 가이드 및 위치 센서 확인',
    displacement: '이송 기구의 간섭 및 유격 확인',
    plc: '이송 사이클 및 제어 신호 확인',
  },
}

// Calculate features and compare against
// the existing sensor-specific thresholds.

export function evaluateSensor(
  signal: DiagnosisSignal,
): SensorEvaluation {
  const { config, readings } = signal

  const features = readings.every(
    (reading) => Number.isFinite(reading.value),
  )
    ? extractSignalFeatures(readings)
    : null

  const comparisons = config.rules
    .filter(
      (rule) =>
        rule.min !== undefined ||
        rule.max !== undefined,
    )
    .map((rule) => {
      const value = features?.[rule.key]

      const missing =
        value === undefined ||
        value === null ||
        !Number.isFinite(value)

      const outside =
        !missing &&
        (
          (rule.min !== undefined &&
            value < rule.min) ||
          (rule.max !== undefined &&
            value > rule.max)
        )

      return {
        rule,
        value,
        missing,
        outside,
      }
    })

  const failed = comparisons.filter(
    (item) => item.outside,
  )

  const unavailable = comparisons.filter(
    (item) => item.missing,
  )

  const outside = failed.length > 0

  const missing =
    unavailable.length > 0 ||
    comparisons.length === 0

  const details: string[] = []

  if (outside) {
    const values = failed.map(({ rule, value }) => {
      const unit = rule.unit
        ? ` ${rule.unit}`
        : ''

      return (
        `${rule.label} ${value!.toFixed(2)}${unit}` +
        ` (기준 ${rule.reference}${unit})`
      )
    })

    details.push(
      `기준 밖 - ${values.join(' / ')}`,
    )
  } else if (!missing) {
    const first = comparisons[0]
    const unit = first.rule.unit
      ? ` ${first.rule.unit}`
      : ''

    details.push(
      `기준 이내 - ${first.rule.label} ` +
      `${first.value!.toFixed(2)}${unit}` +
      (comparisons.length > 1 ? ' 등' : ''),
    )
  }

  if (missing) {
    details.push(
      unavailable.length
        ? `${unavailable
            .map((item) => item.rule.label)
            .join(', ')} 계산 불가`
        : '비교 기준 없음',
    )
  }

  return {
    label: config.label,
    sensorId: config.id,
    outside,
    missing,
    evidence:
      `${config.label}: ${details.join(' / ')}`,
  }
}

// Generate inspection guidance from
// the evaluated sensor features.

export function buildGuidance(
  pointId: PointId,
  signals: readonly DiagnosisSignal[],
): Guidance {
  const evaluations = signals.map(evaluateSensor)

  const abnormal = evaluations.filter(
    (item) => item.outside,
  )

  const missing =
    evaluations.length === 0 ||
    evaluations.some((item) => item.missing)

  const actions = abnormal.map(
    (item) =>
      inspectionRules[pointId][item.sensorId] ??
      `${item.label} 센서 및 관련 설비 점검`,
  )

  if (missing) {
    actions.push('센서 데이터 및 비교 기준 확인')
  }

  if (actions.length === 0) {
    actions.push('정기 점검 유지')
  }

  const summary = abnormal.length
    ? `${abnormal
        .map((item) => item.label)
        .join('·')} 특징값 기준 밖`
    : missing
      ? '특징값 확인 필요'
      : '특징값 기준 이내'

  return {
    evidence: evaluations.length
      ? evaluations.map((item) => item.evidence)
      : ['센서 데이터 없음'],

    action: [...new Set(actions)].join(' / '),

    summary,
  }
}

// Use the last 30 seconds of each illustrative
// sensor recording for the current diagnosis.
// Independent of historical signal playback.

export function getOverviewGuidance(
  pointId: PointId,
): Guidance {
  const signals = sensorRepository
    .getSensors(pointId)
    .map((config) => {
      const signal = sensorRepository.getSignal(
        pointId,
        config.id,
      )

      return {
        config,
        readings: signalWindow(
          signal.readings,
          signal.duration,
          DIAGNOSIS_WINDOW_SECONDS,
          config.sampleRate,
        ),
      }
    })

  return buildGuidance(pointId, signals)
}

// The current prototype uses fixed demo recordings.

export const overviewGuidance: Record<
  PointId,
  Guidance
> = {
  blade: getOverviewGuidance('blade'),
  hydraulic: getOverviewGuidance('hydraulic'),
  motor: getOverviewGuidance('motor'),
  feed: getOverviewGuidance('feed'),
}
'@

# ==================================================
# 2. Overview UI
# ==================================================

$p = 'src\pages\OverviewPage.tsx'

Replace-Text $p `
'<dt>판단 근거</dt>' `
'<dt>판단 근거 (최근 30초)</dt>'

Replace-Text $p `
'<dt>권장 조치</dt>' `
'<dt>권장 점검</dt>'

Replace-Text $p `
"title={item.summary}>{item.summary.split(' · ')[0]}" `
"title={overviewGuidance[item.id].summary}>{overviewGuidance[item.id].summary}"

Replace-Text $p `
'HI와 판단 근거는 가상 데이터 기준이며, 실제 진단 알고리즘은 연동되지 않았습니다.' `
'판단 근거는 예시 원신호의 최근 30초와 임계값을 비교한 결과입니다. HI는 별도의 가상 데이터입니다.'

# Remove the duplicated chart legend.

Replace-Text $p `
'<span>점선: 상태 경계</span>' `
'<span>점선: 상태 경계</span>'

$full = Join-Path $root $p

$legendPattern = '<span>점선: 상태 경계</span>\s*<span style='

if ($files[$full] -match $legendPattern) {
    $files[$full] = $files[$full] -replace `
        $legendPattern, '<span style='
}

# ==================================================
# 3. Diagnosis UI
# ==================================================

$p = 'src\pages\DiagnosisPage.tsx'

Replace-Text $p `
"import { checkItems } from '../data/checkItems'" `
''

Replace-Text $p `
'<dt>판단 근거</dt>' `
'<dt>판단 근거 (최근 30초)</dt>'

Replace-Text $p `
'<dd>{checkItems[point.id].map((item) => <p key={item}>{item}</p>)}</dd>' `
'<dd>{overviewGuidance[point.id].action}</dd>'

Replace-Text $p `
'<p>{point.summary}</p>' `
'<p>{overviewGuidance[point.id].summary}</p>'

Replace-Text $p `
'재생·점검 입력은 현재 HI를 바꾸지 않으며 실제 모델과 연결되지 않았습니다.' `
'판단 근거는 원신호의 마지막 30초 기준입니다. 재생·점검 입력과 별개이며 실제 모델과 연결되지 않았습니다.'

# ==================================================
# 4. Update existing UI tests
# ==================================================

$p = 'tests\overview.test.tsx'

Replace-Text $p `
"expect(detail.textContent).toContain('진동 RMS·모터 전류는 예시 정상 범위')" `
@'
expect(detail.textContent).toContain('진동: 기준 이내')
    expect(detail.textContent).toContain('전류: 기준 이내')
    expect(detail.textContent).toContain('정기 점검 유지')
'@

Replace-Text $p `
"expect(detail.textContent).toContain('압력 변동 폭이 예시 기준보다 높음')" `
@'
expect(detail.textContent).toContain('압력: 기준 밖')
    expect(detail.textContent).toContain('압력 변동 폭')
    expect(detail.textContent).toContain('유압 오일 및 누유 확인')
'@

# ==================================================
# 5. Add rule-based diagnosis tests
# ==================================================

$p = Join-Path $root 'tests\ruleGuidance.spec.ts'

$files[$p] = @'
import { expect, it } from 'vitest'

import type {
  SensorConfig,
} from '../src/services/sensorRepository'

import {
  buildGuidance,
  evaluateSensor,
  getOverviewGuidance,
} from '../src/data/overviewGuidance'

const vibration: SensorConfig = {
  id: 'vibration',
  label: '진동',
  unit: 'mm/s',
  sampleRate: 200,

  rules: [
    {
      key: 'rms',
      label: 'RMS',
      unit: 'mm/s',
      max: 2.5,
      reference: '2.50 이하',
    },
  ],
}

const current: SensorConfig = {
  id: 'current',
  label: '전류',
  unit: 'A',
  sampleRate: 100,

  rules: [
    {
      key: 'mean',
      label: '평균 전류',
      unit: 'A',
      min: 5,
      max: 9,
      reference: '5.00~9.00',
    },
  ],
}

function signal(
  config: SensorConfig,
  values: number[],
) {
  return {
    config,
    readings: values.map((value, timestamp) => ({
      timestamp,
      value,
    })),
  }
}

it('임계값 이내와 초과를 구분한다', () => {
  const normal = evaluateSensor(
    signal(vibration, [-2, 2]),
  )

  const abnormal = evaluateSensor(
    signal(vibration, [-3, 3]),
  )

  expect(normal.outside).toBe(false)
  expect(abnormal.outside).toBe(true)

  expect(abnormal.evidence).toContain('3.00')
  expect(abnormal.evidence).toContain('2.50')
})

it('임계값과 정확히 같으면 기준 이내이다', () => {
  const result = evaluateSensor(
    signal(vibration, [-2.5, 2.5]),
  )

  expect(result.outside).toBe(false)
  expect(result.missing).toBe(false)
})

it('진동 기준 초과 시 커팅날 점검을 제안한다', () => {
  const result = buildGuidance('blade', [
    signal(vibration, [-3, 3]),
    signal(current, [8, 8]),
  ])

  expect(result.action).toBe(
    '커팅날 마모 및 체결 상태 확인',
  )
})

it('센서 특징값 변화에 따라 권장 점검이 달라진다', () => {
  const result = buildGuidance('blade', [
    signal(vibration, [-1, 1]),
    signal(current, [10, 10]),
  ])

  expect(result.action).toBe(
    '절삭 부하 및 전류 상태 확인',
  )
})

it('여러 센서 이상에 해당하는 점검을 함께 제시한다', () => {
  const result = buildGuidance('blade', [
    signal(vibration, [-3, 3]),
    signal(current, [10, 10]),
  ])

  expect(result.action).toContain(
    '커팅날 마모 및 체결 상태 확인',
  )

  expect(result.action).toContain(
    '절삭 부하 및 전류 상태 확인',
  )
})

it('모든 비교 기준 충족 시 정기 점검을 유지한다', () => {
  const result = buildGuidance('blade', [
    signal(vibration, [-1, 1]),
    signal(current, [8, 8]),
  ])

  expect(result.action).toBe('정기 점검 유지')
  expect(result.summary).toBe('특징값 기준 이내')
})

it('계산 불가 데이터를 정상으로 처리하지 않는다', () => {
  const result = buildGuidance('blade', [
    signal(vibration, [1]),
    signal(current, [8, 8]),
  ])

  expect(result.action).toContain(
    '센서 데이터 및 비교 기준 확인',
  )

  expect(result.action).not.toBe('정기 점검 유지')

  expect(result.evidence.join(' ')).toContain(
    '계산 불가',
  )
})

it('실제 예시 원신호에서 지점별 점검을 생성한다', () => {
  const blade = getOverviewGuidance('blade')
  const hydraulic = getOverviewGuidance('hydraulic')
  const motor = getOverviewGuidance('motor')
  const feed = getOverviewGuidance('feed')

  expect(blade.action).toContain(
    '커팅날 마모 및 체결 상태 확인',
  )

  expect(hydraulic.action).toContain(
    '유압 오일 및 누유 확인',
  )

  expect(motor.action).toBe('정기 점검 유지')
  expect(feed.action).toBe('정기 점검 유지')
})
'@

# ==================================================
# 6. Save all changes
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
Write-Host 'Rule-based diagnosis update complete.' -ForegroundColor Green
