'use client'
import React, { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { PageHeader } from '@/components/ui/page-header'
import { KPICard } from '@/components/ui/kpi-card'
import { Drawer } from '@/components/ui/drawer'
import { FormInput, FormSelect } from '@/components/ui/form-inputs'
import { DeleteDialog } from '@/components/ui/dialog-variants'
import { EmptyState } from '@/components/ui/empty-state'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Checkbox } from '@/components/ui/checkbox'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Plus, UserCog, Mail, Phone, Shield, MoreHorizontal, Edit, Trash2, Activity, Loader2 } from 'lucide-react'
import { getInitials, formatDate, cn } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { getCachedData, setCachedData } from '@/lib/data-cache'
import { useUser } from '@/components/user-provider'
import { usePermissions } from '@/hooks/use-permissions'
import { togglePermission } from '@/lib/permissions'

const ROLES = [
  'Founder','Co-Founder','CEO','CTO','COO','CFO',
  'Project Manager','Team Lead',
  'Senior Developer','Developer','Frontend Developer','Backend Developer','Full Stack Developer',
  'UI/UX Designer','Graphic Designer',
  'Digital Marketer','SEO Specialist','Content Writer',
  'Sales Executive','Business Development Manager','Account Manager',
  'HR Manager','Admin','Operations Manager','Finance Manager',
  'Customer Support','Intern','Employee',
]

const initialRoles = [
  { id: 'role-founder', name: 'Founder', isSystem: true, permissions: ['all'] },
  { id: 'role-admin', name: 'Admin', isSystem: true, permissions: ['crm', 'services', 'documents', 'projects', 'prd', 'marketing', 'finance', 'meetings', 'communications', 'team'] },
  { id: 'role-pm', name: 'Project Manager', isSystem: true, permissions: ['crm', 'services', 'documents', 'projects', 'prd', 'meetings', 'communications'] },
  { id: 'role-sales', name: 'Sales Executive', isSystem: true, permissions: ['crm', 'meetings', 'communications', 'marketing'] },
  { id: 'role-employee', name: 'Employee', isSystem: true, permissions: ['projects', 'prd', 'meetings'] },
]

const MODULES = ['dashboard', 'ads', 'support', 'crm', 'services', 'documents', 'projects', 'prd', 'marketing', 'finance', 'meetings', 'communications', 'ai_hub', 'ai_skills', 'ai_prompts', 'ai_knowledge', 'ai_providers', 'campaign_strategy', 'team', 'settings', 'self_assign']

const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Workspace Dashboard',
  ads: 'Enterprise Reports',
  support: 'Approvals & Support',
  crm: 'CRM Hub',
  services: 'Services Library',
  documents: 'Documents Vault',
  projects: 'Projects Engine',
  prd: 'PRD Engine',
  marketing: 'Marketing Reports',
  finance: 'Finance Module',
  meetings: 'Meetings Hub',
  communications: 'Communication Center',
  ai_hub: 'AI Hub Dashboard',
  ai_skills: 'AI Skills Library',
  ai_prompts: 'AI Prompt Library',
  ai_knowledge: 'AI Knowledge Base',
  ai_providers: 'AI Providers',
  campaign_strategy: 'Campaign Strategy',
  team: 'Team Management',
  settings: 'Portal Settings',
  self_assign: 'Self Assign Projects & Tasks'
}

const OPERATIONS = ['read', 'create', 'update', 'delete', 'approve', 'export', 'print', 'manage', 'share']

const OPERATION_LABELS: Record<string, string> = {
  read: 'View',
  create: 'Create',
  update: 'Edit',
  delete: 'Delete',
  approve: 'Approve',
  export: 'Export',
  print: 'Print',
  manage: 'Manage',
  share: 'Share'
}


const roleColors: Record<string, string> = {
  Founder: 'bg-gold/10 text-gold border-gold/20',
  Admin: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
  'Sales Executive': 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  'Project Manager': 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  Employee: 'bg-muted text-muted-foreground border-border',
}

const mockTeam: any[] = []

const recentActivity: any[] = []

import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { useEffect } from 'react'

interface Role {
  id: string
  name: string
  isSystem: boolean
  permissions: string[]
}

