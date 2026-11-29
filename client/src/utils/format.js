// All prices arrive from the API as integer cents.
export const money = (cents, currency = 'USD') => {
  const code = String(currency || 'USD').toUpperCase()
  const locale = code === 'ZAR' ? 'en-ZA' : 'en-US'
  return new Intl.NumberFormat(locale, { style: 'currency', currency: code }).format((Number(cents) || 0) / 100)
}

export const dateTime = (value) =>
  new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export const day = (value) => new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' })
