'use client';

import React, { useState, useEffect, useId } from 'react';
import { FormActions } from '@/components/ui/form-actions';
import layout from './workspace-layout.module.css';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Paperclip,
  CheckCircle2, Clock, AlertTriangle, Send, User, Calendar,
  ShieldCheck, Plus, Edit, Trash2, Check, Sparkles, MessageSquare,
  Layers, CheckSquare, GitBranch, GitPullRequest, Eye, EyeOff, Megaphone
} from '@/components/ui/icons';
import {
  Milestone, TaskItem, WorkLog, ActivityTimelineItem,
  ProjectAnalytics, ProjectAnnouncement, PriorityLevel, TaskStatus,
  DEFAULT_EMPLOYEE_RATES, parseAssignees, isAssignedTo, getMilestoneProgressPct
} from '@/lib/project-execution-types';

// ── COLOR CONSTANTS ──
const priorityColors: Record<PriorityLevel, string> = {
  Low: 'text-muted-foreground bg-muted/60 border-border',
  Medium: 'text-sky-700 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
  High: 'text-amber-700 dark:text-amber-400 bg-amber-500/10 border-amber-500/25',
  Urgent: 'text-red-700 dark:text-red-400 bg-red-500/10 border-red-500/25'
};

const taskStatusColors: Record<TaskStatus, string> = {
  Pending: 'text-muted-foreground bg-muted/60 border-border',
  'In Progress': 'text-sky-700 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
  Review: 'text-purple-700 dark:text-purple-400 bg-purple-500/10 border-purple-500/25',
  Completed: 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
  Blocked: 'text-red-700 dark:text-red-400 bg-red-500/10 border-red-500/25',
  Paused: 'text-amber-700 dark:text-amber-400 bg-amber-500/10 border-amber-500/25',
  Cancelled: 'text-slate-600 dark:text-slate-400 bg-slate-500/10 border-slate-500/25'
};

const milestoneStatusColors: Record<Milestone['status'], string> = {
  Pending: 'bg-muted/60 text-muted-foreground border-border',
  'In Progress': 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/25',
  Completed: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
  Blocked: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/25',
  Paused: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25'
};

// ── 1. EMPLOYEE DASHBOARD VIEW ──
interface EmployeeDashboardProps {
  currentEmployee: string;
  tasks: TaskItem[];
  milestones: Milestone[];
  workLogs: WorkLog[];
  teamMembers?: any[];
  canSwitchEmployee?: boolean;
  onChangeEmployee?: (name: string) => void;
  onSubmitWorkLog: (task: TaskItem) => void;
  onUpdateTaskStatus?: (taskId: string, newStatus: TaskStatus, newProgress: number) => void;
}

