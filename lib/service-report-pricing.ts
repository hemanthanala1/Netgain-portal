export const DEFAULT_SERVICE_CATEGORIES = [
  { id: '1', name: 'Web Development', icon: '🌐' },
  { id: '2', name: 'Digital Marketing', icon: '📢' },
  { id: '3', name: 'Paid Advertising', icon: '💰' },
  { id: '4', name: 'SEO & GEO', icon: '🔍' },
  { id: '5', name: 'Automation', icon: '⚡' },
  { id: '6', name: 'Brand Design', icon: '🎨' },
  { id: '7', name: 'Content Creation', icon: '✍️' },
  { id: '8', name: 'CRM & Analytics', icon: '📊' },
]

export function servicePricingLabel(pricing: unknown) {
  if (pricing === 'fixed') return 'One-time fixed'
  if (pricing === 'monthly') return 'Monthly retainer'
  if (pricing === 'custom') return 'Custom'
  return 'Not specified'
}

export function servicePriceAverage(services: { pricing?: unknown; base_price?: unknown }[], model: 'fixed' | 'monthly') {
  const prices = services.filter(s => s.pricing === model && s.base_price != null && s.base_price !== '')
    .map(s => Number(s.base_price)).filter(price => Number.isFinite(price) && price >= 0)
  return prices.length ? prices.reduce((sum, price) => sum + price, 0) / prices.length : null
}
