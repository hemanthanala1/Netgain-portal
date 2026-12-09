import type { BudgetMode, MonthlyBudgetEntry } from '@/lib/project-budget'

export interface ClientDoc {
  id: string
  docId: string
  type: 'Quotation' | 'Invoice' | 'SOW' | 'Agreement' | 'Marketing'
  title: string
  amount: number
  status: string
  date: string
  token: string | null
  raw: any
  published_version: number
  published_at: string
  viewed_at: string | null
  downloaded_at: string | null
  signed_at: string | null
  visibility_status: string
}

export interface ClientNotification {
  id: string
  client_id?: string
  title: string
  message: string
  is_read: boolean
  created_at: string
  type?: string
  status?: string
  priority?: string
  assigned_name?: string
  reply?: string
  updated_at?: string
  project_id?: string
  request_type?: string
  attachments?: any[]
  timeline?: any[]
}

export interface ClientProject {
  id: string
  docId: string
  title: string
  client: string
  stack: string
  status: string
  created: string
  history: { date: string; action: string }[]
  type?: string
  progress?: number
  milestones?: string[]
  budget?: number
  spent?: number
  budgetMode?: BudgetMode
  monthlyBudgets?: MonthlyBudgetEntry[]
  timeline?: string
  pm?: string
  currentStage?: string
  sprintGoal?: string
}

export interface ClientPendingAction {
  label: string
  actionText: string
  type: 'esign' | 'payment' | 'requirement' | 'approval'
  onClick: () => void
}

export interface ClientPortalSession {
  id?: string
  clientId?: string
  name?: string
  email?: string
  phone?: string
  company?: string
  website?: string
  address?: string
  gst?: string
  token?: string
}

export interface SectionFetchState {
  loading: boolean
  error: string | null
  onRetry: () => void
}

export type ClientNavigationTarget = {
  project?: string
  doc?: string
  type?: string
  approval?: string
}
