export const gameLabels = {
  CARO: 'Caro',
  PICTIONARY: 'Vẽ đoán chữ',
}

export const visibilityLabels = {
  PUBLIC: 'Công khai',
  PRIVATE: 'Riêng tư',
}

export type RoomInput = {
  name: string
  game: keyof typeof gameLabels
  visibility: keyof typeof visibilityLabels
}

export type Room = RoomInput & {
  id: string
  createdAt: string
  updatedAt: string
}

const endpoint = '/api/rooms'

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options)
  if (!response.ok) {
    const failure = await response.json().catch(() => null)
    const message = typeof failure?.error === 'string' ? failure.error : 'Không thể kết nối hoặc xử lý yêu cầu.'
    throw new Error(message)
  }
  return response.status === 204 ? (undefined as T) : response.json()
}

function roomPath(id: string) {
  return endpoint + '/' + encodeURIComponent(id)
}

function bodyOptions(method: 'POST' | 'PUT', input: RoomInput) {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }
}

export const roomsApi = {
  list: (signal: AbortSignal) => request<Room[]>(endpoint, { signal }),
  get: (id: string) => request<Room>(roomPath(id)),
  create: (input: RoomInput) => request<Room>(endpoint, bodyOptions('POST', input)),
  update: (id: string, input: RoomInput) => request<Room>(roomPath(id), bodyOptions('PUT', input)),
  remove: (id: string) => request<void>(roomPath(id), { method: 'DELETE' }),
}
