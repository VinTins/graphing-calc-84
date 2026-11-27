import type { Modes } from './modes'

export interface ClockDraft {
  values: string[]
  selected: number
  invalid?: boolean
}

const choices: Readonly<Record<number, readonly string[]>> = {
  0: ['MDY', 'DMY', 'YMD'],
  4: ['12h', '24h'],
  7: ['OFF', 'ON'],
}
export const clockLabels = ['Date format', 'Year', 'Month', 'Day', 'Time format', 'Hour', 'Minute', 'Clock', 'Save'] as const

export function clockDraft(clock: Modes['clock']): ClockDraft {
  const date = new Date(Date.now() + clock.offset)
  return {
    selected: 0,
    values: [
      clock.dateFormat, String(date.getFullYear()), String(date.getMonth() + 1), String(date.getDate()),
      clock.timeFormat, String(date.getHours()), String(date.getMinutes()), clock.shown ? 'ON' : 'OFF',
    ],
  }
}

export function changeClock(draft: ClockDraft, key: string): ClockDraft {
  const { values, selected } = draft
  if (key === 'up' || key === 'down') {
    const step = key === 'up' ? -1 : 1
    return { values, selected: (selected + step + clockLabels.length) % clockLabels.length }
  }
  if (selected >= values.length) return draft
  const changed = [...values]
  const modes = choices[selected]
  if (key === 'right' || key === 'left') {
    const step = key === 'right' ? 1 : -1
    changed[selected] = modes
      ? modes[(modes.indexOf(values[selected]) + step + modes.length) % modes.length]
      : String(Number(values[selected] || 0) + step)
  } else if (!modes && (key === 'delete' || /^[0-9]$/u.test(key))) {
    const limit = selected === 1 ? 4 : 2
    changed[selected] = key === 'delete'
      ? values[selected].slice(0, -1)
      : (values[selected] + key).slice(-limit)
  } else {
    return draft
  }
  return { values: changed, selected }
}

export function storeClock(draft: ClockDraft): Modes['clock'] | undefined {
  const [dateFormat, year, month, day, timeFormat, hour, minute, shown] = draft.values
  if (![year, month, day, hour, minute].every(value => /^\d+$/u.test(value))) return
  const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute))
  if (date.getFullYear() !== Number(year) || date.getMonth() !== Number(month) - 1 ||
      date.getDate() !== Number(day) || date.getHours() !== Number(hour) || date.getMinutes() !== Number(minute)) return
  return {
    dateFormat: dateFormat as Modes['clock']['dateFormat'],
    timeFormat: timeFormat as Modes['clock']['timeFormat'],
    shown: shown === 'ON',
    offset: date.getTime() - Date.now(),
  }
}

export function clockText(clock: Modes['clock']): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric', minute: '2-digit', hour12: clock.timeFormat === '12h',
  }).format(new Date(Date.now() + clock.offset))
}

export function dateText(clock: Modes['clock']): string {
  const date = new Date(Date.now() + clock.offset)
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const day = date.getDate()
  return (clock.dateFormat === 'MDY' ? [month, day, year] :
    clock.dateFormat === 'DMY' ? [day, month, year] : [year, month, day]).join('/')
}
