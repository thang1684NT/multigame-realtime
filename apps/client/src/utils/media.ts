export function mediaUrl(path?: string | null) {
  if (!path) return ''
  if (path.startsWith('multigame/')) return '/api/media/' + path.split('/').map(encodeURIComponent).join('/')
  return path
}

export async function readImageFile(file: File, maxMB = 4): Promise<string> {
  if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type) || file.size > maxMB * 1024 * 1024)
    throw new Error(`Chọn ảnh PNG, JPEG hoặc WebP tối đa ${maxMB} MB.`)
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Không đọc được ảnh.'))
    reader.readAsDataURL(file)
  })
}
