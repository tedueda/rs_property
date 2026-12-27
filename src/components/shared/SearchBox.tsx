import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'

export function SearchBox({ value, onChange, placeholder = '検索' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative w-full sm:w-72">
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-9 pr-8" />
      {value && (
        <button type="button" onClick={() => onChange('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="クリア">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
