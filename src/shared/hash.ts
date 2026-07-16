import { createHash } from 'node:crypto'

const normalizeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(item => normalizeValue(item))
  }

  if (!value || typeof value !== 'object') {
    return value
  }

  return Object.keys(value)
    .sort()
    .reduce<Record<string, unknown>>((acc, key) => {
      acc[key] = normalizeValue((value as Record<string, unknown>)[key])
      return acc
    }, {})
}

export const stableStringify = (value: unknown): string => JSON.stringify(normalizeValue(value))

export const sha256Hash = (value: unknown): string =>
  createHash('sha256').update(stableStringify(value)).digest('hex')
