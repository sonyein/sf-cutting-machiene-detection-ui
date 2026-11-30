
import {
  memo,
  useEffect,
  useMemo,
  useRef,
} from 'react'

import {
  Chart as ChartJS,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
} from 'chart.js'

import type {
  ChartOptions,
  Plugin,
} from 'chart.js'

import { Line } from 'react-chartjs-2'

import type {
  DiagnosticPoint,
  PointId,
  TrendPeriod,
} from '../domain/types'

import type {
  InspectionRecordV2,
} from '../domain/inspectionV2'

import {
  parseKstDateTime,
  formatDowntime,
} from '../domain/inspectionV2'

import {
  SAMPLE_INTERVAL,
} from '../data/demoScenario'

import {
  equipmentRepository,
} from '../services/equipmentRepository'
import type { HealthTrendRange } from '../services/equipmentRepository'
import { formatKstDateTime } from '../domain/time'

ChartJS.register(
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
)

ChartJS.defaults.font.family =
  'Pretendard, sans-serif'

ChartJS.defaults.font.size = 12
ChartJS.defaults.color = '#6b7684'

const colors: Record<PointId, string> = {
  blade: '#3182f6',
  hydraulic: '#fe9800',
  motor: '#03b26c',
  feed: '#8b95a1',
}

interface Props {
  points: DiagnosticPoint[]
  selected: PointId
  period?: TrendPeriod
  range?: HealthTrendRange
  records?: InspectionRecordV2[]

  onHistory?: (
    pointId: PointId,
    recordId: string,
  ) => void
}

interface DowntimeMarker {
  record: InspectionRecordV2
  start: number
  end: number | null
}

const EMPTY_RECORDS: InspectionRecordV2[] = []