export function EmployeeDashboardView({
  currentEmployee,
  tasks,
  milestones,
  workLogs,
  teamMembers = [],
  canSwitchEmployee = false,
  onChangeEmployee,
  onSubmitWorkLog,
  onUpdateTaskStatus
}: EmployeeDashboardProps) {
  const [activeTab, setActiveTab] = useState<'my' | 'today' | 'upcoming' | 'completed' | 'history'>('my');

  const milestoneNameMap = new Map(milestones.map(m => [m.id, m.title]));
  const getMilestoneTitle = (t: TaskItem) => t.milestone_title || (t.milestone_id ? milestoneNameMap.get(t.milestone_id) : undefined) || 'General';

  // Filter employee tasks — supports both single and comma-separated multi-assignee format
  const myTasks = currentEmployee ? tasks.filter(t => isAssignedTo(t, currentEmployee)) : [];
  const todayTasks = myTasks.filter(t => t.status === 'In Progress' || t.status === 'Review');
  const upcomingTasks = myTasks.filter(t => t.status === 'Pending');
  const completedTasks = myTasks.filter(t => t.status === 'Completed');
  const myLogs = currentEmployee
    ? workLogs.filter(w => (w.employee_name || '').toLowerCase() === currentEmployee.toLowerCase())
    : [];

  const getFilteredList = () => {
    switch (activeTab) {
      case 'today': return todayTasks;
      case 'upcoming': return upcomingTasks;
      case 'completed': return completedTasks;
      default: return myTasks;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-card border border-border p-4 sm:p-5 rounded-xl flex flex-wrap justify-between items-center gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-full bg-muted border border-border flex items-center justify-center text-foreground font-bold text-lg shrink-0">
            {(currentEmployee || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-foreground tracking-tight">
                {currentEmployee ? `${currentEmployee}'s Productivity Workspace` : 'Employee Productivity Workspace'}
              </h3>
              <Badge className="bg-muted text-foreground border-border text-[10px] font-semibold">Deliverable Mode</Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">Focus on completed deliverables, progress updates, and approved work logs.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canSwitchEmployee && onChangeEmployee && teamMembers.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Acting As:</span>
              <Select value={currentEmployee} onValueChange={onChangeEmployee}>
                <SelectTrigger className="h-8 w-44 text-xs bg-muted text-foreground border-border hover:bg-accent">
                  <SelectValue placeholder="Select employee" />
                </SelectTrigger>
                <SelectContent>
                  {teamMembers.map((m: any) => (
                    <SelectItem key={m.id || m.name} value={m.name} className="text-xs">
                      {m.name} ({m.role || 'Member'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Quick Stats Pill */}
          <div className="flex flex-wrap items-center gap-3 bg-muted px-3 py-1.5 rounded-lg border border-border text-xs font-sans tabular-nums-lining text-foreground">
            <div><span className="text-muted-foreground">Assigned:</span> <span className="text-foreground font-semibold">{myTasks.length}</span></div>
            <div className="h-3 w-px bg-border" />
            <div><span className="text-muted-foreground">In Progress:</span> <span className="text-sky-700 dark:text-sky-300 font-semibold">{todayTasks.length}</span></div>
            <div className="h-3 w-px bg-border" />
            <div><span className="text-muted-foreground">Done:</span> <span className="text-lime-text font-semibold">{completedTasks.length}</span></div>
          </div>
        </div>
      </div>

      {/* Tabs Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2">
        <div role="group" aria-label="Task list filter" className="flex h-auto flex-wrap gap-1.5 rounded-xl border border-border bg-muted/60 p-1 text-xs">
            {([
              { id: 'my', label: `My Tasks (${myTasks.length})` },
              { id: 'today', label: `Today's Focus (${todayTasks.length})` },
              { id: 'upcoming', label: `Upcoming (${upcomingTasks.length})` },
              { id: 'completed', label: `Completed (${completedTasks.length})` },
              { id: 'history', label: `My Work Logs (${myLogs.length})` },
            ] as const).map(tab => (
              <Button
                key={tab.id}
                type="button"
                size="sm"
                variant="ghost"
                aria-pressed={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`h-7 rounded-lg px-3 text-xs ${activeTab === tab.id ? 'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 hover:text-primary-foreground' : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'}`}
              >
                {tab.label}
              </Button>
            ))}
        </div>
      </div>

      {/* Main List */}
      {activeTab === 'history' ? (
        <div className="space-y-3">
          <div className="border border-border rounded-xl overflow-hidden bg-card">
            <Table scrollLabel="Employee tasks" className="text-xs min-w-[700px]">
              <TableHeader>
                <TableRow className="border-b border-border text-muted-foreground uppercase tracking-wider text-[10px] bg-muted/30 hover:bg-muted/30">
                  <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Date & Time</TableHead>
                  <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Task</TableHead>
                  <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Work Completed</TableHead>
                  <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Progress Delta</TableHead>
                  <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Time Spent</TableHead>
                  <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {myLogs.map(log => (
                  <TableRow key={log.id} className="border-b border-border hover:bg-muted/40">
                    <TableCell className="py-2.5 px-3 text-muted-foreground tabular-nums-lining">{new Date(log.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</TableCell>
                    <TableCell className="py-2.5 px-3 font-semibold text-foreground">{log.task_title || tasks.find(t => t.id === log.task_id)?.title || 'Task'}</TableCell>
                    <TableCell className="py-2.5 px-3">
                      <p className="text-foreground max-w-xs">{log.work_completed}</p>
                      {log.files_modified && log.files_modified.length > 0 && (
                        <div className="flex gap-1 flex-wrap mt-1">
                          {log.files_modified.map((f, i) => (
                            <span key={i} className="text-[9px] bg-muted/60 border border-border px-1.5 py-0.5 rounded text-primary dark:text-orchid font-mono">{f}</span>
                          ))}
                        </div>
                      )}
                      {log.blockers && (
                        <p className="text-[10px] text-amber-700 dark:text-amber-400 mt-1 italic flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3 shrink-0" /> Blocker: {log.blockers}
                        </p>
                      )}
                      {log.reviewer_feedback && (
                        <p className="text-[10px] text-rose-600 dark:text-rose-400 mt-1 flex items-center gap-1">
                          <MessageSquare className="h-3 w-3 shrink-0" /> Reviewer Feedback: "{log.reviewer_feedback}"
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 font-sans tabular-nums-lining font-semibold text-primary dark:text-orchid">
                      {log.progress_before}% → {log.progress_after}%
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-foreground font-semibold tabular-nums-lining">{log.hours_spent} hrs</TableCell>
                    <TableCell className="py-2.5 px-3">
                      <Badge variant="outline" className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full capitalize ${log.status === 'Approved' ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25' : log.status === 'Rejected' ? 'text-red-700 dark:text-red-400 bg-red-500/10 border-red-500/25' : log.status === 'Changes Requested' ? 'text-amber-700 dark:text-amber-400 bg-amber-500/10 border-amber-500/25' : 'text-purple-700 dark:text-purple-400 bg-purple-500/10 border-purple-500/25'}`}>
                        {log.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {myLogs.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground italic">No work logs submitted yet. Click "Submit Work Log" on any task to log your work.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {getFilteredList().map(task => (
            <Card key={task.id} className="bg-card border-border hover:border-primary/30 transition-all duration-200 shadow-xs">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] text-primary dark:text-orchid font-semibold uppercase tracking-wider">{getMilestoneTitle(task)}</span>
                    <h4 className="text-sm font-bold text-foreground mt-0.5">{task.title}</h4>
                  </div>
                  <Badge className={`text-[10px] capitalize ${taskStatusColors[task.status]}`}>
                    {task.status}
                  </Badge>
                </div>

                {task.description && (
                  <p className="text-xs text-muted-foreground line-clamp-2">{task.description}</p>
                )}

                {/* Progress bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-muted-foreground font-sans">
                    <span>Progress</span>
                    <span className="text-foreground font-semibold tabular-nums-lining">{task.progress}%</span>
                  </div>
                  <Progress value={task.progress} className="h-1.5 bg-muted" />
                </div>

                {/* Task Metadata */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/60 text-[11px] text-muted-foreground font-sans">
                  <div>
                    <span className="block text-[9px] uppercase">Due Date</span>
                    <span className="font-medium text-foreground flex items-center gap-1 mt-0.5"><Calendar className="h-3 w-3 text-primary dark:text-orchid" />{task.due_date ? formatDate(task.due_date) : 'No due date'}</span>
                  </div>
                  <div>
                    <span className="block text-[9px] uppercase">Est. / Logged</span>
                    <span className="font-medium text-foreground flex items-center gap-1 mt-0.5 tabular-nums-lining"><Clock className="h-3 w-3 text-primary dark:text-orchid" />{task.logged_hours || 0} / {task.estimated_hours} hrs</span>
                  </div>
                  <div>
                    <span className="block text-[9px] uppercase">Priority</span>
                    <Badge className={`text-[9px] py-0 px-1.5 mt-0.5 ${priorityColors[task.priority]}`}>{task.priority}</Badge>
                  </div>
                </div>

                {/* Actions */}
                <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                  {onUpdateTaskStatus ? (
                    <Select
                      value={task.status}
                      onValueChange={(val: TaskStatus) => {
                        const progMap: Record<TaskStatus, number> = {
                          Pending: 0,
                          'In Progress': Math.max(30, task.progress),
                          Review: Math.max(90, task.progress),
                          Completed: 100,
                          Blocked: task.progress,
                          Paused: task.progress,
                          Cancelled: task.progress
                        };
                        onUpdateTaskStatus(task.id, val, progMap[val]);
                      }}
                    >
                      <SelectTrigger className={`h-8 w-32 text-[10px] font-semibold border ${taskStatusColors[task.status]}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Pending" className="text-[11px]">Pending</SelectItem>
                        <SelectItem value="In Progress" className="text-[11px]">In Progress</SelectItem>
                        <SelectItem value="Review" className="text-[11px]">Review</SelectItem>
                        <SelectItem value="Blocked" className="text-[11px]">Blocked</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : <div />}
                  <Button
                    variant="default"
                    size="sm"
                    className="h-8 text-xs font-semibold gap-1.5 px-4"
                    onClick={() => onSubmitWorkLog(task)}
                  >
                    <Send className="h-3.5 w-3.5" /> Submit Work Log
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}

          {getFilteredList().length === 0 && (
            <div className="md:col-span-2 text-center py-12 border border-dashed border-border rounded-xl bg-card/40">
              <CheckCircle2 className="h-8 w-8 text-primary dark:text-orchid mx-auto mb-2 opacity-60" />
              <p className="text-sm font-semibold text-foreground">No tasks assigned to {currentEmployee || 'you'} in this section</p>
              <p className="text-xs text-muted-foreground mt-1">Select another tab or ask a project manager to assign tasks under Milestones & Tasks.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── 2. WORK LOG SUBMISSION DRAWER / DIALOG ──
interface WorkLogSubmissionProps {
  task: TaskItem | null;
  projectTitle?: string;
  currentEmployee?: string;
  teamMembers?: any[];
  milestones?: Milestone[];
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (logData: Partial<WorkLog>) => Promise<void> | void;
}

export function WorkLogSubmissionDrawer({
  task,
  projectTitle,
  currentEmployee,
  teamMembers = [],
  milestones = [],
  isOpen,
  onClose,
  onSubmit
}: WorkLogSubmissionProps) {
  const [workCompleted, setWorkCompleted] = useState('');
  const [progressAfter, setProgressAfter] = useState<number>(50);
  const [hoursSpent, setHoursSpent] = useState<string>('4');
  const [filesModifiedStr, setFilesModifiedStr] = useState('');
  const [blockers, setBlockers] = useState('');
  const [attachmentLink, setAttachmentLink] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (task && isOpen) {
      let active = true
      queueMicrotask(() => {
        if (!active) return
        setProgressAfter(Math.min(100, (task.progress || 0) + 25));
        setWorkCompleted('');
        setHoursSpent('4');
        setFilesModifiedStr('');
        setBlockers('');
        setAttachmentLink('');
      })
      return () => {
        active = false
      }
    }
  }, [task, isOpen]);

  if (!task) return null;

  const resolvedEmployee = currentEmployee?.trim() || parseAssignees(task.assigned_to)[0] || 'Team Member';
  const matchedMember = teamMembers.find(m => m.name?.toLowerCase() === resolvedEmployee.toLowerCase());
  const resolvedRate = Number(matchedMember?.hourly_rate) || DEFAULT_EMPLOYEE_RATES[resolvedEmployee]?.rate || 500;
  const resolvedMilestoneTitle = task.milestone_title || milestones.find(m => m.id === task.milestone_id)?.title || 'General';
  const parsedHours = Math.max(0, parseFloat(hoursSpent) || 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workCompleted.trim()) return;

    const filesArray = filesModifiedStr
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    const attachmentsList = attachmentLink.trim() ? [
      { name: attachmentLink.split('/').pop() || 'Attachment', url: attachmentLink.trim(), type: 'drive' as const }
    ] : [];

    setSubmitting(true);
    try {
      await onSubmit({
        task_id: task.id,
        task_title: task.title,
        milestone_id: task.milestone_id,
        milestone_title: resolvedMilestoneTitle,
        employee_id: matchedMember?.id,
        employee_name: resolvedEmployee,
        work_completed: workCompleted.trim(),
        progress_before: task.progress || 0,
        progress_after: Math.min(100, Math.max(task.progress || 0, progressAfter)),
        hours_spent: parsedHours,
        hourly_rate: resolvedRate,
        calculated_cost: parsedHours * resolvedRate,
        files_modified: filesArray,
        blockers: blockers.trim() || undefined,
        attachments: attachmentsList
      });

      setWorkCompleted('');
      setFilesModifiedStr('');
      setBlockers('');
      setAttachmentLink('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open && !submitting) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
            <Send className="h-4 w-4 text-primary dark:text-orchid" />
            Submit Work Log for "{task.title}"
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs pt-2">
          {/* Readonly Summary Card */}
          <div className="bg-muted/40 p-3 rounded-lg border border-border space-y-1.5 font-sans tabular-nums-lining">
            <div className="flex justify-between"><span className="text-muted-foreground">Project:</span> <span className="text-foreground font-semibold">{projectTitle || 'Project Workspace'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Milestone:</span> <span className="text-foreground">{resolvedMilestoneTitle}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Submitted By:</span> <span className="text-foreground">{resolvedEmployee} ({formatCurrency(resolvedRate)}/hr)</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Current Task Progress:</span> <span className="text-primary dark:text-orchid font-bold">{task.progress}%</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Estimated Hours:</span> <span className="text-foreground">{task.estimated_hours} Hours</span></div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Today's Work Completed *</Label>
            <Textarea
              placeholder="Describe actual work finished (e.g. Completed responsive table, added GST calculations, implemented PDF download)..."
              value={workCompleted}
              onChange={e => setWorkCompleted(e.target.value)}
              required
              className="h-24 text-xs bg-muted/20 border-border"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Progress After (%)</Label>
              <Input
                type="number"
                min={task.progress}
                max={100}
                value={progressAfter}
                onChange={e => setProgressAfter(Number(e.target.value))}
                className="h-8 text-xs bg-muted/20 border-border font-sans tabular-nums-lining font-bold text-foreground"
              />
              <p className="text-[10px] text-muted-foreground">Progress Before: {task.progress}%</p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Time Spent Today (Hours) *</Label>
              <Input
                type="number"
                step="0.5"
                min="0.5"
                max="24"
                value={hoursSpent}
                onChange={e => setHoursSpent(e.target.value)}
                required
                className="h-8 text-xs bg-muted/20 border-border font-sans tabular-nums-lining"
              />
              <p className="text-[10px] text-muted-foreground">Est. Labor Cost: {formatCurrency(parsedHours * resolvedRate)}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Files Modified (Comma separated, optional)</Label>
            <Input
              placeholder="e.g. Invoice.tsx, InvoiceTable.tsx, InvoiceService.ts"
              value={filesModifiedStr}
              onChange={e => setFilesModifiedStr(e.target.value)}
              className="h-8 text-xs bg-muted/20 border-border font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Blockers / Dependencies (Optional)</Label>
            <Input
              placeholder="e.g. Waiting for API credentials."
              value={blockers}
              onChange={e => setBlockers(e.target.value)}
              className="h-8 text-xs bg-muted/20 border-border"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Attachment Link / Drive / GitHub PR (Optional)</Label>
            <Input
              placeholder="https://drive.google.com/... or https://github.com/..."
              value={attachmentLink}
              onChange={e => setAttachmentLink(e.target.value)}
              className="h-8 text-xs bg-muted/20 border-border"
            />
          </div>

          <DialogFooter className="gap-2 pt-2 border-t border-border">
            <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={submitting} className="h-8 text-xs">
              Cancel
            </Button>
            <Button variant="default" size="sm" type="submit" disabled={submitting || !workCompleted.trim()} className="h-8 text-xs font-semibold px-6">
              {submitting ? 'Submitting...' : 'Submit Work Log for Approval'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── 3. MANAGER APPROVALS QUEUE ──
interface ManagerApprovalsProps {
  workLogs: WorkLog[];
  tasks?: TaskItem[];
  milestones?: Milestone[];
  onApprove: (logId: string) => Promise<void> | void;
  onRequestChanges: (logId: string, feedback: string) => Promise<void> | void;
  onReject: (logId: string) => Promise<void> | void;
}

export function ManagerApprovalsQueue({
  workLogs,
  tasks = [],
  milestones = [],
  onApprove,
  onRequestChanges,
  onReject
}: ManagerApprovalsProps) {
  const [selectedLog, setSelectedLog] = useState<WorkLog | null>(null);
  const [feedback, setFeedback] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const { toast } = useToast();

  const pendingLogs = workLogs.filter(w => w.status === 'Pending');
  const reviewedLogs = workLogs.filter(w => w.status !== 'Pending');

  const resolveTaskTitle = (log: WorkLog) => log.task_title || tasks.find(t => t.id === log.task_id)?.title || 'Task';
  const resolveMilestoneTitle = (log: WorkLog) => log.milestone_title || milestones.find(m => m.id === log.milestone_id)?.title || 'General';

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-amber-500/10 p-4 rounded-xl border border-amber-500/25 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-700 dark:text-amber-400 font-bold">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground">Manager Work Log Approvals Queue</h3>
            <p className="text-xs text-muted-foreground">Task progress and project analytics update ONLY after explicit approval.</p>
          </div>
        </div>
        <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 text-xs px-3 py-1 font-semibold tabular-nums-lining">
          {pendingLogs.length} Pending Review
        </Badge>
      </div>

      {/* Pending Work Logs Section */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">Work Logs Awaiting Approval</h4>

        <div className="grid grid-cols-1 gap-3">
          {pendingLogs.map(log => {
            const isBusy = busyId === log.id;
            return (
              <Card key={log.id} className="bg-card border-primary/25 shadow-xs">
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge className="bg-orchid-soft text-primary dark:text-orchid border-orchid/25 text-[10px]">{log.employee_name}</Badge>
                      <span className="text-xs font-bold text-foreground">{resolveTaskTitle(log)}</span>
                      <span className="text-[10px] text-muted-foreground">· {resolveMilestoneTitle(log)}</span>
                    </div>
                    <span className="text-[11px] text-muted-foreground font-sans tabular-nums-lining">
                      Submitted {new Date(log.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  <div className="text-xs space-y-2">
                    <div className="bg-muted/40 p-2.5 rounded border border-border">
                      <span className="text-[10px] text-muted-foreground uppercase block font-semibold">Work Completed</span>
                      <p className="text-foreground font-medium mt-0.5">{log.work_completed}</p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-sans tabular-nums-lining">
                      <div className="bg-muted/30 p-2 rounded border border-border/50">
                        <span className="text-[9px] text-muted-foreground uppercase block">Progress Impact</span>
                        <span className="text-primary dark:text-orchid font-bold">{log.progress_before}% → {log.progress_after}%</span>
                      </div>
                      <div className="bg-muted/30 p-2 rounded border border-border/50">
                        <span className="text-[9px] text-muted-foreground uppercase block">Logged Time</span>
                        <span className="text-foreground font-bold">{log.hours_spent} Hours</span>
                      </div>
                      <div className="bg-muted/30 p-2 rounded border border-border/50">
                        <span className="text-[9px] text-muted-foreground uppercase block">Hourly Rate</span>
                        <span className="text-foreground font-bold">{formatCurrency(log.hourly_rate)}/hr</span>
                      </div>
                      <div className="bg-muted/30 p-2 rounded border border-border/50">
                        <span className="text-[9px] text-muted-foreground uppercase block">Calculated Cost</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold">{formatCurrency(log.calculated_cost)}</span>
                      </div>
                    </div>

                    {log.files_modified && log.files_modified.length > 0 && (
                      <div>
                        <span className="text-[10px] text-muted-foreground uppercase font-semibold">Files Modified: </span>
                        <span className="font-mono text-primary dark:text-orchid">{log.files_modified.join(', ')}</span>
                      </div>
                    )}

                    {log.attachments && log.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {log.attachments.map((att, idx) => (
                          <a key={idx} href={att.url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-primary dark:text-orchid hover:underline">
                            <Paperclip className="inline-block size-4 shrink-0 align-text-bottom" /> {att.name || att.url}
                          </a>
                        ))}
                      </div>
                    )}

                    {log.blockers && (
                      <div className="p-2 rounded bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-400 text-[11px] flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span><strong>Blocker:</strong> {log.blockers}</span>
                      </div>
                    )}
                  </div>

                  {/* Actions Row */}
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      className="h-8 text-xs text-red-700 dark:text-red-400 border-red-500/25 hover:bg-red-500/10"
                      onClick={async () => {
                        setBusyId(log.id);
                        try {
                          await onReject(log.id);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                    >
                      Reject
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isBusy}
                      className="h-8 text-xs text-amber-700 dark:text-amber-400 border-amber-500/25 hover:bg-amber-500/10"
                      onClick={() => setSelectedLog(log)}
                    >
                      Request Changes
                    </Button>
                    <Button
                      variant="default"
                      size="sm"
                      disabled={isBusy}
                      className="h-8 text-xs font-semibold px-5 gap-1"
                      onClick={async () => {
                        setBusyId(log.id);
                        try {
                          await onApprove(log.id);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                    >
                      <Check className="h-4 w-4" /> {isBusy ? 'Approving...' : 'Approve Deliverable'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}

          {pendingLogs.length === 0 && (
            <div className="text-center py-8 border border-dashed border-border rounded-xl bg-card/30">
              <CheckCircle2 className="h-8 w-8 text-emerald-700 dark:text-emerald-400 mx-auto mb-2 opacity-80" />
              <p className="text-sm font-semibold text-foreground">All work logs reviewed!</p>
              <p className="text-xs text-muted-foreground">New submitted work logs from employees will appear here for manager sign-off.</p>
            </div>
          )}
        </div>
      </div>

      {/* Reviewed History Section */}
      <div className="space-y-3 pt-4 border-t border-border">
        <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Recently Reviewed Logs</h4>

        <div className="border border-border rounded-xl overflow-hidden bg-card">
          <Table scrollLabel="Work log history" className="text-xs min-w-[750px]">
            <TableHeader>
              <TableRow className="border-b border-border text-muted-foreground uppercase tracking-wider text-[10px] bg-muted/30 hover:bg-muted/30">
                <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[130px] h-auto text-[10px]">Employee</TableHead>
                <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[150px] h-auto text-[10px]">Task</TableHead>
                <TableHead className="text-left py-2.5 px-3 font-semibold min-w-[200px] h-auto text-[10px]">Work Summary</TableHead>
                <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[140px] h-auto text-[10px]">Hours & Cost</TableHead>
                <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[120px] h-auto text-[10px]">Reviewer</TableHead>
                <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[110px] h-auto text-[10px]">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reviewedLogs.map(log => (
                <TableRow key={log.id} className="border-b border-border hover:bg-muted/40">
                  <TableCell className="py-2.5 px-3 font-semibold text-primary dark:text-orchid">{log.employee_name}</TableCell>
                  <TableCell className="py-2.5 px-3 font-semibold text-foreground">{resolveTaskTitle(log)}</TableCell>
                  <TableCell className="py-2.5 px-3 text-muted-foreground max-w-xs">
                    <p className="truncate">{log.work_completed}</p>
                    {log.reviewer_feedback && <p className="text-[10px] text-amber-700 dark:text-amber-400 truncate">Feedback: {log.reviewer_feedback}</p>}
                  </TableCell>
                  <TableCell className="py-2.5 px-3 font-sans tabular-nums-lining">
                    <span>{log.hours_spent} hrs</span> · <span className="text-emerald-700 dark:text-emerald-400 font-bold">{formatCurrency(log.calculated_cost)}</span>
                  </TableCell>
                  <TableCell className="py-2.5 px-3 text-muted-foreground">{log.reviewed_by || 'Admin Manager'}</TableCell>
                  <TableCell className="py-2.5 px-3">
                    <Badge variant="outline" className={`text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize ${
                      log.status === 'Approved'
                        ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                        : log.status === 'Changes Requested'
                        ? 'text-amber-700 dark:text-amber-400 bg-amber-500/10 border-amber-500/25'
                        : 'text-red-700 dark:text-red-400 bg-red-500/10 border-red-500/25'
                    }`}>
                      {log.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
              {reviewedLogs.length === 0 && (
                <TableRow><TableCell colSpan={6} className="text-center py-6 text-muted-foreground italic">No reviewed logs yet.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Request Changes Modal */}
      <Dialog open={!!selectedLog} onOpenChange={open => { if (!open) setSelectedLog(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-foreground">Request Changes for {selectedLog?.employee_name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs py-2">
            <p className="text-muted-foreground">Provide clear feedback on what needs to be revised before approval:</p>
            <Textarea
              placeholder="e.g. Please upload unit tests or fix GST percentage calculation for B2B invoices..."
              value={feedback}
              onChange={e => setFeedback(e.target.value)}
              className="h-20 text-xs bg-muted/20 border-border"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setSelectedLog(null)}>Cancel</Button>
            <Button
              variant="default"
              size="sm"
              disabled={!feedback.trim()}
              onClick={async () => {
                if (selectedLog) {
                  await onRequestChanges(selectedLog.id, feedback.trim());
                  setSelectedLog(null);
                  setFeedback('');
                  toast({ title: 'Requested changes sent to employee' });
                }
              }}
            >
              Send Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── 4. MILESTONE & TASK TREE VIEW ──
interface MilestonesTaskTreeProps {
  milestones: Milestone[];
  tasks: TaskItem[];
  teamMembers?: any[];
  onAddMilestone?: (milestone: Partial<Milestone>) => Promise<void> | void;
  onUpdateMilestoneStatus?: (milestoneId: string, status: Milestone['status']) => Promise<void> | void;
  onDeleteMilestone?: (milestoneId: string) => Promise<void> | void;
  onAddTask: (task: Partial<TaskItem>) => Promise<void> | void;
  onEditTask?: (taskId: string, updates: Partial<TaskItem>) => Promise<void> | void;
  onDeleteTask?: (taskId: string) => Promise<void> | void;
  onUpdateTaskStatus: (taskId: string, newStatus: TaskStatus, newProgress: number) => Promise<void> | void;
}

export function MilestonesTaskTree({
  milestones,
  tasks,
  teamMembers = [],
  onAddMilestone,
  onUpdateMilestoneStatus,
  onDeleteMilestone,
  onAddTask,
  onEditTask,
  onDeleteTask,
  onUpdateTaskStatus
}: MilestonesTaskTreeProps) {
  const [showAddMilestone, setShowAddMilestone] = useState(false);
  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [milestoneDesc, setMilestoneDesc] = useState('');

  const [showTaskModal, setShowTaskModal] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [selectedAssignees, setSelectedAssignees] = useState<string[]>([]);
  const [milestoneId, setMilestoneId] = useState<string>(milestones[0]?.id || 'none');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('High');
  const [estHours, setEstHours] = useState('8');
  const [savingTask, setSavingTask] = useState(false);
  const [savingMilestone, setSavingMilestone] = useState(false);

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (milestones.length > 0 && (milestoneId === 'none' || !milestones.some(m => m.id === milestoneId))) {
        setMilestoneId(milestones[0].id);
      } else if (milestones.length === 0) {
        setMilestoneId('none');
      }
    })
    return () => {
      active = false
    }
  }, [milestones]);

  const toggleAssignee = (name: string) => {
    setSelectedAssignees(prev =>
      prev.includes(name) ? prev.filter(a => a !== name) : [...prev, name]
    );
  };

  const openCreateTask = (defaultMilestoneId?: string) => {
    setEditingTaskId(null);
    setTaskTitle('');
    setTaskDesc('');
    setSelectedAssignees([]);
    setMilestoneId(defaultMilestoneId || milestones[0]?.id || 'none');
    setDueDate('');
    setPriority('Medium');
    setEstHours('8');
    setShowTaskModal(true);
  };

  const openEditTask = (t: TaskItem) => {
    setEditingTaskId(t.id);
    setTaskTitle(t.title);
    setTaskDesc(t.description || '');
    setSelectedAssignees(parseAssignees(t.assigned_to).filter(a => a !== 'Unassigned'));
    setMilestoneId(t.milestone_id && milestones.some(m => m.id === t.milestone_id) ? t.milestone_id : 'none');
    setDueDate(t.due_date || '');
    setPriority(t.priority || 'Medium');
    setEstHours(String(t.estimated_hours ?? 8));
    setShowTaskModal(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;

    const resolvedMilestoneId = milestoneId && milestoneId !== 'none' ? milestoneId : undefined;
    const selectedM = resolvedMilestoneId ? milestones.find(m => m.id === resolvedMilestoneId) : undefined;
    const finalAssignee = selectedAssignees.length > 0
      ? selectedAssignees.join(',')
      : (teamMembers[0]?.name || 'Unassigned');

    setSavingTask(true);
    try {
      if (editingTaskId && onEditTask) {
        await onEditTask(editingTaskId, {
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          assigned_to: finalAssignee,
          milestone_id: resolvedMilestoneId,
          milestone_title: selectedM?.title || 'General',
          due_date: dueDate || undefined,
          priority,
          estimated_hours: parseFloat(estHours) || 0
        });
      } else {
        await onAddTask({
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          assigned_to: finalAssignee,
          milestone_id: resolvedMilestoneId,
          milestone_title: selectedM?.title || 'General',
          due_date: dueDate || undefined,
          priority,
          estimated_hours: parseFloat(estHours) || 0,
          logged_hours: 0,
          status: 'Pending',
          progress: 0
        });
      }
      setShowTaskModal(false);
    } finally {
      setSavingTask(false);
    }
  };

  const handleCreateMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!milestoneTitle.trim() || !onAddMilestone) return;
    setSavingMilestone(true);
    try {
      await onAddMilestone({
        title: milestoneTitle.trim(),
        description: milestoneDesc.trim() || undefined,
        status: 'Pending',
        order_index: milestones.length + 1
      });
      setMilestoneTitle('');
      setMilestoneDesc('');
      setShowAddMilestone(false);
    } finally {
      setSavingMilestone(false);
    }
  };

  const taskFieldId = useId();
  const milestoneIds = new Set(milestones.map(m => m.id));
  const unassignedTasks = tasks.filter(t => !t.milestone_id || !milestoneIds.has(t.milestone_id));

  const renderTaskRow = (t: TaskItem) => (
    <div key={t.id} className={layout.taskRow}>
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="min-w-0 font-semibold text-foreground [overflow-wrap:anywhere]">{t.title}</span>
          <Badge className={`text-[9px] py-0 px-1.5 ${priorityColors[t.priority] || priorityColors.Medium}`}>{t.priority}</Badge>
          <span className="text-[11px] font-sans tabular-nums-lining font-semibold text-primary dark:text-orchid">{t.progress || 0}%</span>
        </div>
        {t.description && <p className="text-[11px] text-muted-foreground line-clamp-1">{t.description}</p>}
      </div>

      {/* Metadata Items */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-muted-foreground">
          <User className="h-3 w-3 text-primary dark:text-orchid shrink-0" />
          {parseAssignees(t.assigned_to).map((name, i) => (
            <span key={i} className="min-w-0 max-w-full break-all text-orchid font-medium bg-orchid-soft border border-orchid/25 rounded px-1.5 py-0.5 text-xs">{name}</span>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Calendar className="h-3 w-3 text-primary dark:text-orchid" />
          <span>{t.due_date ? formatDate(t.due_date) : 'No due date'}</span>
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground tabular-nums-lining">
          <Clock className="h-3 w-3 text-primary dark:text-orchid" />
          <span>{t.logged_hours || 0}/{t.estimated_hours} hrs</span>
        </div>

      </div>
      <div className={layout.taskControls}>
        {/* Status Dropdown */}
        <Select
          value={t.status}
          onValueChange={(val: TaskStatus) => {
            const progMap: Record<TaskStatus, number> = {
              Pending: 0,
              'In Progress': 30,
              Review: 90,
              Completed: 100,
              Blocked: t.progress,
              Paused: t.progress,
              Cancelled: t.progress
            };
            onUpdateTaskStatus(t.id, val, progMap[val]);
          }}
        >
          <SelectTrigger aria-label="Task status" className={`h-9 min-w-0 w-full text-xs font-semibold border ${taskStatusColors[t.status]}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Pending" className="text-[11px]">Pending (0%)</SelectItem>
            <SelectItem value="In Progress" className="text-[11px]">In Progress (30%)</SelectItem>
            <SelectItem value="Review" className="text-[11px]">Review (90%)</SelectItem>
            <SelectItem value="Completed" className="text-[11px]">Completed (100%)</SelectItem>
            <SelectItem value="Blocked" className="text-[11px]">Blocked</SelectItem>
            <SelectItem value="Paused" className="text-[11px]">Paused</SelectItem>
          </SelectContent>
        </Select>

        {onEditTask && (
          <Button variant="ghost" size="icon" className="size-9 shrink-0 text-muted-foreground hover:text-orchid" onClick={() => openEditTask(t)} aria-label="Edit task" title="Edit task">
            <Edit className="h-3.5 w-3.5" />
          </Button>
        )}
        {onDeleteTask && (
          <Button variant="ghost" size="icon" className="size-9 shrink-0 text-destructive hover:bg-destructive/10" onClick={() => onDeleteTask(t.id)} aria-label="Delete task" title="Delete task">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-foreground">Project Milestones & Task Breakdown</h4>
          <p className="text-[11px] text-muted-foreground mt-0.5">Hierarchical execution map: Project → Milestones → Tasks → Assignees</p>
        </div>
        <FormActions className={layout.treeActions}>
          {onAddMilestone && (
            <Button variant="outline" size="sm" onClick={() => setShowAddMilestone(true)} className="h-8 text-xs font-medium border-border text-foreground hover:bg-muted gap-1.5 shadow-none">
              <Plus className="h-3.5 w-3.5" /> Add Milestone
            </Button>
          )}
          <Button size="sm" onClick={() => openCreateTask()} className="h-8 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none">
            <Plus className="h-3.5 w-3.5" /> Add Task
          </Button>
        </FormActions>
      </div>

      {/* Milestones List */}
      <div className="space-y-4">
        {milestones.map(m => {
          const milestoneTasks = tasks.filter(t => t.milestone_id === m.id);
          const milestoneProgress = getMilestoneProgressPct(m, tasks);

          return (
            <div key={m.id} className="border border-border rounded-xl bg-card overflow-hidden">
              {/* Milestone Banner */}
              <div className={layout.milestoneBanner}>
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className={`size-8 shrink-0 rounded-lg border flex items-center justify-center text-xs font-semibold tabular-nums-lining ${m.status === 'Completed' ? 'bg-lime-brand/15 text-lime-text border-lime-brand/30' : 'bg-orchid-soft text-orchid border-orchid/25'}`}>
                    {m.order_index}
                  </div>
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <h4 className="text-sm font-semibold text-foreground">{m.title}</h4>
                    {m.description && <p className="text-[11px] text-muted-foreground">{m.description}</p>}
                  </div>
                </div>

                <div className={layout.milestoneControls}>
                  <div className="min-w-0 space-y-1">
                    <div className="flex justify-between text-[11px] text-muted-foreground font-sans">
                      <span>Progress</span>
                      <span className="text-foreground font-semibold tabular-nums-lining">{milestoneProgress}%</span>
                    </div>
                    <Progress aria-label={m.title + " progress"} value={milestoneProgress} className="h-1.5 bg-secondary" />
                  </div>
                  {onUpdateMilestoneStatus ? (
                    <Select value={m.status} onValueChange={(v: Milestone['status']) => onUpdateMilestoneStatus(m.id, v)}>
                      <SelectTrigger aria-label="Milestone status" className={`h-9 min-w-0 w-full text-xs font-medium border shadow-none ${milestoneStatusColors[m.status] || milestoneStatusColors.Pending}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Pending" className="text-[11px]">Pending</SelectItem>
                        <SelectItem value="In Progress" className="text-[11px]">In Progress</SelectItem>
                        <SelectItem value="Completed" className="text-[11px]">Completed</SelectItem>
                        <SelectItem value="Blocked" className="text-[11px]">Blocked</SelectItem>
                        <SelectItem value="Paused" className="text-[11px]">Paused</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <Badge className={`text-[10px] ${milestoneStatusColors[m.status] || milestoneStatusColors.Pending}`}>
                      {m.status}
                    </Badge>
                  )}
                  <div className={layout.milestoneActions}>
                  <Button variant="outline" size="sm" className="min-w-0 font-semibold text-orchid" onClick={() => openCreateTask(m.id)}>
                    <Plus className="size-4" aria-hidden="true" /> Add task
                  </Button>
                  {onDeleteMilestone && (
                    <Button variant="ghost" size="icon" className="size-9 shrink-0 border border-border text-destructive hover:bg-destructive/10" onClick={() => onDeleteMilestone(m.id)} aria-label="Delete milestone" title="Delete milestone">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  </div>
                </div>
              </div>

              {/* Tasks List inside Milestone */}
              <div className="p-3 space-y-2">
                {milestoneTasks.map(renderTaskRow)}
                {milestoneTasks.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-2">No tasks in this milestone yet.</p>
                )}
              </div>
            </div>
          );
        })}

        {unassignedTasks.length > 0 && (
          <div className="border border-border rounded-xl bg-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/60 p-3.5">
              <div>
                <h4 className="text-sm font-bold text-foreground">General Tasks</h4>
                <p className="text-[10px] text-muted-foreground">Tasks not linked to a specific milestone</p>
              </div>
              <Badge className="text-[10px] bg-muted text-foreground border-border">{unassignedTasks.length} Tasks</Badge>
            </div>
            <div className="p-3 space-y-2">
              {unassignedTasks.map(renderTaskRow)}
            </div>
          </div>
        )}

        {milestones.length === 0 && unassignedTasks.length === 0 && (
          <div className="text-center py-10 border border-dashed border-border rounded-xl bg-card/30 space-y-2">
            <Layers className="h-8 w-8 text-primary/60 dark:text-orchid/60 mx-auto" />
            <p className="text-sm font-semibold text-foreground">No milestones or tasks yet</p>
            <p className="text-xs text-muted-foreground">Create your first milestone or task to start tracking execution in real time.</p>
          </div>
        )}
      </div>

      {/* Add Milestone Dialog */}
      <Dialog open={showAddMilestone} onOpenChange={setShowAddMilestone}>
        <DialogContent className="max-w-md p-4 sm:p-6" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-foreground">Create Project Milestone</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateMilestone} className="space-y-3 text-xs py-2">
            <div className="space-y-1">
              <Label htmlFor={taskFieldId + "-milestone-title"}>Milestone Title *</Label>
              <Input id={taskFieldId + "-milestone-title"} placeholder="e.g. Phase 1: UI/UX & Architecture" value={milestoneTitle} onChange={e => setMilestoneTitle(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor={taskFieldId + "-milestone-description"}>Description</Label>
              <Textarea id={taskFieldId + "-milestone-description"} placeholder="Key deliverables for this checkpoint..." value={milestoneDesc} onChange={e => setMilestoneDesc(e.target.value)} className="h-16 text-xs" />
            </div>
            <DialogFooter className="pt-2 gap-2">
              <Button variant="outline" size="sm" type="button" onClick={() => setShowAddMilestone(false)}>Cancel</Button>
              <Button size="sm" type="submit" disabled={savingMilestone || !milestoneTitle.trim()} className="font-semibold bg-primary text-primary-foreground hover:bg-primary/90">
                {savingMilestone ? 'Creating...' : 'Create Milestone'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Task Dialog */}
      <Dialog open={showTaskModal} onOpenChange={setShowTaskModal}>
        <DialogContent className={layout.taskDialog} aria-describedby={undefined}>
          <DialogHeader className={layout.taskHeader}>
            <DialogTitle className="font-semibold leading-snug text-foreground">
              {editingTaskId ? 'Edit task' : 'Create & assign task'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveTask} className={layout.taskForm}>
            <div className={layout.taskBody}>
            <div className="space-y-1">
              <Label htmlFor={taskFieldId + "-title"}>Task title *</Label>
              <Input id={taskFieldId + "-title"} placeholder="e.g. Invoice Module" value={taskTitle} onChange={e => setTaskTitle(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor={taskFieldId + "-description"}>Description</Label>
              <Textarea id={taskFieldId + "-description"} placeholder="Implement Invoice Creation, PDF Export, Razorpay Integration" value={taskDesc} onChange={e => setTaskDesc(e.target.value)} className="min-h-20 resize-y" />
            </div>
            <div className={layout.taskPair}>
              <div className="space-y-1">
                <Label htmlFor={taskFieldId + "-milestone"}>Milestone</Label>
                <Select value={milestoneId} onValueChange={setMilestoneId}>
                  <SelectTrigger id={taskFieldId + "-milestone"} className="min-w-0"><SelectValue placeholder="Select milestone" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs">General (No Milestone)</SelectItem>
                    {milestones.map(m => (
                      <SelectItem key={m.id} value={m.id} className="text-xs">{m.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <fieldset className="min-w-0 space-y-1">
                <legend className="text-sm font-medium">Assigned employees <span className="text-xs font-normal text-muted-foreground">· Select any</span></legend>
                <div className={layout.assigneeList}>
                  {teamMembers && teamMembers.length > 0 ? (
                    teamMembers.map((m: any) => (
                      <label key={m.id || m.name} className={layout.assignee}>
                        <Checkbox
                          aria-label={m.name}
                          className="shrink-0"
                          checked={selectedAssignees.includes(m.name)}
                          onCheckedChange={() => toggleAssignee(m.name)}
                        />
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          <span className="block font-medium text-foreground">{m.name}</span>
                          <span className="block text-xs text-muted-foreground">{m.role || 'Member'}</span>
                        </span>
                      </label>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground px-1">No team members added yet</p>
                  )}
                </div>
                {selectedAssignees.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {selectedAssignees.map(a => (
                      <span key={a} className="max-w-full rounded border border-orchid/25 bg-orchid-soft px-1.5 py-0.5 text-xs font-medium text-orchid [overflow-wrap:anywhere]">{a}</span>
                    ))}
                  </div>
                )}
              </fieldset>
            </div>
            <div className={layout.taskSchedule}>
              <div className="space-y-1">
                <Label htmlFor={taskFieldId + "-priority"}>Priority</Label>
                <Select value={priority} onValueChange={(v: PriorityLevel) => setPriority(v)}>
                  <SelectTrigger id={taskFieldId + "-priority"} className="min-w-0"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Low">Low</SelectItem>
                    <SelectItem value="Medium">Medium</SelectItem>
                    <SelectItem value="High">High</SelectItem>
                    <SelectItem value="Urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor={taskFieldId + "-date"}>Due date</Label>
                <Input id={taskFieldId + "-date"} type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="min-w-0" />
              </div>
              <div className="space-y-1">
                <Label htmlFor={taskFieldId + "-hours"}>Est. hours</Label>
                <Input id={taskFieldId + "-hours"} type="number" min="0" step="0.5" value={estHours} onChange={e => setEstHours(e.target.value)} className="min-w-0" />
              </div>
            </div>
            </div>
            <FormActions className={layout.taskFooter}>
              <Button variant="outline" size="sm" type="button" onClick={() => setShowTaskModal(false)}>Cancel</Button>
              <Button size="sm" type="submit" disabled={savingTask || !taskTitle.trim()} className="font-semibold bg-primary text-primary-foreground hover:bg-primary/90">
                {savingTask ? 'Saving...' : editingTaskId ? 'Save changes' : 'Create task'}
              </Button>
            </FormActions>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── 5. PROJECT ANALYTICS DASHBOARD ──
interface ProjectAnalyticsProps {
  analytics: ProjectAnalytics;
  budgetModeLabel?: string;
  hasApprovedWorkLogs: boolean;
}

export function ProjectAnalyticsDashboard({ analytics, budgetModeLabel = 'Fixed Client Contract', hasApprovedWorkLogs }: ProjectAnalyticsProps) {
  const isOverBudget = analytics.internal_cost > analytics.budget;
  const overBudgetAmount = Math.round((analytics.internal_cost - analytics.budget) * 100) / 100;
  const estHours = Math.round((analytics.estimated_hours || 0) * 100) / 100;
  const logHours = Math.round((analytics.logged_hours || 0) * 100) / 100;

  return (
    <div className="space-y-6">
      {/* Top Banner Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border-border min-w-0">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] text-muted-foreground uppercase font-semibold">Project Budget</p>
            <p className="text-xl font-bold text-primary dark:text-orchid truncate tabular-nums-lining">{formatCurrency(analytics.budget)}</p>
            <p className="text-[10px] text-muted-foreground">{budgetModeLabel}</p>
          </CardContent>
        </Card>

        <Card className="bg-card border-border min-w-0">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] text-muted-foreground uppercase font-semibold">Approved Labor Cost</p>
            <p className={`text-xl font-bold truncate tabular-nums-lining ${isOverBudget ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>{hasApprovedWorkLogs ? formatCurrency(analytics.internal_cost) : 'No data yet'}</p>
            <p className="text-[10px] text-muted-foreground">{hasApprovedWorkLogs ? 'Approved hours × employee rates' : 'Updates after work logs are approved'}</p>
          </CardContent>
        </Card>

        <Card className="bg-card border-border min-w-0">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] text-muted-foreground uppercase font-semibold">{isOverBudget ? 'Labor Cost Over Budget' : 'Project Budget Less Labor'}</p>
            <p className={`text-xl font-bold truncate tabular-nums-lining ${isOverBudget ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
              {!hasApprovedWorkLogs ? 'No data yet' : isOverBudget ? `-${formatCurrency(overBudgetAmount)}` : formatCurrency(analytics.remaining_budget)}
            </p>
            <p className={`text-[10px] tabular-nums-lining ${analytics.profitability_margin < 0 ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-muted-foreground'}`}>
              {!hasApprovedWorkLogs ? 'No approved work logs yet'
                : analytics.budget > 0 ? `${analytics.profitability_margin}% after approved labor only`
                : 'No project budget set'}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-card border-border min-w-0">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] text-muted-foreground uppercase font-semibold">Project Completion</p>
            <p className="text-xl font-bold text-foreground tabular-nums-lining">{analytics.overall_completion_pct}%</p>
            <p className="text-[10px] text-muted-foreground">Calculated from Tasks & Milestones</p>
          </CardContent>
        </Card>
      </div>

      {/* Deliverable Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="bg-card border-border p-4 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
              <CheckSquare className="h-4 w-4 text-primary dark:text-orchid" /> Task Execution Breakdown
            </h4>
            {analytics.blocked_tasks > 0 && (
              <span className="text-[10px] font-semibold text-red-700 dark:text-red-400 bg-red-500/10 border border-red-500/25 px-2 py-0.5 rounded-full">
                {analytics.blocked_tasks} Blocked
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3 text-center font-sans tabular-nums-lining">
            <div className="bg-muted/40 p-3 rounded-lg border border-border">
              <span className="text-[10px] text-muted-foreground uppercase block">Total Tasks</span>
              <span className="text-lg font-bold text-foreground">{analytics.total_tasks}</span>
            </div>
            <div className="bg-muted/40 p-3 rounded-lg border border-border">
              <span className="text-[10px] text-muted-foreground uppercase block">Completed</span>
              <span className="text-lg font-bold text-emerald-700 dark:text-emerald-400">{analytics.completed_tasks}</span>
            </div>
            <div className="bg-muted/40 p-3 rounded-lg border border-border">
              <span className="text-[10px] text-muted-foreground uppercase block">Pending</span>
              <span className="text-lg font-bold text-amber-700 dark:text-amber-400">{analytics.pending_tasks}</span>
            </div>
          </div>
          <div className="space-y-1 pt-2">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Task Completion Ratio</span>
              <span className="text-primary dark:text-orchid font-bold tabular-nums-lining">{analytics.total_tasks > 0 ? Math.round((analytics.completed_tasks / analytics.total_tasks) * 100) : 0}%</span>
            </div>
            <Progress value={analytics.total_tasks > 0 ? (analytics.completed_tasks / analytics.total_tasks) * 100 : 0} className="h-2 bg-muted" />
          </div>
        </Card>

        <Card className="bg-card border-border p-4 space-y-4 min-w-0">
          <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-primary dark:text-orchid" /> Hours & Work Log Summary
          </h4>
          <div className="grid grid-cols-2 gap-3 text-center font-sans tabular-nums-lining">
            <div className="bg-muted/40 p-3 rounded-lg border border-border">
              <span className="text-[10px] text-muted-foreground uppercase block">Estimated Hours</span>
              <span className="text-lg font-bold text-foreground">{estHours} hrs</span>
            </div>
            <div className="bg-muted/40 p-3 rounded-lg border border-border">
              <span className="text-[10px] text-muted-foreground uppercase block">Approved Logged Hours</span>
              <span className="text-lg font-bold text-primary dark:text-orchid">{logHours} hrs</span>
            </div>
          </div>
          <div className="space-y-1 pt-2">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Hour Consumption Ratio</span>
              <span className={`font-bold tabular-nums-lining ${estHours > 0 && logHours > estHours ? 'text-red-600 dark:text-red-400' : 'text-primary dark:text-orchid'}`}>
                {estHours > 0 ? Math.round((logHours / estHours) * 100) : 0}%
              </span>
            </div>
            <Progress value={estHours > 0 ? Math.min(100, (logHours / estHours) * 100) : 0} className="h-2 bg-muted" />
          </div>
        </Card>
      </div>
    </div>
  );
}

// ── 6. EMPLOYEE PRODUCTIVITY ANALYTICS CARD ──
export function EmployeeProductivityCard({ workLogs, tasks, teamMembers }: { workLogs: WorkLog[]; tasks: TaskItem[]; teamMembers?: any[] }) {
  const employeeMap = new Map<string, { name: string; rate: number; role: string }>();

  (teamMembers || []).forEach(t => {
    if (t?.name) {
      employeeMap.set(t.name.toLowerCase(), {
        name: t.name,
        rate: Number(t.hourly_rate) || 500,
        role: t.role || 'Team Member'
      });
    }
  });
  const employeesList = Array.from(employeeMap.values());

  const statsList = employeesList.map(emp => {
    const name = emp.name;
    const empTasks = tasks.filter(t => isAssignedTo(t, name));
    const completedTasks = empTasks.filter(t => t.status === 'Completed' || t.progress >= 100).length;
    const pendingTasks = empTasks.length - completedTasks;

    const empLogs = workLogs.filter(w => (w.employee_name || '').toLowerCase() === name.toLowerCase());
    const approvedLogs = empLogs.filter(w => w.status === 'Approved');
    const rejectedLogs = empLogs.filter(w => w.status === 'Rejected');

    const totalLoggedHours = Math.round(approvedLogs.reduce((sum, l) => sum + (Number(l.hours_spent) || 0), 0) * 100) / 100;
    const hourlyRate = emp.rate || DEFAULT_EMPLOYEE_RATES[name]?.rate || 500;
    const totalCostGenerated = Math.round(approvedLogs.reduce((sum, l) => sum + (Number(l.calculated_cost) || ((Number(l.hours_spent) || 0) * (Number(l.hourly_rate) || hourlyRate))), 0) * 100) / 100;

    const avgProgress = approvedLogs.length > 0
      ? Math.round(approvedLogs.reduce((sum, l) => sum + Math.max(0, (l.progress_after || 0) - (l.progress_before || 0)), 0) / approvedLogs.length)
      : 0;

    return {
      employee_name: name,
      assigned_tasks: empTasks.length,
      completed_tasks: completedTasks,
      pending_tasks: pendingTasks,
      work_logs_submitted: empLogs.length,
      work_logs_approved: approvedLogs.length,
      work_logs_rejected: rejectedLogs.length,
      avg_progress_per_day: avgProgress,
      total_logged_hours: totalLoggedHours,
      total_cost_generated: totalCostGenerated,
      hourly_rate: hourlyRate,
      role: emp.role
    };
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between bg-card p-3.5 rounded-xl border border-border gap-3 flex-wrap">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Employee Productivity & Costing Matrix</h4>
          <p className="text-[10px] text-muted-foreground mt-0.5">Evaluated based on completed deliverables, approved work logs, and team member hourly rates.</p>
        </div>
        <Badge className="bg-orchid-soft text-primary dark:text-orchid border-orchid/25 text-xs">Dynamic Team Rates Active</Badge>
      </div>

      <div className="border border-border rounded-xl overflow-hidden bg-card">
        <Table scrollLabel="Employee productivity" className="text-xs min-w-[850px]">
          <TableHeader>
            <TableRow className="border-b border-border text-muted-foreground uppercase tracking-wider text-[10px] bg-muted/30 hover:bg-muted/30">
              <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[150px] h-auto text-[10px]">Employee</TableHead>
              <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[110px] h-auto text-[10px]">Hourly Rate</TableHead>
              <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[110px] h-auto text-[10px]">Assigned Tasks</TableHead>
              <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[140px] h-auto text-[10px]">Completed / Pending</TableHead>
              <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[180px] h-auto text-[10px]">Work Logs (Sub / Appr / Rej)</TableHead>
              <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[130px] h-auto text-[10px]">Avg Log Progress</TableHead>
              <TableHead className="text-left py-2.5 px-3 font-semibold whitespace-nowrap min-w-[150px] h-auto text-[10px]">Approved Cost Generated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {statsList.map(s => (
              <TableRow key={s.employee_name} className="border-b border-border hover:bg-muted/40">
                <TableCell className="py-2.5 px-3">
                  <p className="font-bold text-foreground flex items-center gap-1.5 whitespace-nowrap">
                    <User className="h-3.5 w-3.5 text-primary dark:text-orchid" /> {s.employee_name}
                  </p>
                  <span className="text-[10px] text-muted-foreground whitespace-nowrap">{s.role}</span>
                </TableCell>
                <TableCell className="py-2.5 px-3 font-sans tabular-nums-lining font-semibold text-primary dark:text-orchid whitespace-nowrap">{formatCurrency(s.hourly_rate)}/hr</TableCell>
                <TableCell className="py-2.5 px-3 font-bold text-foreground whitespace-nowrap tabular-nums-lining">{s.assigned_tasks}</TableCell>
                <TableCell className="py-2.5 px-3 font-sans tabular-nums-lining whitespace-nowrap">
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold">{s.completed_tasks}</span> / <span className="text-amber-700 dark:text-amber-400 font-bold">{s.pending_tasks}</span>
                </TableCell>
                <TableCell className="py-2.5 px-3 font-sans tabular-nums-lining whitespace-nowrap">
                  <span>{s.work_logs_submitted}</span> / <span className="text-emerald-700 dark:text-emerald-400 font-bold">{s.work_logs_approved}</span> / <span className="text-red-700 dark:text-red-400 font-bold">{s.work_logs_rejected}</span>
                </TableCell>
                <TableCell className="py-2.5 px-3 font-bold text-emerald-700 dark:text-emerald-400 font-sans tabular-nums-lining whitespace-nowrap">+{s.avg_progress_per_day}% / log</TableCell>
                <TableCell className="py-2.5 px-3 font-sans tabular-nums-lining font-bold text-primary dark:text-orchid whitespace-nowrap">{formatCurrency(s.total_cost_generated)}</TableCell>
              </TableRow>
            ))}
            {statsList.length === 0 && (
              <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground italic">No team members or work logs recorded yet.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

// ── 7. PROJECT ACTIVITY TIMELINE ──
export function ProjectActivityTimeline({ items }: { items: ActivityTimelineItem[] }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Automatically Generated Project Activity Timeline</h4>
        <span className="text-[10px] text-muted-foreground">Real-time audit log of approvals, work submissions & milestone updates</span>
      </div>

      <div className="space-y-3 relative pl-4 border-l-2 border-primary/25 dark:border-orchid/30">
        {items.map(item => (
          <div key={item.id} className="relative flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-card p-3 transition-colors hover:border-orchid/30">
            <div className="absolute -left-[21px] top-3.5 h-3 w-3 rounded-full bg-primary dark:bg-orchid border-2 border-background" />

            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-sans tabular-nums-lining font-semibold text-primary dark:text-orchid">
                  {item.timestamp_text || (item.created_at ? new Date(item.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '')}
                </span>
                <span className="text-xs font-bold text-foreground">{item.action}</span>
                {item.task_title && <Badge className="text-[9px] bg-muted/60 border-border text-muted-foreground">{item.task_title}</Badge>}
              </div>
              {item.notes && <p className="text-xs text-muted-foreground">{item.notes}</p>}
            </div>

            <span className="text-[10px] text-muted-foreground font-medium shrink-0">{item.user_name}</span>
          </div>
        ))}

        {items.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-6 italic">No activity logged yet.</p>
        )}
      </div>
    </div>
  );
}

// ── 8. CLIENT PORTAL VIEW ──
export function ClientPortalView({
  projectTitle,
  projectProgress,
  milestones,
  tasks,
  announcements,
  canManageAnnouncements = false,
  onAddAnnouncement,
  onToggleAnnouncementVisibility,
  onDeleteAnnouncement
}: {
  projectTitle?: string;
  projectProgress: number;
  milestones: Milestone[];
  tasks: TaskItem[];
  announcements: ProjectAnnouncement[];
  canManageAnnouncements?: boolean;
  onAddAnnouncement?: (data: { title: string; content: string; visibility: 'Published to Client' | 'Internal Only' }) => Promise<void> | void;
  onToggleAnnouncementVisibility?: (id: string, nextVisibility: 'Published to Client' | 'Internal Only') => Promise<void> | void;
  onDeleteAnnouncement?: (id: string) => Promise<void> | void;
}) {
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annVis, setAnnVis] = useState<'Published to Client' | 'Internal Only'>('Published to Client');
  const [savingAnn, setSavingAnn] = useState(false);

  const visibleAnnouncements = canManageAnnouncements
    ? announcements
    : announcements.filter(a => a.visibility === 'Published to Client');

  return (
    <div className="space-y-6">
      {/* Disclaimer Banner */}
      <div className="bg-emerald-500/10 border border-emerald-500/25 p-3 rounded-xl flex items-center justify-between text-xs gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Client Portal Perspective Active: Internal employee work logs & hourly cost details are strictly hidden.</span>
        </div>
        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/25 text-[10px]">Client Safe</Badge>
      </div>

      {/* Progress Header */}
      <Card className="bg-card border-border p-4 space-y-3">
        <div className="flex justify-between items-center">
          <div>
            <h3 className="text-base font-bold text-foreground">Project Progress Summary</h3>
            <p className="text-xs text-muted-foreground">{projectTitle || 'Project Workspace'}</p>
          </div>
          <span className="text-2xl font-bold text-primary dark:text-orchid tabular-nums-lining">{projectProgress}%</span>
        </div>
        <Progress value={projectProgress} className="h-2.5 bg-muted" />
      </Card>

      {/* Milestones Checklist */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Milestones Status</h4>

        {milestones.length === 0 ? (
          <p className="text-xs text-muted-foreground italic">No milestones defined yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {milestones.map(m => {
              const isDone = m.status === 'Completed';
              const pct = getMilestoneProgressPct(m, tasks);

              return (
                <div key={m.id} className="p-3.5 rounded-xl bg-card border border-border space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className={`h-4 w-4 ${isDone ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}`} />
                      <span className={`text-xs font-bold ${isDone ? 'text-foreground line-through' : 'text-foreground'}`}>{m.title}</span>
                    </div>
                    <span className="text-xs font-sans tabular-nums-lining font-bold text-primary dark:text-orchid">{pct}%</span>
                  </div>
                  <Progress value={pct} className="h-1.5 bg-muted" />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Key Deliverables Overview */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Module Deliverables</h4>
        <div className="border border-border rounded-xl overflow-hidden bg-card">
          <Table className="text-xs">
            <TableHeader>
              <TableRow className="border-b border-border text-muted-foreground uppercase text-[10px] bg-muted/30 hover:bg-muted/30">
                <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Module</TableHead>
                <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Completion Status</TableHead>
                <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Target Completion</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tasks.map(t => (
                <TableRow key={t.id} className="border-b border-border">
                  <TableCell className="py-2.5 px-3 font-semibold text-foreground">{t.title}</TableCell>
                  <TableCell className="py-2.5 px-3">
                    <div className="flex items-center gap-2">
                      <Progress value={t.progress} className="h-1.5 w-20 bg-muted" />
                      <span className="font-sans tabular-nums-lining text-primary dark:text-orchid font-bold">{t.progress}%</span>
                    </div>
                  </TableCell>
                  <TableCell className="py-2.5 px-3 text-muted-foreground">{t.due_date ? formatDate(t.due_date) : '—'}</TableCell>
                </TableRow>
              ))}
              {tasks.length === 0 && (
                <TableRow><TableCell colSpan={3} className="text-center py-6 text-muted-foreground italic">No deliverables listed yet.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Announcements */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
          <Megaphone className="h-3.5 w-3.5 text-primary dark:text-orchid" /> Project Announcements
        </h4>

        {canManageAnnouncements && onAddAnnouncement && (
          <Card className="bg-card border-border p-3.5 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <Input
                placeholder="Announcement title..."
                value={annTitle}
                onChange={e => setAnnTitle(e.target.value)}
                className="h-8 text-xs sm:col-span-2"
              />
              <Select value={annVis} onValueChange={(v: 'Published to Client' | 'Internal Only') => setAnnVis(v)}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Published to Client">Published to Client</SelectItem>
                  <SelectItem value="Internal Only">Internal Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Textarea
              placeholder="Write a project update or milestone announcement for the client..."
              value={annContent}
              onChange={e => setAnnContent(e.target.value)}
              className="h-16 text-xs"
            />
            <div className="flex justify-end">
              <Button
                variant="default"
                size="sm"
                className="h-7 text-xs font-semibold"
                disabled={savingAnn || !annTitle.trim() || !annContent.trim()}
                onClick={async () => {
                  setSavingAnn(true);
                  try {
                    await onAddAnnouncement({ title: annTitle.trim(), content: annContent.trim(), visibility: annVis });
                    setAnnTitle('');
                    setAnnContent('');
                  } finally {
                    setSavingAnn(false);
                  }
                }}
              >
                {savingAnn ? 'Posting...' : 'Post Announcement'}
              </Button>
            </div>
          </Card>
        )}

        {visibleAnnouncements.map(a => (
          <Card key={a.id} className="bg-card border-border p-3.5 space-y-1">
            <div className="flex justify-between items-center gap-2">
              <div className="flex items-center gap-2">
                <h5 className="text-xs font-bold text-foreground">{a.title}</h5>
                {canManageAnnouncements && (
                  <Badge className={`text-[9px] ${a.visibility === 'Published to Client' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25' : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25'}`}>
                    {a.visibility}
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-muted-foreground">{new Date(a.created_at).toLocaleDateString('en-IN')}</span>
                {canManageAnnouncements && onToggleAnnouncementVisibility && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground hover:text-primary dark:hover:text-orchid"
                    title="Toggle visibility"
                    onClick={() => onToggleAnnouncementVisibility(a.id, a.visibility === 'Published to Client' ? 'Internal Only' : 'Published to Client')}
                  >
                    {a.visibility === 'Published to Client' ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  </Button>
                )}
                {canManageAnnouncements && onDeleteAnnouncement && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-red-600 dark:text-red-400 hover:bg-red-500/10"
                    title="Delete announcement"
                    onClick={() => onDeleteAnnouncement(a.id)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                )}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{a.content}</p>
          </Card>
        ))}

        {visibleAnnouncements.length === 0 && (
          <p className="text-xs text-muted-foreground italic text-center py-4">No project announcements posted yet.</p>
        )}
      </div>
    </div>
  );
}

// ── 9. FUTURE INTEGRATIONS PANEL ──
export function FutureIntegrationsPanel() {
  return (
    <div className="space-y-4">
      <div className="bg-card p-4 rounded-xl border border-border space-y-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary dark:text-orchid" />
          <h4 className="text-sm font-bold text-foreground">Future Ready Integrations Architecture</h4>
        </div>
        <p className="text-xs text-muted-foreground">
          Database schema and API hooks are pre-structured to integrate automated commit tracking, Git pull requests, AI progress summaries, and team communication without redesigning the module.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
        {[
          { name: 'GitHub / GitLab', icon: GitPullRequest, status: 'Ready for Webhook Integration', desc: 'Auto-update work log when PR is merged' },
          { name: 'Slack / Discord', icon: MessageSquare, status: 'Ready for Notification Webhook', desc: 'Instant alerts on work log approval' },
          { name: 'Jira / Trello Sync', icon: Layers, status: 'Ready for Bidirectional Sync', desc: 'Import tickets as Project Tasks' },
          { name: 'AI Progress Summarizer', icon: Sparkles, status: 'Ready for AI Model Trigger', desc: 'Summarize work logs into daily client reports' },
          { name: 'Automatic Commit Tracking', icon: GitBranch, status: 'Schema Column Enabled', desc: 'Link git hashes to work log submissions' }
        ].map((item, idx) => (
          <Card key={idx} className="bg-card border-border p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <item.icon className="h-4 w-4 text-primary dark:text-orchid shrink-0" />
              <h5 className="text-xs font-bold text-foreground">{item.name}</h5>
            </div>
            <p className="text-[11px] text-muted-foreground">{item.desc}</p>
            <Badge className="text-[9px] bg-orchid-soft text-primary dark:text-orchid border-orchid/25">{item.status}</Badge>
          </Card>
        ))}
      </div>
    </div>
  );
}
