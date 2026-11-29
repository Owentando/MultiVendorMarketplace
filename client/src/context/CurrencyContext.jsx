import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import api from '../services/api.js'

const CurrencyContext = createContext(null)

export function CurrencyProvider({ children }) {
  const [currency, setCurrencyState] = useState('USD')
  const [rates, setRates] = useState({ USD: 1 })
  const [rateError, setRateError] = useState('')

  useEffect(() => {
    let active = true
    api.get('/currency/rates')
      .then((response) => {
        if (!active) return
        const availableRates = {
          USD: Number(response.data.rates.usd),
          ZAR: Number(response.data.rates.zar),
        }
        if (!Number.isFinite(availableRates.USD) || !Number.isFinite(availableRates.ZAR) || availableRates.ZAR <= 0) {
          throw new Error('The exchange-rate response was invalid.')
        }
        setRates(availableRates)
        const saved = localStorage.getItem('mandi_currency')?.toUpperCase()
        if (saved && availableRates[saved]) setCurrencyState(saved)
        setRateError('')
      })
      .catch((error) => {
        if (active) setRateError(error.response?.data?.message || error.message || 'Currency rates are unavailable.')
      })
    return () => { active = false }
  }, [])

  const setCurrency = useCallback((nextCurrency) => {
    const normalized = String(nextCurrency).toUpperCase()
    if (!rates[normalized]) return
    setCurrencyState(normalized)
    localStorage.setItem('mandi_currency', normalized)
  }, [rates])

  const value = useMemo(() => ({
    currency,
    rates,
    rate: rates[currency] || 1,
    rateError,
    setCurrency,
    convertCents: (cents) => Math.round((Number(cents) || 0) * (rates[currency] || 1)),
  }), [currency, rates, rateError, setCurrency])

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useCurrency = () => useContext(CurrencyContext)
