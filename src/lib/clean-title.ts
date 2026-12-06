const REDUNDANT_SUFFIXES = [
  /\s*[-–—|]\s*飞书云文档$/i,
  /\s*[-–—|]\s*飞书文档$/i,
  /\s*[-–—|]\s*飞书知识库$/i,
  /\s*[-–—|]\s*飞书$/i,
  /\s*[-–—|]\s*Lark Docs$/i,
  /\s*_哔哩哔哩_bilibili$/i,
  /\s*[-–—|]\s*哔哩哔哩$/i,
  /\s*[-–—|]\s*YouTube$/i,
  /\s*[-–—|]\s*Google\s*(搜索|Search)$/i,
]

export function cleanPageTitle(title: string): string {
  let result = title.trim()
  for (const pattern of REDUNDANT_SUFFIXES) {
    const stripped = result.replace(pattern, "").trim()
    if (stripped) {
      result = stripped
    }
  }
  return result
}
