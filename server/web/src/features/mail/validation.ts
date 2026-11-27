// 严苛输入校验白名单（仅允许中英文、数字、日常标点符号、空白与换行）
const safeTextRegex = /^[\u4E00-\u9FA5a-z0-9\s，。！？、：；“”‘’（）《》【】—…·,.!?:;'"()[\]<>-]*$/i

export function validateSender(sender: string): string {
  const trimmed = sender.trim()
  if (!trimmed) return '发件人不能为空'
  if (!safeTextRegex.test(trimmed)) return '包含非法字符，仅允许输入中英文、数字及常用标点符号'
  return ''
}

export function validateTitle(title: string): string {
  const trimmed = title.trim()
  if (!trimmed) return '邮件标题不能为空'
  if (trimmed.length > 40) return '标题长度建议不超过 40 字'
  if (!safeTextRegex.test(trimmed)) return '包含非法字符，仅允许输入中英文、数字及常用标点符号'
  return ''
}

export function validateBody(body: string): string {
  const trimmed = body.trim()
  if (!trimmed) return '邮件正文不能为空'
  if (!safeTextRegex.test(trimmed)) return '包含非法字符，仅允许输入中英文、数字及常用标点符号'
  return ''
}
