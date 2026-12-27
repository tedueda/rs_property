import { Loader2 } from 'lucide-react'

export function PageLoading() {
  return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
}

export function PageError({ message }: { message: string }) {
  return <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">読み込みに失敗しました: {message}</div>
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{message}</div>
}
