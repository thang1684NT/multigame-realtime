import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { PublicError } from '../../shared/errors/public.error.js'

export const mediaPath = z.string().max(240).regex(/^multigame\/(skins|avatars)\/[a-zA-Z0-9_/-]+$/).refine(value => !value.includes('..'))

function cloudConfig() {
  try {
    const url = new URL(process.env.CLOUDINARY_URL ?? '')
    if (url.protocol !== 'cloudinary:' || !/^[a-z0-9_-]+$/.test(url.hostname) || !url.username || !url.password) throw Error()
    return { cloud: url.hostname, apiKey: decodeURIComponent(url.username), apiSecret: decodeURIComponent(url.password) }
  } catch {
    throw new PublicError(503, 'MEDIA_NOT_CONFIGURED', 'Kho ảnh chưa được cấu hình. Vui lòng liên hệ quản trị viên.')
  }
}

export function mediaDeliveryUrl(path: string) {
  const id = mediaPath.parse(path), { cloud } = cloudConfig()
  return `https://res.cloudinary.com/${cloud}/image/upload/f_auto,q_auto/${id.split('/').map(encodeURIComponent).join('/')}`
}

export function readImage(body: unknown, maxBytes = 4 * 1024 * 1024) {
  const { data } = z.strictObject({ data: z.string().max(5700000) }).parse(body)
  const match = /^data:image\/(png|webp|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(data)
  if (!match) throw new PublicError(400, 'IMAGE_FORMAT', 'Chỉ hỗ trợ ảnh PNG, WebP và JPEG.')
  const buffer = Buffer.from(match[2], 'base64'), kind = match[1]
  const valid = kind === 'png' ? buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    : kind === 'jpeg' ? buffer.subarray(0, 3).toString('hex') === 'ffd8ff'
      : buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP'
  if (!valid || buffer.length > maxBytes) throw new PublicError(400, 'IMAGE_FORMAT', `Ảnh không hợp lệ hoặc lớn hơn ${maxBytes / 1024 / 1024} MB.`)
  return { buffer, contentType: `image/${kind}` }
}

export async function uploadImage(buffer: Uint8Array, contentType: string, folder: 'skins' | 'avatars', ownerId?: string) {
  const config = cloudConfig()
  const publicId = `multigame/${folder}/${ownerId ? ownerId + '/' : ''}${randomUUID()}`
  const timestamp = String(Math.floor(Date.now() / 1000))
  const parameters = { overwrite: 'false', public_id: publicId, timestamp }
  const serialized = Object.entries(parameters).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('&')
  const signature = createHash('sha1').update(serialized + config.apiSecret).digest('hex')
  const form = new FormData()
  for (const [key, value] of Object.entries(parameters)) form.set(key, value)
  form.set('api_key', config.apiKey)
  form.set('signature', signature)
  form.set('file', new Blob([new Uint8Array(buffer)], { type: contentType }), 'asset')
  let response: Response
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${config.cloud}/image/upload`, { method: 'POST', body: form, signal: AbortSignal.timeout(45000) })
  } catch { throw new PublicError(502, 'MEDIA_UPLOAD_FAILED', 'Không kết nối được kho ảnh. Vui lòng thử lại.') }
  if (!response.ok) throw new PublicError(502, 'MEDIA_UPLOAD_FAILED', 'Kho ảnh từ chối tải lên. Kiểm tra cấu hình máy chủ.')
  const output = await response.json() as { public_id?: string; resource_type?: string }
  if (output.public_id !== publicId || output.resource_type !== 'image') throw new PublicError(502, 'MEDIA_UPLOAD_FAILED', 'Kho ảnh trả về dữ liệu không hợp lệ.')
  return { path: mediaPath.parse(output.public_id) }
}
