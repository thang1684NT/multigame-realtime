import axios, { type InternalAxiosRequestConfig } from 'axios'
import { ADMIN_SESSION_EXPIRED, requestStepUp, STEP_UP_REQUIRED } from '../features/admin/step-up'
export const http = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' }
})
type RetriableConfig = InternalAxiosRequestConfig & { stepUpRetried?: boolean }
http.interceptors.response.use(
  (response) => response,
  async (error) => {
    const code = error.response?.data?.code
    const config = error.config as RetriableConfig | undefined
    // Sensitive admin action: ask for the password once, then repeat the same request.
    if (code === STEP_UP_REQUIRED && config && !config.stepUpRetried && (await requestStepUp()))
      return http.request({ ...config, stepUpRetried: true } as RetriableConfig)
    if (code === 'ADMIN_IDLE') window.dispatchEvent(new Event(ADMIN_SESSION_EXPIRED))
    const message =
      error.response?.data?.error ??
      (error.code === 'ECONNABORTED'
        ? 'Máy chủ phản hồi chậm. Vui lòng thử lại.'
        : 'Không kết nối được máy chủ.')
    return Promise.reject(
      Object.assign(new Error(message), {
        code,
        status: error.response?.status,
        data: error.response?.data
      })
    )
  }
)
