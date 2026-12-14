import { readImage, uploadImage } from '../media/media.service.js'

export async function uploadSkinAsset(body: unknown) {
  const { buffer, contentType } = readImage(body)
  return uploadImage(buffer, contentType, 'skins')
}
