import axios from 'axios'
export const http = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' }
})
http.interceptors.response.use(
  (response) => response,
  (error) => {
    const message =
      error.response?.data?.error ??
      (error.code === 'ECONNABORTED'
        ? 'Máy chủ phản hồi chậm. Vui lòng thử lại.'
        : 'Không kết nối được máy chủ.')
    return Promise.reject(
      Object.assign(new Error(message), {
        code: error.response?.data?.code,
        status: error.response?.status
      })
    )
  }
)
