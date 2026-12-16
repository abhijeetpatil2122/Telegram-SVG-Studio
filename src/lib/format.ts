export function formatBytes(value: number): string {
  if (!value) return '—'
  return value < 1024 ? `${value} B` : `${(value / 1024).toFixed(1)} KB`
}

export function fileBaseName(file: File): string {
  return (file.name.replace(/\.[^.]+$/, '') || 'telegram-sticker')
    .replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 60) || 'telegram-sticker'
}

