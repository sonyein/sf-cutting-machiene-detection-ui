// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { demoInspectionRepository as inspectionRepository } from '../src/services/demoInspectionRepository'

vi.mock('../src/components/HealthTrend', () => ({ default: ({ period }: { period: string }) => <div data-testid="trend" data-period={period}>HI 추이 테스트</div> }))
vi.mock('../src/components/SensorChart', () => ({ default: () => <div>가상 원신호</div> }))

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeAll(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  window.scrollTo = vi.fn()
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  await Promise.all([import('../src/pages/OverviewPage'), import('../src/pages/DiagnosisPage'), import('../src/components/CriteriaDialog')])
})

beforeEach(async () => {
  window.history.replaceState(null, '', '/')
  window.localStorage.clear(); inspectionRepository.refresh()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => { root.render(<App />) })
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
})

function button(text: string): HTMLButtonElement {
  const match = [...container.querySelectorAll('button')].find((element) => element.textContent?.includes(text))
  if (!match) throw new Error(`버튼을 찾을 수 없습니다: ${text}`)
  return match
}

describe('설비 전체 진단 화면의 사용자 흐름', () => {
  it('공통 상단에 시연 환경을 표시하고 HI와 4개 진단 지점을 렌더링한다', () => {
    expect(container.querySelector('h1')?.textContent).toBe('설비 전체 진단')
    expect(container.querySelector('header')?.textContent).toContain('시연 환경')
    expect(container.querySelector('main')?.textContent).toContain('HI 기준 시각 2026.11.29 09:30 KST')
    expect(container.querySelectorAll('button[aria-pressed][aria-label*="HI "]')).toHaveLength(4)
    expect(container.textContent).toContain('0.78')
  })

  it('구조도 클릭과 우측 목록 선택이 동일한 진단 요약을 갱신한다', async () => {
    const motorPin = container.querySelector<HTMLButtonElement>('button[aria-label^="3 모터"]')!
    await act(async () => { motorPin.click() })
    expect(motorPin.getAttribute('aria-pressed')).toBe('true')
    const detail = container.querySelector('[aria-live="polite"]')!
    expect(detail.querySelector('h3')?.textContent).toBe('모터 / 회전체')
    expect(detail.textContent).toContain('진동: 기준 이내')
    expect(detail.textContent).toContain('전류: 기준 이내')
    expect(detail.textContent).toContain('정기 점검 유지')
    expect(detail.textContent).toContain('0.23')
    expect(detail.textContent).toContain('기록 없음')
    await act(async () => { button('유압 / 프레스').click() })
    expect(detail.querySelector('h3')?.textContent).toBe('유압 / 프레스')
    expect(detail.textContent).toContain('압력: 기준 밖')
    expect(detail.textContent).toContain('압력 변동 폭')
    expect(detail.textContent).toContain('유압 오일 및 누유 확인')
    expect(detail.textContent).toContain('0.46')
    expect(detail.textContent).toContain('기록 없음')
    expect(container.querySelector('button[aria-label^="2 유압"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(motorPin.getAttribute('aria-pressed')).toBe('false')
  })

  it('마우스 오버 시 해당 지점 HI와 상태 툴팁을 표시한다', async () => {
    const pin = container.querySelector<HTMLButtonElement>('button[aria-label^="1 커팅날"]')!
    await act(async () => { pin.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
    expect(container.querySelector('[role="tooltip"]')?.textContent).toContain('0.78')
    expect(container.querySelector('[role="tooltip"]')?.textContent).toContain('주의')
    await act(async () => { pin.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })) })
    expect(container.querySelector('[role="tooltip"]')).toBeNull()
    await act(async () => { pin.focus() })
    expect(container.querySelector('[role="tooltip"]')?.textContent).toContain('커팅날 / 절삭부')
    await act(async () => { pin.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(container.querySelector('[role="tooltip"]')).toBeNull()
  })

  it('그래프 기간을 변경하고 선택 상태와 그래프 입력을 갱신한다', async () => {
    expect(button('7일').getAttribute('aria-pressed')).toBe('true')
    await act(async () => { button('24시간').click() })
    expect(container.querySelector('[data-testid="trend"]')?.getAttribute('data-period')).toBe('24h')
    await act(async () => { button('7일').click() })
    expect(button('7일').getAttribute('aria-pressed')).toBe('true')
    expect(button('24시간').getAttribute('aria-pressed')).toBe('false')
    expect(container.querySelector('[data-testid="trend"]')?.getAttribute('data-period')).toBe('7d')
    expect(container.textContent).toContain('2026.11.22 09:30–11.29 09:30 (KST)')
  })

  it('판단 근거 설명은 마우스와 키보드로 열고 클릭으로 고정할 수 있다', async () => {
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="판단 근거 설명"]')!
    const tooltip = () => document.querySelector<HTMLElement>('[role="tooltip"]')

    expect(tooltip()).toBeNull()
    await act(async () => { trigger.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })) })
    expect(tooltip()?.textContent).toContain('특징값을 기준값과 비교합니다.')
    await act(async () => { trigger.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: tooltip() })) })
    expect(tooltip()).not.toBeNull()
    await act(async () => { tooltip()?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })) })
    expect(tooltip()).toBeNull()

    await act(async () => { trigger.focus() })
    expect(tooltip()).not.toBeNull()
    expect(trigger.getAttribute('aria-describedby')).toBe(tooltip()?.id)
    await act(async () => { trigger.click() })
    await act(async () => { trigger.blur() })
    expect(tooltip()).not.toBeNull()
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(tooltip()).toBeNull()

    await act(async () => { trigger.click() })
    expect(tooltip()).not.toBeNull()
    await act(async () => { container.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
    expect(tooltip()).toBeNull()
  })

  it('HI 기준 모달을 열고 닫는다', async () => {
    await act(async () => { button('상태 기준').click() })
    expect(document.querySelector('dialog[open]')).not.toBeNull()
    expect(document.querySelector('dialog')?.textContent).toContain('0.8 ≤ HI ≤ 1')
    await act(async () => { document.querySelector<HTMLButtonElement>('dialog .primary')!.click() })
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('선택 지점 요약으로 이동하고 돌아오면 선택을 유지한다', async () => {
    await act(async () => { button('이송 / 정렬부').click() })
    await act(async () => { button('상세 진단 보기').click(); await new Promise((resolve) => setTimeout(resolve, 0)) })
    expect(window.location.hash).toBe('#/diagnosis/feed')
    expect(container.querySelector('h1')?.textContent).toBe('이송 / 정렬부')
    expect(container.textContent).toContain('센서 원신호')
    expect(container.querySelector('main')?.textContent).toContain('HI 기준 시각 2026.11.29 09:30 KST')
    expect(container.textContent).not.toContain('디자인 검수 단계')
    await act(async () => { container.querySelector<HTMLAnchorElement>('.skip-link')!.click() })
    expect(window.location.hash).toBe('#/diagnosis/feed')
    expect(document.activeElement?.id).toBe('main-content')
    await act(async () => { button('설비 전체로 돌아가기').click(); await new Promise((resolve) => setTimeout(resolve, 0)) })
    expect(container.querySelector('h1')?.textContent).toBe('설비 전체 진단')
    expect(container.querySelector('button[aria-label^="4 이송"]')?.getAttribute('aria-pressed')).toBe('true')
  })
})
