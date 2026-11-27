import type { ApiResponse } from './client'
import { apiRequest, getActiveUid } from './client'

interface GMMailAttachment {
  id: number
  name?: string
  number: number
}

export interface GMMailRecord {
  id: number
  mail_id: number
  uid: number
  sender: string
  title: string
  content: string
  attachments: GMMailAttachment[]
  attachments_count: number
  sent_at: number
  sent_at_str: string
  status: string
}

export interface DBMailRecord {
  mail_id: number
  id: number
  title: string
  sender: string
  content: string
  attachments: GMMailAttachment[]
  rewards: GMMailAttachment[]
  send_time: number
  read_flag: number
  attach_flag: number
  is_read: boolean
  is_claimed: boolean
  state: number
}

export interface MailHistoryResponse {
  uid: number
  total: number
  history: GMMailRecord[]
  db_mails: DBMailRecord[]
}

export interface SendGMMailParams {
  uid?: number
  sender?: string
  title: string
  content: string
  attachments: Array<{ id: number; name?: string; number: number }>
}

// ===========================================================================
// 邮件系统 (/api/gm/mail)
// ===========================================================================

export async function fetchMailHistory(uid: number = getActiveUid()): Promise<ApiResponse<MailHistoryResponse>> {
  return apiRequest(`/api/gm/mail/history?uid=${uid}`)
}

export async function sendGMMail(payload: SendGMMailParams): Promise<ApiResponse<unknown>> {
  return apiRequest('/api/gm/mail/send', {
    method: 'POST',
    body: JSON.stringify({ uid: getActiveUid(), ...payload }),
  })
}