export default memo(function HealthTrend({
  points,
  selected,
  period = '24h',
  range,
  records = EMPTY_RECORDS,
  onHistory,
}: Props) {
  const ref = useRef<ChartJS<'line'>>(null)

  useEffect(() => {
    let cancelled = false

    document.fonts.ready.then(() => {
      if (!cancelled) {
        ref.current?.update('none')
      }
    })

    return () => {
      cancelled = true
    }
  }, [])

  // 기존 HI 데이터 및 상태 경계

  const data = useMemo(() => {
    const formatTime = new Intl.DateTimeFormat(
      'ko-KR',
      {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: 'Asia/Seoul',
      },
    )

    const series = points.map((point) => ({
      point,
      readings: equipmentRepository.getHealthTrend(point.id, range ?? period),
    }))

    const reference = series[0].readings
    const start = range?.start ?? reference[0].timestamp
    const end = range?.end ?? reference.at(-1)!.timestamp
    const spansDates = Boolean(range && formatKstDateTime(start).slice(0, 10) !== formatKstDateTime(end).slice(0, 10))
    const formatTick = spansDates ? formatTime : new Intl.DateTimeFormat(
      'ko-KR',
      period === '7d'
        ? { month: '2-digit', day: '2-digit', timeZone: 'Asia/Seoul' }
        : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' },
    )

    return {
      datasets: [
        ...series.map(({ point, readings }) => {
          return {
            label: point.name,

            data: readings.map((reading) => ({
              x: reading.timestamp,
              y: reading.value,
            })),

            borderColor: colors[point.id],

            borderWidth:
              selected === point.id ? 2 : 1.4,

            pointRadius: readings.length === 1 ? 3 : 0,
            pointHitRadius: 8,
            pointHoverRadius: 3,

            tension: 0,

            // 5분보다 긴 측정 공백은 연결하지 않는다.
            spanGaps: SAMPLE_INTERVAL,

            order:
              point.id === selected ? 0 : 1,
          }
        }),

        ...[0.4, 0.6, 0.8].map((value) => ({
          label: `상태 경계 ${value}`,

          data: [
            { x: start, y: value },
            { x: end, y: value },
          ],

          borderColor: '#d1d6db',
          borderWidth: 1,
          borderDash: [4, 4],

          pointRadius: 0,
          pointHitRadius: 0,

          order: 2,
        })),
      ],

      formatTime,
      formatTick,
      spansDates,
      start,
      end,
      selectedReadings: series.find(({ point }) => point.id === selected)?.readings ?? [],
    }
  }, [points, selected, period, range])

  // 선택 지점에 해당하는 비가동 기록

  const markers = useMemo(() => {
    const result: DowntimeMarker[] = []

    for (const record of records) {
      if (record.pointId !== selected) continue

      const start = parseKstDateTime(
        record.startedAt,
      )

      const end = parseKstDateTime(
        record.endedAt,
      )

      if (start === null) continue
      if (end !== null && end < start) continue

      if (
        start > data.end ||
        (end ?? start) < data.start
      ) {
        continue
      }

      result.push({
        record,
        start,
        end,
      })
    }

    return result
  }, [
    records,
    selected,
    data.start,
    data.end,
  ])

  // 비가동 영역 계산

  function getMarkerBounds(
    chart: Pick<ChartJS, 'chartArea' | 'scales'>,
    marker: DowntimeMarker,
    minimumWidth = 5,
  ) {
    const area = chart.chartArea
    const scale = chart.scales.x

    const start = scale.getPixelForValue(
      Math.max(marker.start, data.start),
    )

    const end = scale.getPixelForValue(
      Math.min(
        marker.end ?? marker.start,
        data.end,
      ),
    )

    const center = (start + end) / 2

    const width = Math.max(
      minimumWidth,
      Math.abs(end - start),
    )

    return {
      left: Math.max(
        area.left,
        center - width / 2,
      ),

      right: Math.min(
        area.right,
        center + width / 2,
      ),
    }
  }

  // 비가동 영역을 기존 그래프 위에 추가

  const downtimePlugin: Plugin<'line'> = {
    id: 'inspectionDowntime',

    beforeDatasetsDraw(chart) {
      const { ctx, chartArea } = chart

      if (!chartArea) return

      ctx.save()

      ctx.beginPath()

      ctx.rect(
        chartArea.left,
        chartArea.top,
        chartArea.width,
        chartArea.height,
      )

      ctx.clip()

      for (const marker of markers) {
        const { left, right } =
          getMarkerBounds(chart, marker)

        ctx.fillStyle =
          'rgba(254, 152, 0, 0.13)'

        ctx.fillRect(
          left,
          chartArea.top,
          right - left,
          chartArea.height,
        )

        ctx.strokeStyle =
          'rgba(220, 140, 15, 0.7)'

        ctx.lineWidth = 1
        ctx.setLineDash([3, 3])

        ctx.beginPath()
        ctx.moveTo(left, chartArea.top)
        ctx.lineTo(left, chartArea.bottom)
        ctx.stroke()
      }

      ctx.restore()
    },


    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart

      if (!chartArea) return

      ctx.save()

      // 비가동 구간의 위치 표시
      for (const marker of markers) {
        const { left, right } =
          getMarkerBounds(chart, marker)

        const x = (left + right) / 2

        ctx.fillStyle = '#e9a23b'

        ctx.beginPath()

        ctx.arc(
          x,
          chartArea.top + 6,
          3,
          0,
          Math.PI * 2,
        )

        ctx.fill()
      }

      // 현재 조회 구간에서 가장 최근 기록의 주석
      const latest = [...markers].sort(
        (a, b) => b.start - a.start,
      )[0]

      if (!range && latest && chartArea.width >= 120) {
        const { left, right } =
          getMarkerBounds(chart, latest)

        const markerX = (left + right) / 2

        const date = latest.record.inspectedOn
          .slice(5)
          .replace('-', '/')

        const action = (
          latest.record.action || '조치 미기록'
        ).replace(/\s+/g, ' ')

        const before =
          latest.record.hiBefore?.toFixed(2)
          ?? '—'

        const after =
          latest.record.hiAfter?.toFixed(2)
          ?? '—'

        let title = `${date} ${action}`

        const subtitle =
          `HI ${before} → ${after}`

        ctx.font = '500 11px Pretendard, sans-serif'

        const maxWidth = Math.min(
          190,
          chartArea.width - 8,
        )

        while (
          ctx.measureText(title).width >
            maxWidth - 16 &&
          title.length > 5
        ) {
          title = title.slice(0, -1)
        }

        if (title !== `${date} ${action}`) {
          title = title.slice(0, -1) + '…'
        }

        const boxWidth = Math.min(
          maxWidth,
          Math.max(
            108,
            ctx.measureText(title).width + 16,
            ctx.measureText(subtitle).width + 16,
          ),
        )

        const boxHeight = 34

        const boxX = Math.max(
          chartArea.left,
          Math.min(
            markerX - boxWidth / 2,
            chartArea.right - boxWidth,
          ),
        )

        const boxY = chartArea.top - 40

        // 주석과 비가동 구간 연결선
        ctx.strokeStyle = '#e9a23b'
        ctx.lineWidth = 1
        ctx.setLineDash([3, 3])

        ctx.beginPath()

        ctx.moveTo(
          markerX,
          boxY + boxHeight,
        )

        ctx.lineTo(
          markerX,
          chartArea.top + 6,
        )

        ctx.stroke()

        ctx.setLineDash([])

        // 주석 배경
        ctx.fillStyle = '#fff5e4'
        ctx.strokeStyle = '#ead3ad'

        ctx.beginPath()

        ctx.roundRect(
          boxX,
          boxY,
          boxWidth,
          boxHeight,
          4,
        )

        ctx.fill()
        ctx.stroke()

        // 조치 내용 및 HI 변화량
        ctx.fillStyle = '#805d28'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'

        ctx.font = '500 11px Pretendard, sans-serif'

        ctx.fillText(
          title,
          boxX + boxWidth / 2,
          boxY + 10,
        )

        ctx.font = '400 11px Pretendard, sans-serif'

        ctx.fillText(
          subtitle,
          boxX + boxWidth / 2,
          boxY + 24,
        )

        // 실제 시연 시계열에서 매핑된 HI 측정값 강조
        const readings = data.selectedReadings

        const beforeReading = [...readings]
          .reverse()
          .find(
            (reading) =>
              reading.timestamp <= latest.start,
          )

        const afterReading =
          latest.end === null
            ? undefined
            : readings.find(
                (reading) =>
                  reading.timestamp >= latest.end!,
              )

        const matched = [
          {
            reading: beforeReading,
            value: latest.record.hiBefore,
          },
          {
            reading: afterReading,
            value: latest.record.hiAfter,
          },
        ]

        for (const item of matched) {
          if (
            !item.reading ||
            item.value === null ||
            item.reading.value !== item.value
          ) {
            continue
          }

          const x = chart.scales.x.getPixelForValue(
            item.reading.timestamp,
          )

          const y = chart.scales.y.getPixelForValue(
            item.reading.value,
          )

          ctx.fillStyle = colors[selected]
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = 1.5

          ctx.beginPath()

          ctx.arc(
            x,
            y,
            3.5,
            0,
            Math.PI * 2,
          )

          ctx.fill()
          ctx.stroke()
        }
      }

      ctx.restore()
    },



    
  }

  function findClickedMarker(
    chart: Pick<ChartJS, 'chartArea' | 'scales'>,
    x: number | null,
    y: number | null,
  ) {
    if (x === null || y === null) {
      return undefined
    }

    const area = chart.chartArea

    if (
      x < area.left ||
      x > area.right ||
      y < area.top ||
      y > area.bottom
    ) {
      return undefined
    }

    return markers.find((marker) => {
      const { left, right } =
        getMarkerBounds(chart, marker, 14)

      return x >= left && x <= right
    })
  }

  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,

    layout: {
      padding: {
        top: !range && markers.length ? 44 : 0,
      },
    },

    interaction: {
      mode: 'nearest',
      axis: 'x',
      intersect: false,
    },

    onClick(event, _elements, chart) {
      const marker = findClickedMarker(
        chart,
        event.x,
        event.y,
      )

      if (marker) {
        onHistory?.(
          selected,
          marker.record.id,
        )
      }
    },

    onHover(event, _elements, chart) {
      const marker = findClickedMarker(
        chart,
        event.x,
        event.y,
      )

      chart.canvas.style.cursor =
        marker && onHistory
          ? 'pointer'
          : 'default'

      chart.canvas.title = marker
        ? [
            formatDowntime(marker.record),

            marker.record.action || '조치 미기록',

            `HI ${
              marker.record.hiBefore?.toFixed(2)
              ?? '—'
            } → ${
              marker.record.hiAfter?.toFixed(2)
              ?? '—'
            }`,

            ...(onHistory ? ['클릭하여 점검 기록 보기'] : []),
          ].join('\n')
        : ''
    },

    plugins: {
      legend: {
        display: false,
      },

      tooltip: {
        backgroundColor: '#191f28',
        padding: 10,
        displayColors: true,

        filter: (item) =>
          item.datasetIndex < points.length,

        callbacks: {
          title: (items) =>
            `${data.formatTime.format(
              items[0]?.parsed.x ?? 0,
            )} KST`,

          label: (item) =>
            `${item.dataset.label}: HI ${
              item.parsed.y?.toFixed(2)
            }`,
        },
      },
    },

    scales: {
      y: {
        min: 0,
        max: 1,

        title: {
          display: true,
          text: 'HI (0~1, 무단위)',
        },

        ticks: {
          stepSize: 0.2,
          padding: 8,

          callback: (value) =>
            Number(value).toFixed(1),
        },

        border: {
          display: false,
        },

        grid: {
          color: '#f2f4f6',
          drawTicks: false,
        },
      },

      x: {
        type: 'linear',

        min: data.start,
        max: data.end,

        ticks: {
          maxTicksLimit: data.spansDates ? 4 : period === '7d' ? 7 : 6,

          maxRotation: 0,
          padding: 8,

          callback: (value) => data.formatTick.format(Number(value)),
        },

        border: {
          display: false,
        },

        grid: {
          display: false,
        },
      },
    },
  }

  // 점검 기록이 변경되면 그래프의
  // 비가동 표시도 새로 구성한다.

  const chartKey = JSON.stringify([
    selected,
    period,
    range,
    markers.map((marker) => [
      marker.record.id,
      marker.start,
      marker.end,
      marker.record.updatedAt,
      marker.record.action,
      marker.record.hiBefore,
      marker.record.hiAfter,
    ]),
  ])

  return (
    <Line
      key={chartKey}
      ref={ref}
      data={data}
      options={options}
      plugins={[downtimePlugin]}
      aria-label={
        (range ? '선택 기록의 시연용 HI 추이. ' : `진단 지점 ${points.length}개의 가상 HI 추이. `) +
        `비가동 기록 ${markers.length}건 표시.`
      }
      role="img"
    />
  )
})
