import { supabase } from '@/lib/supabase/client'

export async function openDocumentFile(path: string) {
  const { data, error } = await supabase.storage.from('documents').createSignedUrl(path, 300)
  if (error || !data) { alert(`ファイルを開けませんでした: ${error?.message ?? ''}`); return }
  window.open(data.signedUrl, '_blank', 'noopener')
}
