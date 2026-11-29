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