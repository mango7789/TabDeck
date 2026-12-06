import { extractHostFast } from "@/lib/utils"

export type SiteCategoryId = "dev" | "ai" | "doc" | "media" | "other"

export function getSiteLabelFromHost(host: string): string {
  if (!host) return "其他"
  if (host.endsWith("feishu.cn") || host.endsWith("larksuite.com")) return "飞书"
  if (host === "github.com" || host.endsWith(".github.com")) return "GitHub"
  if (host === "mail.google.com") return "Gmail"
  if (host === "gemini.google.com") return "Gemini"
  if (host === "scholar.google.com") return "Google Scholar"
  if (host === "docs.google.com") return "Google Docs"
  if (host === "google.com" || host.endsWith(".google.com")) return "Google"
  if (host.endsWith("youtube.com") || host === "youtu.be") return "YouTube"
  if (host.endsWith("bilibili.com")) return "哔哩哔哩"
  if (host.endsWith("xiaohongshu.com")) return "小红书"
  if (host.endsWith("overleaf.com")) return "Overleaf"
  if (host.endsWith("kaggle.com")) return "Kaggle"
  if (host === "arxiv.org" || host.endsWith(".arxiv.org")) return "arXiv"
  if (host.endsWith("openreview.net")) return "OpenReview"
  if (host === "chatgpt.com" || host.endsWith("openai.com")) return "ChatGPT"
  if (host.endsWith("claude.ai")) return "Claude"
  if (host.endsWith("deepseek.com")) return "DeepSeek"
  if (host.endsWith("perplexity.ai")) return "Perplexity"
  if (host.endsWith("zhihu.com")) return "知乎"
  if (host.endsWith("notion.so") || host.endsWith("notion.site")) return "Notion"
  if (host === "x.com" || host.endsWith("twitter.com")) return "X"
  return host
}

export function getDomainGroup(rawUrl: string): string {
  if (rawUrl.startsWith("chrome://")) return "Chrome"
  const host = extractHostFast(rawUrl)
  return getSiteLabelFromHost(host)
}

export function classifyHost(host: string): SiteCategoryId {
  if (
    host === "chatgpt.com" ||
    host.endsWith("openai.com") ||
    host.endsWith("claude.ai") ||
    host === "gemini.google.com" ||
    host.endsWith("perplexity.ai") ||
    host.endsWith("deepseek.com") ||
    host.endsWith("poe.com")
  ) {
    return "ai"
  }
  if (
    host === "github.com" ||
    host.endsWith(".github.com") ||
    host.endsWith("overleaf.com") ||
    host === "arxiv.org" ||
    host.endsWith(".arxiv.org") ||
    host.endsWith("kaggle.com") ||
    host.endsWith("openreview.net") ||
    host.endsWith("huggingface.co") ||
    host.endsWith("stackoverflow.com") ||
    host === "scholar.google.com" ||
    host.endsWith("ieee.org") ||
    host.endsWith("acm.org") ||
    host === "localhost" ||
    host === "127.0.0.1"
  ) {
    return "dev"
  }
  if (
    host.endsWith("feishu.cn") ||
    host.endsWith("larksuite.com") ||
    host.endsWith("notion.so") ||
    host.endsWith("notion.site") ||
    host === "mail.google.com" ||
    host.endsWith("exmail.qq.com") ||
    host === "docs.google.com"
  ) {
    return "doc"
  }
  if (
    host.endsWith("youtube.com") ||
    host === "youtu.be" ||
    host.endsWith("bilibili.com") ||
    host.endsWith("xiaohongshu.com") ||
    host.endsWith("zhihu.com") ||
    host.endsWith("weibo.com") ||
    host.endsWith("twitter.com") ||
    host === "x.com" ||
    host.endsWith("reddit.com") ||
    host.endsWith("douyin.com")
  ) {
    return "media"
  }
  return "other"
}
