import axios from 'axios'

// One axios instance for the whole app. The JWT is attached to every request.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('mandi_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// Turns any failed request into a readable message.
export const errMsg = (err) => err?.response?.data?.message || err?.message || 'Something went wrong.'

export default api
