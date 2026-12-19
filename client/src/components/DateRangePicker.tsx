import { currentYear, yearRange } from '../format'
import type { DateRange } from '../types'

const YEARS_BACK = 5

export function DateRangePicker({ range, onChange }: { range: DateRange; onChange: (range: DateRange) => void }) {
  const thisYear = currentYear()
  const years = Array.from({ length: YEARS_BACK + 1 }, (_, i) => thisYear - i)
  const rangeYear = Number(range.from.slice(0, 4))
  const isWholeYear = range.from === `${rangeYear}-01-01` && range.to === `${rangeYear}-12-31`

  return (
    <fieldset className="range-picker">
      <legend className="visually-hidden">Date range</legend>
      <label>
        <span>Year</span>
        <select
          value={isWholeYear ? String(rangeYear) : 'custom'}
          onChange={(e) => {
            if (e.target.value !== 'custom') onChange(yearRange(Number(e.target.value)))
          }}
        >
          {!isWholeYear && <option value="custom">Custom</option>}
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>From</span>
        <input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && onChange({ ...range, from: e.target.value })} />
      </label>
      <label>
        <span>To</span>
        <input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && onChange({ ...range, to: e.target.value })} />
      </label>
    </fieldset>
  )
}
