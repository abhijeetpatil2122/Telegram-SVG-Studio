export function formatBytes(value: number): string {
  if (!value) return '—'
  return value < 1024 ? `${value} B` : `${(value / 1024).toFixed(1)} KB`
}

export function fileBaseName(file: File): string {
  const base = (file.name.replace(/\.[^.]+$/, '') || '')
    .replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
  // Camera/Telegram hash names like file_00000000ce5c8211... make ugly
  // downloads; give those a clean product name instead.
  if (!base || /^(file|img|screenshot|photo|image|download|document)[_-]?[0-9a-f_-]*$/i.test(base) || /^[0-9a-f]{16,}$/i.test(base)) {
    return 'stickerforge-sticker'
  }
  return base
}

