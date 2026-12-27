import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { monthJa, shiftMonth } from '@/lib/rs/format'

export function MonthPicker({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon" onClick={() => onChange(shiftMonth(value, -1))} aria-label="前月"><ChevronLeft className="h-4 w-4" /></Button>
      <input type="month" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm" aria-label={monthJa(value)} />
      <Button variant="outline" size="icon" onClick={() => onChange(shiftMonth(value, 1))} aria-label="翌月"><ChevronRight className="h-4 w-4" /></Button>
    </div>
  )
}