export default function TeamPage() {
  const [team, setTeam] = useState<any[]>([])
  const [roles, setRoles] = useState<Role[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [showRoleCreate, setShowRoleCreate] = useState(false)
  const [roleForm, setRoleForm] = useState({ name: '', permissions: [] as string[] })
  const [showAdd, setShowAdd] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [deleteMember, setDeleteMember] = useState<{id: string, name: string} | null>(null)
  const [editRoleId, setEditRoleId] = useState<string | null>(null)
  const [deleteRole, setDeleteRole] = useState<Role | null>(null)
  const [matrixRoleId, setMatrixRoleId] = useState<string>('')
  const [permissionMember, setPermissionMember] = useState<any | null>(null)
  const [memberAccessPermissions, setMemberAccessPermissions] = useState<string[]>([])
  const { toast } = useToast()
  const { user } = useUser()
  const { hasPermission } = usePermissions()
  const canManageTeam = hasPermission('team', 'manage')
  const canCreateMember = hasPermission('team', 'create') || canManageTeam
  const canUpdateMember = hasPermission('team', 'update') || canManageTeam
  const canDeleteMember = hasPermission('team', 'delete') || canManageTeam
  const canManageRoles = canManageTeam
  const [form, setForm] = useState({ name: '', email: '', phone: '', role: 'Employee', password: '', hourly_rate: 500 })

  useEffect(() => {
    async function loadTeamData() {
      const cached = getCachedData<{ team: any[]; roles: Role[] }>('team')
      if (cached) {
        setTeam(cached.team || [])
        if (cached.roles?.length) {
          setRoles(cached.roles)
          setMatrixRoleId(cached.roles[0].id)
        }
        setLoading(false)
      } else {
        setLoading(true)
      }
      if (isSupabaseConfigured()) {
        try {
          const [
            { data: dbRoles, error: rolesErr },
            { data: profilesData, error: profilesErr },
            { data: dbTeam, error: teamErr }
          ] = await Promise.all([
            supabase.from('custom_roles').select('*').order('created_at', { ascending: true }),
            supabase.from('profiles').select('*').order('updated_at', { ascending: false }),
            supabase.from('team_members').select('*').order('created_at', { ascending: true })
          ])

          let mappedRoles: Role[] = roles
          if (rolesErr) {
            toast({ title: 'Error loading custom roles', description: rolesErr.message, variant: 'destructive' })
          } else if (dbRoles) {
            mappedRoles = dbRoles.map((r: any) => ({
              id: r.id,
              name: r.name,
              isSystem: r.is_system,
              permissions: r.permissions || []
            }))
            setRoles(mappedRoles)
            if (mappedRoles.length > 0) {
              setMatrixRoleId(mappedRoles[0].id)
            }
          }

          if (profilesErr) {
            console.error('Error loading profiles:', profilesErr)
          }
          if (teamErr) {
            toast({ title: 'Error loading team members', description: teamErr.message, variant: 'destructive' })
          }

          // Merge profiles and team_members, preferring profiles (auth-linked)
          const mergedTeam: any[] = []
          const seenIds = new Set()

          // Add profiles first (auth-linked users)
          if (profilesData) {
            profilesData.forEach((profile: any) => {
              seenIds.add(profile.id)
              const matchingMember = dbTeam ? dbTeam.find((m: any) => m.id === profile.id || m.email === profile.email) : null
              mergedTeam.push({
                id: profile.id,
                name: profile.full_name || profile.email?.split('@')[0] || 'Unknown',
                email: profile.email,
                phone: matchingMember?.phone || profile.settings?.phone || '',
                role: profile.role || 'Employee',
                permissions: matchingMember?.permissions ?? null,
                team_member_id: matchingMember?.id || profile.id,
                hourly_rate: Number(matchingMember?.hourly_rate || profile.settings?.hourly_rate) || 500,
                status: matchingMember?.status || 'active',
                joined: matchingMember?.joined || profile.updated_at?.split('T')[0] || new Date().toISOString().slice(0, 10),
                projects: matchingMember?.projects || 0,
                source: 'profiles',
                avatar_url: profile.settings?.avatar_url || ''
              })
            })
          }

          // Add team_members not already in profiles
          if (dbTeam) {
            dbTeam.forEach((member: any) => {
              if (!seenIds.has(member.id)) {
                mergedTeam.push({
                  ...member,
                  hourly_rate: Number(member.hourly_rate) || 500
                })
              }
            })
          }

          setTeam(mergedTeam)
          setCachedData('team', { team: mergedTeam, roles: mappedRoles })
        } catch (err: any) {
          toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        }
      }
      setLoading(false)
    }
    loadTeamData()

    if (!isSupabaseConfigured()) return
    let teamTimer: ReturnType<typeof setTimeout> | null = null
    const scheduleTeamReload = () => {
      if (teamTimer) clearTimeout(teamTimer)
      teamTimer = setTimeout(() => { loadTeamData() }, 200)
    }
    const channel = supabase
      .channel('team_realtime_dashboard')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_members' }, scheduleTeamReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'custom_roles' }, scheduleTeamReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, scheduleTeamReload)
      .subscribe()

    return () => {
      if (teamTimer) clearTimeout(teamTimer)
      supabase.removeChannel(channel)
    }
  }, [])

  const handleAddOrEdit = async () => {
    if (!form.name || !form.email) { toast({ title: 'Fill required fields', variant: 'destructive' }); return }
    if (!editId && isSupabaseConfigured() && form.password.trim().length < 12) {
      toast({ title: 'Set a unique password', description: 'Use at least 12 characters for a new team member.', variant: 'destructive' })
      return
    }
    if (editId && form.password && form.password.length < 8) {
      toast({ title: 'Password is too short', description: 'Use at least 8 characters.', variant: 'destructive' })
      return
    }
    setSubmitting(true)
    
    if (editId) {
      if (isSupabaseConfigured()) {
        try {
          const member = team.find(t => t.id === editId)
          if (member?.source === 'profiles') {
            const { data: profileData } = await supabase
              .from('profiles')
              .select('settings')
              .eq('id', editId)
              .maybeSingle()

            const currentSettings = profileData?.settings || {}

            const { error: profileErr } = await supabase
              .from('profiles')
              .update({
                full_name: form.name,
                email: form.email,
                role: form.role,
                settings: {
                  ...currentSettings,
                  phone: form.phone
                },
                updated_at: new Date().toISOString()
              })
              .eq('id', editId)

            if (profileErr) {
              toast({ title: 'Error updating profile', description: profileErr.message, variant: 'destructive' })
              setSubmitting(false)
              return
            }

            // Sync with company_settings if the edited user is a Founder
            if (form.role === 'Founder' || member?.role === 'Founder') {
              const { data: settingsData } = await supabase
                .from('company_settings')
                .select('founder')
                .eq('user_id', editId)
                .maybeSingle()

              const currentFounderSettings = settingsData?.founder || {}

              await supabase
                .from('company_settings')
                .upsert({
                  user_id: editId,
                  founder: {
                    ...currentFounderSettings,
                    name: form.name,
                    email: form.email,
                    phone: form.phone
                  }
                }, { onConflict: 'user_id' })
            }
          }

          const { error } = await supabase.from('team_members').update({
            name: form.name,
            email: form.email,
            phone: form.phone,
            role: form.role,
            hourly_rate: Number(form.hourly_rate) || 500
          }).eq('id', editId)
          if (error) {
            toast({ title: 'Error updating member', description: error.message, variant: 'destructive' })
            setSubmitting(false)
            return
          }
        } catch (err: any) {
          toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
          setSubmitting(false)
          return
        }

        if (form.password) {
          try {
            const { data: { session } } = await supabase.auth.getSession()
            const response = await fetch('/api/team/password', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
              },
              body: JSON.stringify({ userId: editId, password: form.password }),
            })
            const result = await response.json()
            if (!response.ok) {
              toast({
                title: 'Employee updated, password not changed',
                description: result.error || 'Could not update the team member password.',
                variant: 'destructive',
              })
              setSubmitting(false)
              return
            }
          } catch (err: any) {
            toast({
              title: 'Employee updated, password not changed',
              description: err.message || 'Could not update the team member password.',
              variant: 'destructive',
            })
            setSubmitting(false)
            return
          }
        }
      }
      setTeam(team.map(t => t.id === editId ? { ...t, name: form.name, email: form.email, phone: form.phone, role: form.role, hourly_rate: Number(form.hourly_rate) || 500 } : t))
      toast({ title: 'Employee Updated!', description: `${form.name}'s details have been updated.` })
    } else {
      if (isSupabaseConfigured()) {
        try {
          const { data: { session } } = await supabase.auth.getSession()
          const res = await fetch('/api/team/create', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(session?.access_token ? { 'Authorization': `Bearer ${session.access_token}` } : {})
            },
            body: JSON.stringify({
              name: form.name,
              email: form.email,
              phone: form.phone,
              role: form.role,
              hourly_rate: Number(form.hourly_rate) || 500,
              password: form.password
            })
          })
          const data = await res.json()
          if (!res.ok) {
            toast({ title: 'Error adding member', description: data.error || 'Failed to create account', variant: 'destructive' })
            setSubmitting(false)
            return
          }
          setTeam([...team, data.member])
        } catch (err: any) {
          toast({ title: 'Auth Service Error', description: err.message || 'Server error', variant: 'destructive' })
          setSubmitting(false)
          return
        }
      } else {
        const newId = String(Date.now())
        const newMember = {
          id: newId,
          name: form.name,
          email: form.email,
          phone: form.phone,
          role: form.role,
          hourly_rate: Number(form.hourly_rate) || 500,
          status: 'active',
          joined: new Date().toISOString().slice(0, 10),
          projects: 0
        }
        setTeam([...team, newMember])
      }
      toast({ title: 'Employee Created!', description: `${form.name} can now login with their credentials.` })
    }
    
    setShowAdd(false)
    setEditId(null)
    setForm({ name: '', email: '', phone: '', role: 'Employee', password: '', hourly_rate: 500 })
    setSubmitting(false)
  }

  const handleDelete = async () => {
    if (!deleteMember) return
    setSubmitting(true)
    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase.from('team_members').delete().eq('id', deleteMember.id)
        if (error) {
          toast({ title: 'Error deleting member', description: error.message, variant: 'destructive' })
          setSubmitting(false)
          return
        }
      } catch (err: any) {
        toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        setSubmitting(false)
        return
      }
    }
    setTeam(team.filter(t => t.id !== deleteMember.id))
    toast({ title: 'Employee Removed', description: `${deleteMember.name} has been removed from the team.` })
    setDeleteMember(null)
    setSubmitting(false)
  }

  const handleDeleteRole = async () => {
    if (!deleteRole) return
    setSubmitting(true)
    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase.from('custom_roles').delete().eq('id', deleteRole.id)
        if (error) {
          toast({ title: 'Error deleting role', description: error.message, variant: 'destructive' })
          setSubmitting(false)
          return
        }
      } catch (err: any) {
        toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        setSubmitting(false)
        return
      }
    }
    setRoles(roles.filter(r => r.id !== deleteRole.id))
    toast({ title: 'Role Deleted', description: `${deleteRole.name} has been removed.` })
    setDeleteRole(null)
    setSubmitting(false)
  }

  const openEdit = (member: any) => {
    setEditId(member.id)
    setForm({ name: member.name, email: member.email, phone: member.phone || '', role: member.role, password: '', hourly_rate: member.hourly_rate || 500 })
    setShowAdd(true)
  }

  const openMemberPermissions = (member: any) => {
    const assigned = member.permissions ?? roles.find(role => role.name === member.role)?.permissions ?? []
    setPermissionMember(member)
    setMemberAccessPermissions([...assigned])
  }

  const saveMemberPermissions = async () => {
    if (!permissionMember) return
    setSubmitting(true)
    if (isSupabaseConfigured()) {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        const response = await fetch('/api/team/permissions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {})
          },
          body: JSON.stringify({
            memberId: permissionMember.team_member_id || permissionMember.id,
            permissions: memberAccessPermissions
          })
        })
        const result = await response.json()
        if (!response.ok) {
          toast({ title: 'Error saving member permissions', description: result.error || 'Could not save permissions.', variant: 'destructive' })
          setSubmitting(false)
          return
        }
      } catch (err: any) {
        toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        setSubmitting(false)
        return
      }
    }

    const updatedTeam = team.map(member => member.id === permissionMember.id
      ? { ...member, permissions: memberAccessPermissions }
      : member)
    setTeam(updatedTeam)
    setCachedData('team', { team: updatedTeam, roles })
    toast({ title: 'Member permissions updated' })
    setPermissionMember(null)
    setSubmitting(false)
  }

  const handleTogglePermission = async (roleId: string, mod: string, op: string) => {
    const role = roles.find(r => r.id === roleId)
    if (!role) return
    if (role.name === 'Founder') return

    const updatedPermissions = togglePermission(role.permissions, mod, op, MODULES, OPERATIONS)

    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase
          .from('custom_roles')
          .update({ permissions: updatedPermissions })
          .eq('id', roleId)

        if (error) {
          toast({ title: 'Error saving permissions', description: error.message, variant: 'destructive' })
          return
        }
      } catch (err: any) {
        toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        return
      }
    } else {
      const storageKey = `nbos_permissions_${roleId}`
      localStorage.setItem(storageKey, JSON.stringify(updatedPermissions))
    }

    setRoles(prev => prev.map(r => r.id === roleId ? { ...r, permissions: updatedPermissions } : r))
    toast({ title: 'Permissions updated!' })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team Management"
        description="Manage your team members, roles, and access levels."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Team' }
        ]}
        primaryAction={canCreateMember ? {
          label: 'Add Employee',
          onClick: () => { setEditId(null); setForm({ name: '', email: '', phone: '', role: 'Employee', password: '', hourly_rate: 500 }); setShowAdd(true) },
          icon: Plus,
          variant: 'gold'
        } : undefined}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard title="Total Team" value={team.length} trend="neutral" />
        <KPICard title="Active Members" value={team.filter(t => t.status === 'active').length} trend="up" />
        <KPICard title="Managers" value={team.filter(t => ['Founder', 'Admin', 'Project Manager'].includes(t.role)).length} trend="neutral" />
        <KPICard title="Staff" value={team.filter(t => ['Sales Executive', 'Employee'].includes(t.role)).length} trend="neutral" />
      </div>

      <Tabs defaultValue="team">
        <TabsList className="mb-4">
          <TabsTrigger value="team">Employees</TabsTrigger>
          {canManageRoles && <TabsTrigger value="roles">Roles & Permissions</TabsTrigger>}
          {canManageRoles && <TabsTrigger value="matrix">Permission Matrix</TabsTrigger>}
        </TabsList>
        <TabsContent value="team">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {team.length === 0 && (
            <EmptyState
              icon={UserCog}
              title="No team members found"
              description="Add your first team member to get started."
              action={canCreateMember ? { label: 'Add Employee', onClick: () => { setEditId(null); setForm({ name: '', email: '', phone: '', role: 'Employee', password: '', hourly_rate: 500 }); setShowAdd(true) }, icon: Plus } : undefined}
            />
          )}
          {team.map(member => (
            <Card key={member.id} className="hover:shadow-md hover:border-gold/20 transition-all">
              <CardContent className="p-4">
                <div className="flex items-center gap-4">
                  <Avatar className="h-10 w-10">
                    {member.avatar_url && <AvatarImage src={member.avatar_url} />}
                    <AvatarFallback className="bg-primary/10 text-primary border border-primary/20 text-sm font-semibold">{getInitials(member.name)}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-sm">{member.name}</p>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${roleColors[member.role] || 'bg-muted text-muted-foreground border-border'}`}>{member.role}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gold/10 text-gold border border-gold/30">₹{member.hourly_rate || 500}/hr</span>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 mt-1 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1 truncate"><Mail className="h-3 w-3 shrink-0" />{member.email}</span>
                      {member.phone && (
                        <span className="flex items-center gap-1"><Phone className="h-3 w-3 shrink-0" />{member.phone}</span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">Joined {formatDate(member.joined)} · {member.projects} active projects</p>
                  </div>
                  <div className="flex gap-1">
                    {user?.role === 'Founder' && member.role !== 'Founder' && <Button variant="ghost" size="icon" aria-label={`Set ${member.name}'s permissions`} title="Assign individual permissions" className="h-7 w-7" onClick={() => openMemberPermissions(member)}><Shield className="h-3.5 w-3.5" /></Button>}
                    {canUpdateMember && <Button variant="ghost" size="icon" aria-label="Edit" className="h-7 w-7" onClick={() => openEdit(member)}><Edit className="h-3.5 w-3.5" /></Button>}
                    {canDeleteMember && member.role !== 'Founder' && <Button variant="ghost" size="icon" aria-label="Delete" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => setDeleteMember({id: member.id, name: member.name})}><Trash2 className="h-3.5 w-3.5" /></Button>}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        <div>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-4"><Activity className="h-4 w-4 text-gold" /><h3 className="font-semibold text-sm">Recent Activity</h3></div>
              <div className="space-y-3">
                {recentActivity.map((a, i) => (
                  <div key={i} className="flex gap-3">
                    <div className="h-6 w-6 rounded-full gold-gradient flex items-center justify-center shrink-0"><span className="text-[10px] font-bold text-foreground">{getInitials(a.user)}</span></div>
                    <div><p className="text-xs"><span className="font-medium">{a.user}</span> {a.action}</p><p className="text-[10px] text-muted-foreground">{a.time}</p></div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
          </div>
        </TabsContent>
        {canManageRoles && <TabsContent value="roles" className="space-y-4">
          <div className="flex justify-end">
            <Button variant="gold" size="sm" onClick={() => setShowRoleCreate(true)} className="gap-1.5"><Plus className="h-4 w-4" />Create Custom Role</Button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {roles.map(r => (
              <Card key={r.id}>
                <CardContent className="p-4">
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <h3 className="font-semibold">{r.name}</h3>
                      {r.isSystem && <Badge variant="secondary" className="text-[10px] mt-1">System Role</Badge>}
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon" aria-label="Action"
                        className="h-7 w-7"
                        onClick={() => {
                          setEditRoleId(r.id);
                          setRoleForm({ name: r.name, permissions: r.permissions });
                          setShowRoleCreate(true);
                        }}
                        title="Edit Role & Permissions"
                      >
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                      {r.name !== 'Founder' && r.name !== 'Admin' ? (
                        <Button
                          variant="ghost"
                          size="icon" aria-label="Action"
                          className="h-7 w-7 text-destructive hover:text-destructive"
                          onClick={() => setDeleteRole(r)}
                          title="Delete Role"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon" aria-label="Action"
                          className="h-7 w-7 text-muted-foreground/30 cursor-not-allowed"
                          disabled
                          title={`${r.name} role cannot be deleted`}
                          >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Access Levels</p>
                    <div className="flex flex-wrap gap-1">
                      {r.permissions.includes('all') ? <Badge variant="info" className="text-[10px]">Full Access</Badge> : r.permissions.map((p: string) => <Badge key={p} variant="outline" className="text-[10px] capitalize">{p}</Badge>)}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>}
        {/* ── PERMISSION MATRIX TAB ── */}
        {canManageRoles && <TabsContent value="matrix" className="space-y-4">
          {(() => {
            const activeRole = roles.find(r => r.id === matrixRoleId) || roles[0]
            if (!activeRole) return <div className="text-xs text-muted-foreground italic">No roles available</div>

            const isFounder = activeRole.name === 'Founder'
            return (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card p-3 rounded-xl border border-border/40">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Interactive Permission Matrix</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Customize fine-grained CRUD and workflow actions for team roles</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-xs text-muted-foreground shrink-0">Configure Role:</Label>
                    <Select value={matrixRoleId || activeRole.id} onValueChange={setMatrixRoleId}>
                      <SelectTrigger className="h-8.5 w-48 text-xs border-border/60 bg-background/30 focus-visible:ring-gold text-foreground">
                        <SelectValue placeholder="Select a role" />
                      </SelectTrigger>
                      <SelectContent>
                        {roles.map(r => (
                          <SelectItem key={r.id} value={r.id} className="text-xs">{r.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {isFounder ? (
                  <div className="p-6 border border-gold/30 rounded-xl bg-gold/5 text-gold text-xs text-center font-medium max-w-xl mx-auto space-y-2">
                    <Shield className="h-8 w-8 mx-auto mb-2" />
                    <p className="font-bold text-sm">Founder Role (System Override)</p>
                    <p className="text-muted-foreground leading-relaxed">The Founder role has absolute system-wide access to all resources, administrative capabilities, and financial configuration. These permissions are hardcoded and cannot be modified.</p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-border bg-card overflow-hidden">
                    <div className="max-h-[560px] overflow-auto">
                      <Table className="text-xs min-w-[780px]">
                        <TableHeader className="sticky top-0 z-20 bg-card shadow-xs">
                          <TableRow className="border-b border-border bg-muted/50 hover:bg-muted/50">
                            <TableHead className="sticky left-0 z-30 bg-card py-3 px-4 h-auto text-left font-semibold text-foreground min-w-44 border-r border-border text-xs">Module / Resource</TableHead>
                            {OPERATIONS.map(op => (
                              <TableHead key={op} className="py-3 px-2 h-auto text-center font-semibold text-foreground uppercase tracking-wider min-w-20 text-xs">
                                {OPERATION_LABELS[op]}
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody className="divide-y divide-border/60">
                          {MODULES.map(mod => {
                            return (
                              <TableRow key={mod} className="hover:bg-muted/30 transition-colors">
                                <TableCell className="sticky left-0 z-10 bg-card py-3 px-4 font-semibold text-foreground border-r border-border">
                                  {MODULE_LABELS[mod] || mod}
                                </TableCell>
                                {OPERATIONS.map(op => {
                                  const hasPerm = activeRole.permissions.includes('all') || activeRole.permissions.includes(mod) || activeRole.permissions.includes(`${mod}:${op}`)
                                  return (
                                    <TableCell key={op} className="py-3.5 px-2 text-center">
                                      <Checkbox
                                        checked={hasPerm}
                                        onCheckedChange={() => handleTogglePermission(activeRole.id, mod, op)}
                                        aria-label={`Toggle ${op} permission for ${mod}`}
                                      />
                                    </TableCell>
                                  )
                                })}
                              </TableRow>
                            )
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}
              </>
            )
          })()}
        </TabsContent>}
      </Tabs>

      <Drawer
        isOpen={showAdd}
        onClose={() => setShowAdd(false)}
        title={editId ? 'Edit Employee Account' : 'Create Employee Account'}
        description="Configure team member name, contact details, role, and temporary password."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setShowAdd(false)} disabled={submitting}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleAddOrEdit} disabled={submitting} className="gap-2">
              {submitting ? (
                <><Loader2 className="h-4 w-4 animate-spin" />{editId ? 'Saving...' : 'Creating...'}</>
              ) : (
                editId ? 'Save Changes' : 'Create Account'
              )}
            </Button>
          </>
        }
      >
        <div className="space-y-4 py-2">
          {!editId && (
            <p className="text-xs text-muted-foreground bg-muted/50 rounded-lg p-3">
              ⚠️ Only Founders can create employee accounts. Employees cannot self-register.
            </p>
          )}
          <FormInput label="Full Name" required placeholder="Employee full name" value={form.name} onChange={e => setForm({...form, name: e.target.value})} />
          <FormInput label="Email" type="email" required placeholder="employee@netgain.studio" value={form.email} onChange={e => setForm({...form, email: e.target.value})} />
          <FormInput label="Phone" placeholder="Mobile number" value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} />
          <FormSelect label="Role" value={form.role} onChange={e => setForm({...form, role: e.target.value})} options={ROLES.filter(r => r !== 'Founder').map(r => ({ label: r, value: r }))} />
          <FormInput label="Hourly Cost / Rate (₹/hr)" type="number" placeholder="500" value={String(form.hourly_rate)} onChange={e => setForm({...form, hourly_rate: Number(e.target.value) || 0})} />
          {!editId && <FormInput label="Temporary Password" type="password" autoComplete="new-password" placeholder="Choose a unique password (12+ characters)" value={form.password} onChange={e => setForm({...form, password: e.target.value})} />}
          {editId && isSupabaseConfigured() && (
            <FormInput
              label="Set New Password (optional)"
              type="password"
              autoComplete="new-password"
              placeholder="Leave blank to keep current password"
              value={form.password}
              onChange={e => setForm({...form, password: e.target.value})}
            />
          )}
        </div>
      </Drawer>

      <Dialog open={!!permissionMember} onOpenChange={open => { if (!open && !submitting) setPermissionMember(null) }}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Permissions for {permissionMember?.name}</DialogTitle>
            <DialogDescription>
              Select the exact features and actions this team member can use. These permissions override their role.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-auto rounded-lg border border-border">
            <Table className="min-w-[780px] text-xs">
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow>
                  <TableHead className="sticky left-0 z-20 min-w-48 border-r bg-card">Feature</TableHead>
                  {OPERATIONS.map(operation => <TableHead key={operation} className="min-w-20 text-center">{OPERATION_LABELS[operation]}</TableHead>)}
                </TableRow>
              </TableHeader>
              <TableBody>
                {MODULES.map(module => (
                  <TableRow key={module}>
                    <TableCell className="sticky left-0 border-r bg-card font-medium">{MODULE_LABELS[module] || module}</TableCell>
                    {OPERATIONS.map(operation => {
                      const checked = memberAccessPermissions.includes('all')
                        || memberAccessPermissions.includes(module)
                        || memberAccessPermissions.includes(`${module}:${operation}`)
                      return (
                        <TableCell key={operation} className="text-center">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => setMemberAccessPermissions(current =>
                              togglePermission(current, module, operation, MODULES, OPERATIONS)
                            )}
                            aria-label={`${MODULE_LABELS[module] || module}: ${OPERATION_LABELS[operation]}`}
                          />
                        </TableCell>
                      )
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPermissionMember(null)} disabled={submitting}>Cancel</Button>
            <Button variant="gold" onClick={saveMemberPermissions} disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Permissions'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showRoleCreate} onOpenChange={v => { setShowRoleCreate(v); if (!v) { setEditRoleId(null); setRoleForm({ name: '', permissions: [] }) } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editRoleId ? (roles.find(r => r.id === editRoleId)?.isSystem ? 'Edit System Role' : 'Edit Custom Role') : 'Create Custom Role'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Role Name *</Label>
              <Input
                placeholder="e.g. Content Writer"
                value={roleForm.name}
                onChange={e => setRoleForm({...roleForm, name: e.target.value})}
                disabled={roles.find(r => r.id === editRoleId)?.isSystem}
              />
              {roles.find(r => r.id === editRoleId)?.isSystem && (
                <p className="text-[10px] text-muted-foreground mt-1">
                  System role names cannot be renamed as they are integrated with portal logic and security policies.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Module Access</Label>
                <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-gold">
                  <Checkbox
                    checked={roleForm.permissions.includes('all')}
                    onCheckedChange={checked => {
                      if (checked) {
                        setRoleForm({ ...roleForm, permissions: ['all'] })
                      } else {
                        setRoleForm({ ...roleForm, permissions: [] })
                      }
                    }}
                  />
                  <span>Full Admin Access</span>
                </label>
              </div>
              
              {!roleForm.permissions.includes('all') ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 border border-border rounded-lg bg-muted/20">
                  {MODULES.map(m => (
                    <label key={m} className="flex items-center gap-2 cursor-pointer text-sm">
                      <Checkbox
                        checked={roleForm.permissions.includes(m)}
                        onCheckedChange={checked => setRoleForm({...roleForm, permissions: checked ? [...roleForm.permissions, m] : roleForm.permissions.filter(p => p !== m)})}
                      />
                      <span>{MODULE_LABELS[m] || m}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <div className="p-3 border border-border rounded-lg bg-gold/5 text-gold text-xs text-center font-medium">
                  Full access includes access to all modules and system configuration.
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowRoleCreate(false); setEditRoleId(null); setRoleForm({ name: '', permissions: [] }) }} disabled={submitting}>Cancel</Button>
            <Button variant="gold" disabled={submitting} className="gap-2" onClick={async () => {
              if(!roleForm.name) return;
              setSubmitting(true);
              
              if (editRoleId) {
                if (isSupabaseConfigured()) {
                  try {
                    const { error } = await supabase.from('custom_roles').update({ name: roleForm.name, permissions: roleForm.permissions }).eq('id', editRoleId)
                    if (error) {
                      toast({ title: 'Error updating role', description: error.message, variant: 'destructive' })
                      setSubmitting(false);
                      return
                    }
                  } catch (err: any) {
                    toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
                    setSubmitting(false);
                    return
                  }
                }
                setRoles(roles.map(r => r.id === editRoleId ? { ...r, name: roleForm.name, permissions: roleForm.permissions } : r));
                toast({title: 'Role Updated'})
              } else {
                const newRoleId = `role-${Date.now()}`
                const newRole = { id: newRoleId, name: roleForm.name, is_system: false, permissions: roleForm.permissions }
                if (isSupabaseConfigured()) {
                  try {
                    const { error } = await supabase.from('custom_roles').insert([newRole])
                    if (error) {
                      toast({ title: 'Error creating role', description: error.message, variant: 'destructive' })
                      setSubmitting(false);
                      return
                    }
                  } catch (err: any) {
                    toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
                    setSubmitting(false);
                    return
                  }
                }
                setRoles([...roles, { id: newRoleId, name: roleForm.name, permissions: roleForm.permissions, isSystem: false }]);
                toast({title: 'Role Created'})
              }
              
              setShowRoleCreate(false);
              setEditRoleId(null);
              setRoleForm({name: '', permissions: []});
              setSubmitting(false);
            }}>
              {submitting ? (
                <><Loader2 className="h-4 w-4 animate-spin" />{editRoleId ? 'Saving...' : 'Creating...'}</>
              ) : (
                editRoleId ? 'Save Changes' : 'Create Role'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Member Confirmation */}
      <DeleteDialog
        isOpen={!!deleteMember}
        onClose={() => setDeleteMember(null)}
        title="Remove Team Member?"
        description={`This action cannot be undone. This will permanently remove ${deleteMember?.name} from your team, and they will lose access immediately.`}
        confirmLabel="Remove User"
        onConfirm={handleDelete}
      />
      {/* Delete Role Confirmation */}
      <DeleteDialog
        isOpen={!!deleteRole}
        onClose={() => setDeleteRole(null)}
        title="Delete Role?"
        description={`This action cannot be undone. Are you sure you want to delete the ${deleteRole?.name} role? Users with this role may lose access to resources.`}
        confirmLabel="Delete Role"
        onConfirm={handleDeleteRole}
      />
    </div>
  )
}
