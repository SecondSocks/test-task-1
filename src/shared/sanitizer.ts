const SENSITIVE_KEYS = new Set([
  'token',
  'secret',
  'email',
  'storagekey',
  'signedurl',
  'providerurl',
  'providerpayload'
])

export const sanitizePublicValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(item => sanitizePublicValue(item))
  }

  if (!value || typeof value !== 'object') {
    return value
  }

  return Object.entries(value).reduce<Record<string, unknown>>((acc, [key, childValue]) => {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      return acc
    }

    acc[key] = sanitizePublicValue(childValue)
    return acc
  }, {})
}
