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

  expect(normal.evidence.split('\n')).toEqual(['진동: 기준 이내', 'RMS 2.00 mm/s'])
  expect(abnormal.evidence.split('\n')).toEqual(['진동: 기준 밖', 'RMS 3.00 mm/s (기준 2.50 이하 mm/s)'])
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
  expect(result.evidence.map((item) => item.split('\n')[0])).toEqual(['진동: 기준 이내', '전류: 기준 이내'])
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

  const [status, ...features] = blade.evidence[0].split('\n')
  expect(status).toBe('진동: 기준 밖')
  expect(features.map((line) => line.split(' ')[0])).toEqual(['RMS', '첨도', '표준편차', '피크'])

  expect(blade.action).toContain(
    '커팅날 마모 및 체결 상태 확인',
  )

  expect(hydraulic.action).toContain(
    '유압 오일 및 누유 확인',
  )

  expect(motor.action).toBe('정기 점검 유지')
  expect(feed.action).toBe('정기 점검 유지')
})
