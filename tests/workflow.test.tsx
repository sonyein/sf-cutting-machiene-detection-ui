// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { demoInspectionRepository as inspectionRepository } from '../src/services/demoInspectionRepository'
import { INSPECTION_STORAGE_KEY_V2 as INSPECTION_STORAGE_KEY } from '../src/services/inspectionRepositoryV2'
import { seedPdfRecords, seedPaginationRecords } from './inspectionFixtures'
import { sensorRepository } from '../src/services/sensorRepository'
import { extractSignalFeatures, signalWindow } from '../src/domain/signal'

vi.mock('../src/components/HealthTrend', () => ({ default: ({ period, range }: { period?: string; range?: { start: number; end: number } }) => <div data-testid="hi-trend" data-period={period} data-start={range?.start} data-end={range?.end} /> }))
vi.mock('../src/components/SensorChart', () => ({ default: ({ signal, cursor, windowSeconds }: { signal: { config: { id: string } }; cursor: number; windowSeconds: number }) => <div data-testid="sensor-chart" data-sensor={signal.config.id} data-cursor={cursor} data-window={windowSeconds} /> }))

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  window.scrollTo = vi.fn()
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  await Promise.all([import('../src/pages/OverviewPage'), import('../src/pages/DiagnosisPage'), import('../src/pages/HistoryPage'), import('../src/components/InspectionModal')])
})
beforeEach(async () => {
  window.localStorage.clear(); inspectionRepository.refresh(); window.history.replaceState(null, '', '/')
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  await act(async () => { root.render(<App />) })
})
afterEach(async () => { await act(async () => { root.unmount() }); container.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
function button(text: string) { const found = [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === text); if (!found) throw new Error(`Missing button: ${text}`); return found }
async function route(path: string) { await act(async () => { window.location.hash = path; await new Promise((resolve) => setTimeout(resolve, 0)) }) }
async function change(selector: string, value: string) {
  await act(async () => {
    const element = container.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(selector)!
    if (!element) throw new Error(`Missing field: ${selector}`)
    const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

describe('상세 진단과 점검 이력 사용자 흐름', () => {
  it('4개 지점의 센서 탭과 특징값이 실제로 전환된다', async () => {
    const expected = { blade: ['vibration', 'current'], hydraulic: ['pressure', 'displacement', 'vibration'], motor: ['current', 'vibration'], feed: ['position', 'displacement', 'plc'] }
    for (const [point, sensors] of Object.entries(expected)) {
      await route(`/diagnosis/${point}`)
      expect(container.querySelectorAll('[role="tab"]')).toHaveLength(sensors.length)
      for (const id of sensors) {
        await act(async () => { container.querySelector<HTMLButtonElement>(`#sensor-tab-${id}`)!.click() })
        expect(container.querySelector('[data-testid="sensor-chart"]')?.getAttribute('data-sensor')).toBe(id)
        expect(container.querySelector(`#sensor-tab-${id}`)?.getAttribute('aria-selected')).toBe('true')
        expect(container.textContent).toContain('예시 비교 기준')
      }
    }
  })
  it('원신호 구간·탐색 위치·배속과 HI 기간을 변경한다', async () => {
    await route('/diagnosis/blade')
    await act(async () => { button('최근 10초').click() })
    expect(container.querySelector('[data-testid="sensor-chart"]')?.getAttribute('data-window')).toBe('10')
    await change('[aria-label="원신호 재생 위치"]', '45')
    expect(container.querySelector('[data-testid="sensor-chart"]')?.getAttribute('data-cursor')).toBe('45')
    expect(container.querySelector('output')?.textContent).toBe('00:45.0 / 02:00.0')
    await change('[aria-label="원신호 재생 속도"]', '2')
    expect(container.querySelector<HTMLSelectElement>('[aria-label="원신호 재생 속도"]')?.value).toBe('2')
    await act(async () => { button('처음으로').click(); button('7일').click() })
    expect(container.querySelector('output')?.textContent).toBe('00:00.0 / 02:00.0')
    expect(container.querySelector('[data-testid="hi-trend"]')?.getAttribute('data-period')).toBe('7d')
  })
  it('기록 끝에서 처음부터 재생하면 위치를 0으로 되돌린다', async () => {
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    await route('/diagnosis/blade')
    await act(async () => { button('처음부터 재생').click() })
    expect(container.querySelector('[data-testid="sensor-chart"]')?.getAttribute('data-cursor')).toBe('0')
    expect(button('일시정지')).toBeDefined()
    expect(container.textContent).toContain('그래프 시간축 00:00.0–00:30.0')
    expect(container.textContent).toContain('분석 구간 00:00.0–00:00.0')
    await act(async () => { button('일시정지').click() })
  })
  it('표시한 분석 구간·특징값·단위가 선택 센서의 재생된 표본과 일치한다', async () => {
    await route('/diagnosis/blade')
    await act(async () => { button('최근 10초').click() })
    await change('[aria-label="원신호 재생 위치"]', '5.2')
    const vibration = sensorRepository.getSignal('blade', 'vibration')
    const expected = extractSignalFeatures(signalWindow(vibration.readings, 5.2, 10, vibration.config.sampleRate))!
    const value = [...container.querySelectorAll('.data-table tbody tr')].find((row) => row.firstElementChild?.textContent === 'RMS')!
    expect(value.querySelector('strong')?.textContent).toBe(expected.rms.toFixed(2))
    expect(value.textContent).toContain('mm/s')
    expect(container.textContent).toContain('그래프 시간축 00:00.0–00:10.0')
    expect(container.textContent).toContain('분석 구간 00:00.0–00:05.2')
    expect(container.textContent).toContain('1,041개 표본')
    await act(async () => { button('전류').click() })
    const current = sensorRepository.getSignal('blade', 'current')
    const currentReadings = signalWindow(current.readings, 5.2, 10, current.config.sampleRate)
    const currentExpected = extractSignalFeatures(currentReadings)!
    const row = [...container.querySelectorAll('.data-table tbody tr')].find((item) => item.firstElementChild?.textContent === '평균 전류')!
    expect(row.querySelector('strong')?.textContent).toBe(currentExpected.mean.toFixed(2))
    expect(row.textContent).toContain('A')
    expect(container.querySelector('output')?.textContent).toBe('00:05.2 / 02:00.0')
    expect(container.textContent).toContain('분석 구간 00:00.0–00:05.2')
    expect(container.textContent).toContain(`${currentReadings.length}개 표본`)
    expect(container.textContent).toContain('판단 근거 (기록 마지막 30초)')
    await change('[aria-label="원신호 재생 위치"]', '0')
    expect(container.textContent).toContain('계산 불가')
    expect(container.textContent).toContain('현재 HI0.78')
  })
  it('필수 항목 검증 후 저장하고 HI 및 이력을 유지한다', async () => {
    await route('/diagnosis/blade')

    await act(async () => {
      button('점검 결과 입력').click()
    })

    expect(
      container.querySelector(
        'dialog [role="tab"][aria-selected="true"]',
      )?.textContent,
    ).toBe('직접 입력')

    await act(async () => {
      button('기록 저장').click()
    })

    expect(
      container.querySelector('#inspection-message-startedAt')?.textContent,
    ).toContain('시작 시각')

    expect(
      container.querySelector('#inspection-message-assignee')?.textContent,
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
    await change('#inspection-suspectedCause', '커팅날 체결 불량')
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
    expect(document.activeElement?.id).toBe('inspection-author')
    expect(container.querySelector('#inspection-author-error')?.textContent).toBe('확정자 이름을 입력하세요.')
    expect(window.localStorage.getItem(INSPECTION_STORAGE_KEY)).toBeNull()

    await change('#inspection-author', '점검 기록 확인자')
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
    expect(saved.confirmedBy).toBe('점검 기록 확인자')
    expect(saved.suspectedCause).toBe('커팅날 체결 불량')
    expect(saved.lastEditedBy).toBeUndefined()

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
    expect(detail.textContent).toContain('증상/이상 내용')
    expect(detail.textContent).toContain('추정 원인')
    expect(detail.textContent).toContain('점검 기록 확인자')
    expect(detail.querySelector('time')?.dateTime).toBe(saved.createdAt)

    await act(async () => { button('수정').click() })
    await change('#inspection-suspectedCause', '절삭부 체결 불량')
    await change('#inspection-author', '점검 기록 수정자')
    await act(async () => { button('변경사항 저장').click() })

    const updated = inspectionRepository.getSnapshot().records.find((record) => record.id === saved.id)!
    expect(updated.confirmedBy).toBe(saved.confirmedBy)
    expect(updated.createdAt).toBe(saved.createdAt)
    expect(updated.lastEditedBy).toBe('점검 기록 수정자')
    expect(updated.suspectedCause).toBe('절삭부 체결 불량')
    expect(detail.textContent).toContain('점검 기록 수정자')
    expect([...detail.querySelectorAll('time')].at(-1)?.dateTime).toBe(updated.updatedAt)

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
    expect(container.querySelector('[aria-label="점검 상세 정보"]')).toBeNull()

    await act(async () => {
      button('초기화').click()
    })

    expect(container.textContent).toContain(
      '1–8 / 12건',
    )
  })

  it('현재 진단을 보고 뒤로 가면 이력의 필터와 선택한 기록을 복원한다', async () => {
    const latest = inspectionRepository.getSnapshot().records[0]
    await route(`/history?point=blade&record=${latest.id}`)
    await change('[aria-label="이력 시작일"]', '2026-11-15')
    await change('[aria-label="이력 종료일"]', '2026-11-20')
    const earlierRecord = inspectionRepository.getSnapshot().records.find((item) => item.inspectedOn === '2026-11-15')!
    await act(async () => { container.querySelector<HTMLButtonElement>(`[data-record-id="${earlierRecord.id}"]`)!.click() })
    await act(async () => {
      button('현재 상세 진단 보기').click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(window.location.hash).toBe('#/diagnosis/blade')
    await act(async () => {
      await new Promise<void>((resolve) => {
        window.addEventListener('hashchange', () => resolve(), { once: true })
        window.history.back()
      })
    })
    expect(container.querySelector<HTMLInputElement>('[aria-label="이력 시작일"]')?.value).toBe('2026-11-15')
    expect(container.querySelector<HTMLInputElement>('[aria-label="이력 종료일"]')?.value).toBe('2026-11-20')
    expect(container.querySelector('[aria-label="점검 상세 정보"]')?.textContent).toContain('11월 15일')
  })

  it('PDF와 직접 입력의 초안을 유지하고 변경이 있을 때만 닫기 전에 확인한다', async () => {
    await route('/diagnosis/blade')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const click = async (target: HTMLButtonElement) => { await act(async () => { target.click() }) }
    const closeButton = () => container.querySelector<HTMLButtonElement>('[aria-label="입력 창 닫기"]')!

    await click(button('점검 결과 입력'))
    await click(closeButton())
    expect(confirm).not.toHaveBeenCalled()
    expect(container.querySelector('dialog')).toBeNull()

    await click(button('점검 결과 입력'))
    await change('#inspection-cause', '직접 입력 중인 증상')
    await change('#inspection-inspectedOn', '2026-11-30')
    expect(container.querySelector('#inspection-direct-panel [role="status"]')?.textContent).toContain('조회 기간을 벗어나면')
    await click(button('PDF 불러오기'))

    const sampleText = '%PDF-1.4\n'
    const sample = new File([sampleText], 'sample.pdf', { type: 'application/pdf' })
    Object.defineProperty(sample, 'arrayBuffer', { value: async () => new TextEncoder().encode(sampleText).buffer })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(sampleText))
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = vi.fn(() => 'blob:sample-pdf')
      static revokeObjectURL = vi.fn()
    })
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]')!
    await act(async () => {
      Object.defineProperty(fileInput, 'files', { configurable: true, value: [sample] })
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await change('#pdf-inspection-cause', 'PDF에서 수정한 증상')
    await click(button('직접 입력'))
    expect(container.querySelector<HTMLTextAreaElement>('#inspection-cause')?.value).toBe('직접 입력 중인 증상')
    await click(button('PDF 불러오기'))
    expect(container.querySelector<HTMLTextAreaElement>('#pdf-inspection-cause')?.value).toBe('PDF에서 수정한 증상')
    expect(container.querySelector('iframe')?.getAttribute('src')).toBe('blob:sample-pdf')

    await act(async () => { container.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true })) })
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(container.querySelector('dialog')).not.toBeNull()
    confirm.mockReturnValue(true)
    await click(closeButton())
    expect(container.querySelector('dialog')).toBeNull()
  })

  it('기록이 없는 지점에는 빈 상세 화면을 표시하지 않고 이력 링크는 최근 기록으로 이동한다', async () => {
    await route('/diagnosis/motor')
    const summary = container.querySelector('[aria-label="진단 판단 근거와 점검 참고"]')!
    expect(summary.textContent).toContain('등록된 기록이 없습니다.')
    expect(summary.textContent).not.toContain('이 지점의 이력·조치 가이드')
    expect(button('점검 결과 입력')).toBeDefined()

    await route('/history?point=motor')
    expect(container.querySelector('[role="status"]')?.textContent).toBe('등록된 점검 기록이 없습니다.')
    expect(container.querySelector('table')).toBeNull()
    expect(container.querySelector('[aria-label="점검 상세 정보"]')).toBeNull()
    expect(container.textContent).not.toContain('0–0 / 0건')

    const latest = inspectionRepository.getSnapshot().records.find((record) => record.pointId === 'blade')!
    await route('/diagnosis/blade')
    await act(async () => {
      button('이 지점의 이력·조치 가이드').click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(new URLSearchParams(window.location.hash.split('?')[1]).get('record')).toBe(latest.id)
    const detail = container.querySelector('[aria-label="점검 상세 정보"]')!
    expect(detail.querySelector('h2')?.textContent).toBe('커팅날 / 절삭부')
    expect(detail.textContent).toContain(latest.cause)
  })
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
    expect(detail.textContent).toContain('시연용 HI 비교')
    expect(detail.querySelector('[role="tabpanel"]')?.textContent).toContain('원본에 없음')
    expect(detail.querySelector('[role="tabpanel"] details')).toBeNull()

    expect(detail.querySelector('[data-testid="hi-trend"]')).toBeNull()
    await act(async () => { button('당시 HI 그래프 보기').click() })
    const trend = detail.querySelector('[data-testid="hi-trend"]')!
    expect(trend.getAttribute('data-start')).toBe(String(Date.parse('2026-11-27T07:30:00+09:00')))
    expect(trend.getAttribute('data-end')).toBe(String(Date.parse('2026-11-27T10:00:00+09:00')))
    await act(async () => { button('당시 HI 그래프 접기').click() })
    expect(detail.querySelector('[data-testid="hi-trend"]')).toBeNull()

    await act(async () => { button('원본 기록').click() })
    const source = detail.querySelector('[role="tabpanel"] details')!
    expect(source.querySelector('summary')?.textContent).toBe('선택 기록의 추출 원문')
    expect(source.hasAttribute('open')).toBe(false)
    expect(source.querySelector('p')?.textContent).toBe(latest.originalText)

    await act(async () => {
      button('유사 사례').click()
    })

    const similarHelp = detail.querySelector<HTMLButtonElement>('[aria-label="유사 사례 설명"]')!
    expect(similarHelp.getAttribute('aria-expanded')).toBe('false')
    await act(async () => { similarHelp.click() })
    expect(document.getElementById(similarHelp.getAttribute('aria-describedby')!)?.textContent).toContain('추정 원인은 사례마다 다를 수 있습니다.')
    await act(async () => { similarHelp.click() })
    expect(similarHelp.getAttribute('aria-expanded')).toBe('false')

    expect(detail.textContent).toContain(
      '공통 키워드: 진동',
    )

    expect(detail.textContent).toContain(
      'HI 0.82 → 0.25',
    )

    expect(detail.textContent).toContain(
      'HI 0.71 → 0.32',
    )

    expect(
      detail.querySelectorAll('[role="tabpanel"] > button'),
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
    expect(container.querySelector('#history-tab-source')).toBeNull()

    expect(
      container.querySelector(
        '#history-tab-details',
      )?.getAttribute('aria-selected'),
    ).toBe('true')

    await act(async () => {
      button('유사 사례').click()
    })

    expect(
      detail.querySelectorAll('[role="tabpanel"] > button'),
    ).toHaveLength(1)

    const related =
      detail.querySelector<HTMLButtonElement>(
        '[role="tabpanel"] > button',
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
  it('이력 탭의 방향키 탐색과 목록·필터 변경 시 상세 기록 초기화가 동작한다', async () => {
    await act(async () => {
      await seedPdfRecords()
    })
    await route('/history')
    const details = container.querySelector<HTMLButtonElement>('#history-tab-details')!
    await act(async () => { details.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
    expect(document.activeElement?.id).toBe('history-tab-similar')
    expect(container.querySelector('#history-tab-similar')?.getAttribute('aria-selected')).toBe('true')
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })) })
    expect(document.activeElement?.id).toBe('history-tab-source')
    await act(async () => { container.querySelectorAll<HTMLButtonElement>('[aria-label$="기록 상세 보기"]')[1].click() })
    expect(container.querySelector('[aria-label="점검 상세 정보"] h2')?.textContent).toBe('이송 / 정렬부')
    expect(container.querySelector('#history-tab-details')?.getAttribute('aria-selected')).toBe('true')
    await act(async () => { button('조치 참고').click() })
    await change('[aria-label="이력 진단 지점 필터"]', 'hydraulic')
    expect(container.querySelector('#history-tab-details')?.getAttribute('aria-selected')).toBe('true')
    expect(container.querySelector('[aria-label="점검 상세 정보"] h2')?.textContent).toBe('유압 / 프레스')
  })
  it('저장 실패 시 입력을 유지하고 성공으로 표시하지 않는다', async () => {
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
    await change('#inspection-cause', '베어링 상태 확인'); await change('#inspection-action', '베어링 윤활'); await change('#inspection-result', '진동 감소')
    await change('#inspection-author', '테스트 확인자')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    await act(async () => { button('기록 저장').click() })
    expect(container.querySelector('dialog[open]')).not.toBeNull()
    expect(container.querySelector<HTMLTextAreaElement>('#inspection-action')?.value).toBe('베어링 윤활')
    expect(container.querySelector('dialog [role="alert"]')?.textContent).toContain('저장하지 못했습니다')
    expect(inspectionRepository.getSnapshot().records).toHaveLength(2)
  })
})
