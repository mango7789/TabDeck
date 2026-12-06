export type FuzzyQuery = readonly string[]

export function prepareFuzzyQuery(raw: string): FuzzyQuery {
  const trimmed = raw.trim()
  if (!trimmed) return []
  return trimmed.toLowerCase().split(/\s+/).filter(Boolean)
}

function toLowerCode(code: number): number {
  if (code >= 65 && code <= 90) return code + 32
  if (code > 127) {
    return String.fromCharCode(code).toLowerCase().charCodeAt(0)
  }
  return code
}

function indexOfCI(haystack: string, lowerNeedle: string): number {
  const nLen = lowerNeedle.length
  const hLen = haystack.length
  if (nLen === 0) return 0
  if (nLen > hLen) return -1

  const firstCode = lowerNeedle.charCodeAt(0)
  const maxStart = hLen - nLen

  for (let i = 0; i <= maxStart; i++) {
    if (toLowerCode(haystack.charCodeAt(i)) !== firstCode) continue
    let matched = true
    for (let j = 1; j < nLen; j++) {
      if (
        toLowerCode(haystack.charCodeAt(i + j)) !== lowerNeedle.charCodeAt(j)
      ) {
        matched = false
        break
      }
    }
    if (matched) return i
  }
  return -1
}

function isBoundaryChar(code: number): boolean {
  // ' ' (32), '/' (47), '.' (46), '-' (45), '_' (95), ':' (58)
  return (
    code === 32 ||
    code === 47 ||
    code === 46 ||
    code === 45 ||
    code === 95 ||
    code === 58
  )
}

function scoreTokenCI(lowerToken: string, text: string): number {
  const tLen = lowerToken.length
  if (tLen === 0) return 1
  const hLen = text.length
  if (hLen === 0 || tLen > hLen) return 0

  const exactIdx = indexOfCI(text, lowerToken)
  if (exactIdx !== -1) {
    return (
      100 -
      Math.min(exactIdx, 50) +
      (tLen / Math.max(1, hLen)) * 20 +
      (exactIdx === 0 || isBoundaryChar(text.charCodeAt(exactIdx - 1)) ? 12 : 0)
    )
  }

  let ti = 0
  let consecutive = 0
  let score = 0
  let targetCode = lowerToken.charCodeAt(0)

  for (let i = 0; i < hLen; i++) {
    if (toLowerCode(text.charCodeAt(i)) === targetCode) {
      ti++
      consecutive++
      score += 5 + consecutive * 3
      if (i === 0 || isBoundaryChar(text.charCodeAt(i - 1))) {
        score += 8
      }
      if (ti === tLen) return Math.max(1, score)
      targetCode = lowerToken.charCodeAt(ti)
    } else {
      consecutive = 0
    }
  }
  return 0
}

/**
 * 零字符串分配（0 GC）多词模糊打分：
 * 支持预分词 tokens 直接传入，避免在大列表循环内重复 split / toLowerCase。
 */
export function fuzzyScorePrepared(
  tokens: FuzzyQuery,
  fields: ReadonlyArray<string | undefined>
): number {
  if (tokens.length === 0) return 1

  let total = 0
  for (let t = 0; t < tokens.length; t++) {
    const token = tokens[t]!
    let best = 0
    for (let idx = 0; idx < fields.length; idx++) {
      const field = fields[idx]
      if (!field) continue
      const s = scoreTokenCI(token, field)
      if (s === 0) continue
      const weighted = idx === 0 ? s * 1.25 : s
      if (weighted > best) best = weighted
    }
    if (best === 0) return 0
    total += best
  }
  return total
}

export function fuzzyScore(
  query: string,
  fields: ReadonlyArray<string | undefined>
): number {
  const tokens = prepareFuzzyQuery(query)
  return fuzzyScorePrepared(tokens, fields)
}
