import type { RoomInput } from '@multigame/contracts'
import { roomInputSchema } from '@multigame/contracts/schemas'
export type { RoomInput } from '@multigame/contracts'
export const gameLabels = {
  MEONO: 'Mèo Nổ',
  XIANGQI: 'Cờ tướng',
  CHESS: 'Cờ vua',
  CARO: 'Caro',
  PICTIONARY: 'Vẽ đoán chữ',
  UNO: 'MỘT!'
}

export const visibilityLabels = {
  PUBLIC: 'Công khai',
  PRIVATE: 'Riêng tư'
}

export type Room = RoomInput & {
  id: string
  createdAt: string
  updatedAt: string
}

const endpoint = '/api/rooms'
const CLIENT_ID_STORAGE_KEY = 'multigame-client-id'
let fallbackClientId = ''

function generateClientUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function getClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_STORAGE_KEY)
    if (existing) return existing
    const created = generateClientUuid()
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, created)
    return created
  } catch {
    if (!fallbackClientId) fallbackClientId = generateClientUuid()
    return fallbackClientId
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options)
  if (!response.ok) {
    const failure = await response.json().catch(() => null)
    const message =
      typeof failure?.error === 'string' ? failure.error : 'Không thể kết nối hoặc xử lý yêu cầu.'
    throw new Error(message)
  }
  return response.status === 204 ? (undefined as T) : response.json()
}

function roomPath(id: string) {
  return endpoint + '/' + encodeURIComponent(id)
}

function bodyOptions(method: 'POST' | 'PUT', input: RoomInput) {
  input = roomInputSchema.parse(input)
  return {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Id': getClientId()
    },
    body: JSON.stringify(input)
  }
}

export const roomsApi = {
  list: (signal: AbortSignal) => request<Room[]>(endpoint, { signal }),
  get: (id: string) => request<Room>(roomPath(id)),
  create: (input: RoomInput) => request<Room>(endpoint, bodyOptions('POST', input)),
  update: (id: string, input: RoomInput) => request<Room>(roomPath(id), bodyOptions('PUT', input)),
  remove: (id: string) =>
    request<void>(roomPath(id), {
      method: 'DELETE',
      headers: { 'X-Client-Id': getClientId() }
    })
}
