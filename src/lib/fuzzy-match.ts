/**
 * 轻量级模糊匹配：支持空格多词（全部词均需命中），
 * 每个词支持连续子串匹配与顺序子序列匹配（如 "gh" -> "GitHub"）。
 * 返回匹配分数（0 表示不匹配）。
 */
function scoreToken(token: string, text: string): number {
  if (!token) return 1
  const exactIdx = text.indexOf(token)
  if (exactIdx !== -1) {
    // 越靠前、占整体比例越高分数越高
    return 100 - Math.min(exactIdx, 50) + (token.length / Math.max(1, text.length)) * 20
  }

  // 子序列模糊匹配
  let ti = 0
  let consecutive = 0
  let score = 0
  for (let i = 0; i < text.length && ti < token.length; i++) {
    if (text[i] === token[ti]) {
      ti++
      consecutive++
      score += 5 + consecutive * 3
      if (i === 0 || text[i - 1] === " " || text[i - 1] === "/" || text[i - 1] === "." || text[i - 1] === "-") {
        score += 8
      }
    } else {
      consecutive = 0
    }
  }
  return ti === token.length ? Math.max(1, score) : 0
}

export function fuzzyScore(query: string, fields: Array<string | undefined>): number {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  if (tokens.length === 0) return 1

  const normalizedFields = fields
    .filter((f): f is string => Boolean(f))
    .map((f) => f.toLowerCase())
  if (normalizedFields.length === 0) return 0

  let total = 0
  for (const token of tokens) {
    let best = 0
    for (let idx = 0; idx < normalizedFields.length; idx++) {
      const s = scoreToken(token, normalizedFields[idx]!)
      // 标题（第一个字段）命中权重略高
      const weighted = idx === 0 ? s * 1.25 : s
      if (weighted > best) best = weighted
    }
    if (best === 0) return 0
    total += best
  }
  return total
}
