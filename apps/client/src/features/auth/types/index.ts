export type { Player as Account } from '../../../services/api'
export type LoginInput = { login: string; password: string }
export type RegisterInput = {
  username: string
  email: string
  password: string
  displayName: string
}
