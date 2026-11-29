// Load test for the search and checkout endpoints, using k6 (https://k6.io).
//   k6 run -e BASE_URL=http://localhost:5000/api server/loadtest/k6.js
// Checkout is tested at the PREVIEW step (server-side pricing). It does not create orders or charge cards,
// so it can be run repeatedly against a demo database.
import http from 'k6/http'
import { check, sleep } from 'k6'

const BASE = __ENV.BASE_URL || 'http://localhost:5000/api'

export const options = {
  stages: [
    { duration: '20s', target: 20 },
    { duration: '40s', target: 50 },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{endpoint:search}': ['p(95)<500'],
    'http_req_duration{endpoint:checkout_preview}': ['p(95)<800'],
  },
}

export function setup() {
  const login = http.post(`${BASE}/auth/login`, JSON.stringify({ email: 'buyer@mandi.test', password: 'Buyer123!' }), { headers: { 'Content-Type': 'application/json' } })
  const list = http.get(`${BASE}/products?limit=6`)
  const products = list.json('products').map((p) => ({ productId: p.id, quantity: 1 }))
  return { token: login.json('token'), items: products }
}

export default function (data) {
  const terms = ['mug', 'lamp', 'keyboard', 'plant', 'cotton', 'usb']
  const q = terms[Math.floor(Math.random() * terms.length)]

  const search = http.get(`${BASE}/products?q=${q}&sort=relevance&limit=12`, { tags: { endpoint: 'search' } })
  check(search, { 'search 200': (r) => r.status === 200 })

  const preview = http.post(`${BASE}/checkout/preview`, JSON.stringify({ items: data.items }), {
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.token}` },
    tags: { endpoint: 'checkout_preview' },
  })
  check(preview, { 'preview 200': (r) => r.status === 200 })
  sleep(1)
}
