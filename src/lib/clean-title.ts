const COMBINED_SUFFIX_RE =
  /(?:\s*[-–—|]\s*(?:飞书云文档|飞书文档|飞书知识库|飞书|Lark Docs|哔哩哔哩|YouTube|GitHub|Google\s*(?:搜索|Search))|\s*_哔哩哔哩_bilibili)+$/i

export function cleanPageTitle(title: string): string {
  const trimmed = title.trim()
  if (!trimmed) return ""
  const stripped = trimmed.replace(COMBINED_SUFFIX_RE, "").trim()
  return stripped || trimmed
}
