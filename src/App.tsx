import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  Activity, AlertCircle, ArrowDownToLine, ArrowUpRight, Bot, BriefcaseBusiness,
  Check, CheckCircle2, ChevronDown, CircleHelp, ClipboardList, Clock3, FileText,
  FolderKanban, LayoutDashboard, LogOut, Menu, MessageSquareText, Plus, Search,
  Send, Sparkles, Trash2, UploadCloud, Users, X,
} from 'lucide-react'
import * as pdfjsLib from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import * as mammoth from 'mammoth'
import { hasSupabaseConfig, supabase } from './lib/supabase'

type Client = { id: string; name: string; industry: string | null; contact_name: string | null; contact_email: string | null; notes: string | null; created_at: string }
type Project = { id: string; client_id: string | null; name: string; status: string; due_date: string | null; summary: string | null; created_at: string }
type Task = { id: string; project_id: string | null; title: string; status: string; priority: string; due_date: string | null; created_by: string; created_at: string }
type DocumentRecord = { id: string; client_id: string | null; title: string; file_path: string; file_type: string | null; extracted_text: string; created_at: string }
type SuggestedTask = { title: string; priority: 'low' | 'medium' | 'high'; due_date: string | null; reason: string; selected: boolean }
type Tab = 'Overview' | 'Clients' | 'Projects' | 'Tasks' | 'Knowledge' | 'AI Copilot'

const tabs: { name: Tab; icon: typeof LayoutDashboard; description: string }[] = [
  { name: 'Overview', icon: LayoutDashboard, description: 'Performance and workload' },
  { name: 'Clients', icon: Users, description: 'Client relationships' },
  { name: 'Projects', icon: FolderKanban, description: 'Engagement delivery' },
  { name: 'Tasks', icon: ClipboardList, description: 'Follow-ups and actions' },
  { name: 'Knowledge', icon: FileText, description: 'Company documents' },
  { name: 'AI Copilot', icon: Bot, description: 'Ask, draft and automate' },
]

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker

function formatDate(value: string | null | undefined) {
  if (!value) return 'No date set'
  const date = new Date(`${value.slice(0, 10)}T00:00:00`)
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

function getErrorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'message' in error) return String(error.message)
  return 'An unexpected error occurred.'
}

async function extractDocumentText(file: File): Promise<string> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.txt')) return await file.text()
  if (name.endsWith('.docx')) {
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
    return result.value
  }
  if (name.endsWith('.pdf')) {
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
    const pages: string[] = []
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber)
      const content = await page.getTextContent()
      const pageText = content.items.map((item: any) => ('str' in item ? item.str : '')).join(' ')
      pages.push(pageText)
    }
    return pages.join('\n\n')
  }
  throw new Error('Unsupported file type. Upload PDF, DOCX or TXT.')
}

export default function App() {
  const [session, setSession] = useState<any>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [isSignup, setIsSignup] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authMessage, setAuthMessage] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [tab, setTab] = useState<Tab>('Overview')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [loadingData, setLoadingData] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [clients, setClients] = useState<Client[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [clientSearch, setClientSearch] = useState('')
  const [projectSearch, setProjectSearch] = useState('')
  const [taskFilter, setTaskFilter] = useState('all')
  const [clientForm, setClientForm] = useState({ name: '', industry: '', contact_name: '', contact_email: '', notes: '' })
  const [projectForm, setProjectForm] = useState({ name: '', client_id: '', status: 'planning', due_date: '', summary: '' })
  const [taskForm, setTaskForm] = useState({ title: '', project_id: '', priority: 'medium', due_date: '' })
  const [documentClientId, setDocumentClientId] = useState('')
  const [selectedAiClient, setSelectedAiClient] = useState('')
  const [chatInput, setChatInput] = useState('')
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([
    { role: 'assistant', text: 'Hello. I’m PracticePilot, your consultancy operations copilot. Ask me about a client or project, request a proposal draft, or turn meeting notes into follow-up tasks. I use the workspace documents you upload.' },
  ])
  const [meetingNotes, setMeetingNotes] = useState('')
  const [suggestedTasks, setSuggestedTasks] = useState<SuggestedTask[]>([])
  const [proposalBrief, setProposalBrief] = useState('')
  const [proposalDraft, setProposalDraft] = useState('')
  const [aiMode, setAiMode] = useState<'chat' | 'proposal' | 'actions'>('chat')

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false)
      return
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session?.user) void loadWorkspace()
    else {
      setClients([]); setProjects([]); setTasks([]); setDocuments([])
    }
    // loadWorkspace is intentionally keyed to the signed-in user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id])

  async function loadWorkspace() {
    if (!supabase) return
    setLoadingData(true)
    const [clientResult, projectResult, taskResult, documentResult] = await Promise.all([
      supabase.from('clients').select('*').order('created_at', { ascending: false }),
      supabase.from('projects').select('*').order('created_at', { ascending: false }),
      supabase.from('tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('documents').select('id,client_id,title,file_path,file_type,extracted_text,created_at').order('created_at', { ascending: false }),
    ])
    const firstError = clientResult.error || projectResult.error || taskResult.error || documentResult.error
    if (firstError) setNotice({ type: 'error', text: getErrorMessage(firstError) })
    setClients((clientResult.data || []) as Client[])
    setProjects((projectResult.data || []) as Project[])
    setTasks((taskResult.data || []) as Task[])
    setDocuments((documentResult.data || []) as DocumentRecord[])
    setLoadingData(false)
  }

  async function handleAuth(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setAuthBusy(true); setAuthMessage('')
    const result = isSignup
      ? await supabase.auth.signUp({ email: email.trim(), password })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (result.error) setAuthMessage(result.error.message)
    else if (isSignup && !result.data.session) setAuthMessage('Account created. Check your email for the verification link, then sign in.')
    else setAuthMessage(isSignup ? 'Account created and signed in.' : 'Signed in successfully.')
    setAuthBusy(false)
  }

  async function signOut() {
    if (!supabase) return
    await supabase.auth.signOut()
    setTab('Overview')
    setNotice(null)
  }

  async function addClient(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !clientForm.name.trim()) return
    setBusy(true)
    const { error } = await supabase.from('clients').insert({
      name: clientForm.name.trim(), industry: clientForm.industry.trim() || null,
      contact_name: clientForm.contact_name.trim() || null,
      contact_email: clientForm.contact_email.trim() || null,
      notes: clientForm.notes.trim() || null,
    })
    setBusy(false)
    if (error) setNotice({ type: 'error', text: error.message })
    else { setClientForm({ name: '', industry: '', contact_name: '', contact_email: '', notes: '' }); setNotice({ type: 'success', text: 'Client added.' }); await loadWorkspace() }
  }

  async function addProject(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !projectForm.name.trim()) return
    setBusy(true)
    const { error } = await supabase.from('projects').insert({
      name: projectForm.name.trim(), client_id: projectForm.client_id || null,
      status: projectForm.status, due_date: projectForm.due_date || null,
      summary: projectForm.summary.trim() || null,
    })
    setBusy(false)
    if (error) setNotice({ type: 'error', text: error.message })
    else { setProjectForm({ name: '', client_id: '', status: 'planning', due_date: '', summary: '' }); setNotice({ type: 'success', text: 'Project created.' }); await loadWorkspace() }
  }

  async function addTask(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !taskForm.title.trim()) return
    setBusy(true)
    const { error } = await supabase.from('tasks').insert({
      title: taskForm.title.trim(), project_id: taskForm.project_id || null,
      priority: taskForm.priority, due_date: taskForm.due_date || null,
    })
    setBusy(false)
    if (error) setNotice({ type: 'error', text: error.message })
    else { setTaskForm({ title: '', project_id: '', priority: 'medium', due_date: '' }); setNotice({ type: 'success', text: 'Task added.' }); await loadWorkspace() }
  }

  async function updateTaskStatus(task: Task, status: string) {
    if (!supabase) return
    const { error } = await supabase.from('tasks').update({ status }).eq('id', task.id)
    if (error) setNotice({ type: 'error', text: error.message })
    else await loadWorkspace()
  }

  async function uploadDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !session?.user) return
    const form = event.currentTarget
    const input = form.elements.namedItem('document-file') as HTMLInputElement | null
    const file = input?.files?.[0]
    if (!file) { setNotice({ type: 'error', text: 'Choose a document first.' }); return }
    if (file.size > 10 * 1024 * 1024) { setNotice({ type: 'error', text: 'For this prototype, keep each file under 10 MB.' }); return }
    setBusy(true); setNotice({ type: 'info', text: 'Reading and indexing the document…' })
    let uploadedPath = ''
    try {
      const extractedText = (await extractDocumentText(file)).trim()
      if (!extractedText) throw new Error('No selectable text was found. Scanned image-only PDFs need OCR, which this prototype does not include.')
      if (extractedText.length > 100000) throw new Error('This document contains more than 100,000 characters. Use a shorter document for the prototype.')
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      uploadedPath = `${session.user.id}/${Date.now()}-${safeName}`
      const uploadResult = await supabase.storage.from('consultancy-files').upload(uploadedPath, file, { upsert: false })
      if (uploadResult.error) throw uploadResult.error
      const { error } = await supabase.from('documents').insert({
        client_id: documentClientId || null,
        title: file.name,
        file_path: uploadedPath,
        file_type: file.type || file.name.split('.').pop() || 'unknown',
        extracted_text: extractedText,
      })
      if (error) {
        await supabase.storage.from('consultancy-files').remove([uploadedPath])
        throw error
      }
      form.reset(); setDocumentClientId('')
      setNotice({ type: 'success', text: `Uploaded ${file.name}. Its text is now available to the AI assistant.` })
      await loadWorkspace()
    } catch (error) {
      setNotice({ type: 'error', text: getErrorMessage(error) })
    } finally { setBusy(false) }
  }

  async function deleteDocument(document: DocumentRecord) {
    if (!supabase || !window.confirm(`Delete ${document.title}?`)) return
    setBusy(true)
    const storageResult = await supabase.storage.from('consultancy-files').remove([document.file_path])
    const rowResult = await supabase.from('documents').delete().eq('id', document.id)
    setBusy(false)
    if (rowResult.error) setNotice({ type: 'error', text: rowResult.error.message })
    else { setNotice({ type: 'success', text: 'Document deleted.' }); await loadWorkspace() }
    if (storageResult.error) console.warn('Storage file could not be removed:', storageResult.error.message)
  }

  async function invokeCopilot(mode: 'chat' | 'proposal' | 'actions', message: string) {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase.functions.invoke('consultancy-copilot', {
      body: { mode, message, clientId: selectedAiClient || null },
    })
    if (error) throw error
    if (data?.error) throw new Error(data.error)
    return data
  }

  async function sendChat(event: FormEvent) {
    event.preventDefault()
    const prompt = chatInput.trim()
    if (!prompt) return
    setChatMessages((current) => [...current, { role: 'user', text: prompt }])
    setChatInput(''); setBusy(true)
    try {
      const response = await invokeCopilot('chat', prompt)
      setChatMessages((current) => [...current, { role: 'assistant', text: response.text || 'No response was returned.' }])
    } catch (error) {
      setChatMessages((current) => [...current, { role: 'assistant', text: `I couldn't complete that request: ${getErrorMessage(error)}` }])
    } finally { setBusy(false) }
  }

  async function generateProposal(event: FormEvent) {
    event.preventDefault()
    if (!proposalBrief.trim()) return
    setBusy(true); setProposalDraft('')
    try {
      const response = await invokeCopilot('proposal', proposalBrief.trim())
      setProposalDraft(response.text || 'No proposal text was returned.')
    } catch (error) { setProposalDraft(`Unable to draft proposal: ${getErrorMessage(error)}`) }
    finally { setBusy(false) }
  }

  async function extractActions(event: FormEvent) {
    event.preventDefault()
    if (!meetingNotes.trim()) return
    setBusy(true); setSuggestedTasks([])
    try {
      const response = await invokeCopilot('actions', meetingNotes.trim())
      setSuggestedTasks((response.tasks || []).map((task: Omit<SuggestedTask, 'selected'>) => ({ ...task, selected: true })))
      if (!response.tasks?.length) setNotice({ type: 'info', text: 'No clear follow-up tasks were identified. You can edit the notes and try again.' })
    } catch (error) { setNotice({ type: 'error', text: getErrorMessage(error) }) }
    finally { setBusy(false) }
  }

  async function approveSuggestedTasks() {
    if (!supabase) return
    const selected = suggestedTasks.filter((task) => task.selected)
    if (!selected.length) { setNotice({ type: 'info', text: 'Select at least one task to add.' }); return }
    setBusy(true)
    const { error } = await supabase.from('tasks').insert(selected.map((task) => ({
      title: task.title, priority: task.priority, due_date: task.due_date,
      created_by: 'ai_suggestion', status: 'todo',
    })))
    setBusy(false)
    if (error) setNotice({ type: 'error', text: error.message })
    else { setSuggestedTasks([]); setMeetingNotes(''); setNotice({ type: 'success', text: `${selected.length} approved task(s) added to the task list.` }); await loadWorkspace() }
  }

  const openTasks = tasks.filter((task) => task.status !== 'done')
  const activeProjects = projects.filter((project) => project.status === 'active')
  const overdueTasks = openTasks.filter((task) => task.due_date && task.due_date < new Date().toISOString().slice(0, 10))
  const filteredClients = clients.filter((client) => `${client.name} ${client.industry || ''} ${client.contact_name || ''}`.toLowerCase().includes(clientSearch.toLowerCase()))
  const filteredProjects = projects.filter((project) => `${project.name} ${clientName(project.client_id, clients)}`.toLowerCase().includes(projectSearch.toLowerCase()))
  const visibleTasks = tasks.filter((task) => taskFilter === 'all' || task.status === taskFilter)
  const displayName = session?.user?.email?.split('@')[0] || 'Consultant'

  if (!hasSupabaseConfig) return <ConfigurationScreen />
  if (authLoading) return <div className="loading-screen"><div className="spinner" /><p>Connecting to your workspace…</p></div>
  if (!session) return (
    <div className="auth-page">
      <div className="auth-brand"><div className="brand-mark"><Activity size={23} /></div><span>PracticePilot</span></div>
      <div className="auth-card">
        <div className="eyebrow">CONSULTANCY OPERATIONS COPILOT</div>
        <h1>{isSignup ? 'Create your workspace' : 'Welcome back'}</h1>
        <p className="muted">Manage client work, keep delivery organised, and use AI to turn company knowledge into practical next steps.</p>
        <form onSubmit={handleAuth} className="form-stack">
          <label>Email address<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@company.com" autoComplete="email" /></label>
          <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} placeholder="At least 8 characters" autoComplete={isSignup ? 'new-password' : 'current-password'} /></label>
          {authMessage && <div className="inline-message"><AlertCircle size={16} />{authMessage}</div>}
          <button className="button button-primary button-full" type="submit" disabled={authBusy}>{authBusy ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'} <ArrowUpRight size={16} /></button>
        </form>
        <div className="auth-switch">{isSignup ? 'Already have an account?' : 'New to PracticePilot?'} <button onClick={() => { setIsSignup(!isSignup); setAuthMessage('') }}>{isSignup ? 'Sign in' : 'Create an account'}</button></div>
      </div>
      <p className="auth-footnote">Prototype environment · Use fictional or approved sample data only</p>
    </div>
  )

  function clientName(clientId: string | null, source = clients) {
    return source.find((client) => client.id === clientId)?.name || 'Unassigned client'
  }
  function projectName(projectId: string | null) {
    return projects.find((project) => project.id === projectId)?.name || 'General task'
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand"><div className="brand-mark"><Activity size={21} /></div><div><strong>PracticePilot</strong><span>CONSULTANCY OS</span></div><button className="mobile-close icon-button" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu"><X size={18} /></button></div>
        <div className="workspace-switch"><div className="workspace-avatar">CP</div><div><strong>Consultancy workspace</strong><span>Prototype environment</span></div><ChevronDown size={15} /></div>
        <div className="nav-label">WORKSPACE</div>
        <nav className="side-nav">
          {tabs.map((item) => {
            const Icon = item.icon
            return <button key={item.name} className={`nav-item ${tab === item.name ? 'active' : ''}`} onClick={() => { setTab(item.name); setMobileMenuOpen(false) }}><Icon size={18} /><span>{item.name}</span>{item.name === 'Tasks' && openTasks.length > 0 && <small>{openTasks.length}</small>}</button>
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-tip"><Sparkles size={17} /><strong>AI-assisted delivery</strong><p>Keep people in control. Review AI suggestions before adding them to your workflow.</p></div>
          <div className="user-profile"><div className="user-avatar">{displayName.slice(0, 1).toUpperCase()}</div><div className="user-meta"><strong>{displayName}</strong><span>{session.user.email}</span></div><button className="icon-button logout-button" onClick={signOut} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button></div>
        </div>
      </aside>
      {mobileMenuOpen && <button className="mobile-scrim" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation" />}
      <main className="main-area">
        <header className="topbar"><button className="mobile-menu icon-button" onClick={() => setMobileMenuOpen(true)} aria-label="Open menu"><Menu size={20} /></button><div className="breadcrumb">Workspace <span>/</span> <strong>{tab}</strong></div><div className="topbar-right"><span className="demo-pill"><span /> DEMO WORKSPACE</span><button className="icon-button" title="Refresh workspace" onClick={() => void loadWorkspace()}><Activity size={18} /></button></div></header>
        <div className="content-area">
          {notice && <div className={`notice notice-${notice.type}`}><span>{notice.type === 'success' ? <CheckCircle2 size={17} /> : notice.type === 'error' ? <AlertCircle size={17} /> : <CircleHelp size={17} />}</span><p>{notice.text}</p><button className="icon-button" onClick={() => setNotice(null)} aria-label="Dismiss message"><X size={16} /></button></div>}
          {loadingData ? <div className="section-loading"><div className="spinner" />Loading workspace data…</div> : <>
            {tab === 'Overview' && <Overview clients={clients} projects={projects} tasks={tasks} documents={documents} openTasks={openTasks} activeProjects={activeProjects} overdueTasks={overdueTasks} onNavigate={setTab} />}
            {tab === 'Clients' && <ClientsView clients={filteredClients} search={clientSearch} setSearch={setClientSearch} form={clientForm} setForm={setClientForm} onSubmit={addClient} busy={busy} />}
            {tab === 'Projects' && <ProjectsView projects={filteredProjects} clients={clients} search={projectSearch} setSearch={setProjectSearch} form={projectForm} setForm={setProjectForm} onSubmit={addProject} busy={busy} />}
            {tab === 'Tasks' && <TasksView tasks={visibleTasks} projects={projects} form={taskForm} setForm={setTaskForm} onSubmit={addTask} onUpdate={updateTaskStatus} filter={taskFilter} setFilter={setTaskFilter} busy={busy} />}
            {tab === 'Knowledge' && <KnowledgeView documents={documents} clients={clients} clientId={documentClientId} setClientId={setDocumentClientId} onUpload={uploadDocument} onDelete={deleteDocument} busy={busy} />}
            {tab === 'AI Copilot' && <CopilotView clients={clients} selectedClient={selectedAiClient} setSelectedClient={setSelectedAiClient} mode={aiMode} setMode={setAiMode} chatInput={chatInput} setChatInput={setChatInput} messages={chatMessages} onChat={sendChat} busy={busy} meetingNotes={meetingNotes} setMeetingNotes={setMeetingNotes} suggestedTasks={suggestedTasks} setSuggestedTasks={setSuggestedTasks} onExtractActions={extractActions} onApproveTasks={approveSuggestedTasks} proposalBrief={proposalBrief} setProposalBrief={setProposalBrief} proposalDraft={proposalDraft} onProposal={generateProposal} />}
          </>}
          <footer className="app-footer"><span>PracticePilot · Consultancy Operations Copilot</span><span>Prototype build · AI output requires human review</span></footer>
        </div>
      </main>
    </div>
  )
}

function ConfigurationScreen() {
  return <div className="auth-page"><div className="auth-card config-card"><div className="brand-mark"><Activity size={24} /></div><h1>Connect your Supabase project</h1><p className="muted">The app is installed, but its environment variables are missing.</p><ol><li>Copy <code>.env.example</code> to <code>.env</code>.</li><li>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>.</li><li>Restart the dev server with <code>npm run dev</code>.</li></ol></div></div>
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>
}

function Overview({ clients, projects, tasks, documents, openTasks, activeProjects, overdueTasks, onNavigate }: { clients: Client[]; projects: Project[]; tasks: Task[]; documents: DocumentRecord[]; openTasks: Task[]; activeProjects: Project[]; overdueTasks: Task[]; onNavigate: (tab: Tab) => void }) {
  const completed = tasks.filter((task) => task.status === 'done').length
  const completion = tasks.length ? Math.round((completed / tasks.length) * 100) : 0
  return <>
    <PageHeader eyebrow="YOUR WORK AT A GLANCE" title="Good to see you." description="Here is the current picture of your consultancy workspace." action={<button className="button button-primary" onClick={() => onNavigate('AI Copilot')}><Sparkles size={16} /> Open AI copilot</button>} />
    <div className="welcome-banner"><div><div className="banner-tag">PRACTICEPILOT INTELLIGENCE</div><h2>Less admin. More time for client impact.</h2><p>Bring your client records, project activity and internal knowledge into one organised workspace.</p><button className="banner-link" onClick={() => onNavigate('Knowledge')}>Add company knowledge <ArrowUpRight size={15} /></button></div><div className="banner-art"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit-core"><Sparkles size={27} /></div><div className="orbit-node node-one"><FileText size={16} /></div><div className="orbit-node node-two"><Users size={16} /></div><div className="orbit-node node-three"><ClipboardList size={16} /></div></div></div>
    <div className="metric-grid">
      <MetricCard icon={<Users size={18} />} label="Total clients" value={clients.length} note="Relationships tracked" tone="blue" />
      <MetricCard icon={<FolderKanban size={18} />} label="Active projects" value={activeProjects.length} note={`${projects.length} projects in workspace`} tone="violet" />
      <MetricCard icon={<ClipboardList size={18} />} label="Open tasks" value={openTasks.length} note={`${overdueTasks.length} overdue`} tone="amber" />
      <MetricCard icon={<FileText size={18} />} label="Knowledge files" value={documents.length} note="Available to AI assistant" tone="green" />
    </div>
    <div className="dashboard-grid">
      <section className="panel"><div className="panel-heading"><div><h3>Delivery overview</h3><p>Progress across recorded tasks</p></div><span className="subtle-badge">ALL TIME</span></div><div className="progress-summary"><div className="progress-number">{completion}<small>%</small></div><div className="progress-copy"><strong>Task completion</strong><span>{completed} completed of {tasks.length} recorded tasks</span></div></div><div className="progress-track"><div className="progress-fill" style={{ width: `${completion}%` }} /></div><div className="mini-stat-row"><div><strong>{openTasks.length}</strong><span>Open</span></div><div><strong>{completed}</strong><span>Completed</span></div><div><strong>{overdueTasks.length}</strong><span>Overdue</span></div></div></section>
      <section className="panel"><div className="panel-heading"><div><h3>Quick actions</h3><p>Move work forward</p></div></div><div className="quick-actions"><button onClick={() => onNavigate('Clients')}><span className="quick-icon quick-blue"><Plus size={17} /></span><span><strong>Add a client</strong><small>Create a client record</small></span><ArrowUpRight size={16} /></button><button onClick={() => onNavigate('Projects')}><span className="quick-icon quick-purple"><FolderKanban size={17} /></span><span><strong>Create a project</strong><small>Track a new engagement</small></span><ArrowUpRight size={16} /></button><button onClick={() => onNavigate('Tasks')}><span className="quick-icon quick-amber"><ClipboardList size={17} /></span><span><strong>Add a task</strong><small>Capture a follow-up</small></span><ArrowUpRight size={16} /></button><button onClick={() => onNavigate('AI Copilot')}><span className="quick-icon quick-green"><Bot size={17} /></span><span><strong>Ask the AI copilot</strong><small>Use workspace knowledge</small></span><ArrowUpRight size={16} /></button></div></section>
    </div>
    <section className="panel recent-panel"><div className="panel-heading"><div><h3>Upcoming and overdue work</h3><p>Tasks that need attention</p></div><button className="text-button" onClick={() => onNavigate('Tasks')}>View all <ArrowUpRight size={14} /></button></div>{openTasks.length ? <div className="table-wrap"><table><thead><tr><th>TASK</th><th>PROJECT</th><th>PRIORITY</th><th>DUE DATE</th><th>STATUS</th></tr></thead><tbody>{openTasks.slice(0, 5).map((task) => <tr key={task.id}><td><strong>{task.title}</strong>{task.created_by === 'ai_suggestion' && <span className="ai-mini-tag">AI suggested</span>}</td><td>{projects.find((project) => project.id === task.project_id)?.name || 'General task'}</td><td><Priority value={task.priority} /></td><td>{formatDate(task.due_date)}</td><td><Status value={task.status} /></td></tr>)}</tbody></table></div> : <EmptyState icon={<CheckCircle2 size={22} />} title="No open tasks" description="Add a task or ask the AI to extract actions from meeting notes." action="Go to tasks" onClick={() => onNavigate('Tasks')} />}</section>
  </>
}

function MetricCard({ icon, label, value, note, tone }: { icon: ReactNode; label: string; value: number; note: string; tone: string }) {
  return <div className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-note">{note}</div></div>
}

function ClientsView({ clients, search, setSearch, form, setForm, onSubmit, busy }: any) {
  return <><PageHeader eyebrow="RELATIONSHIP MANAGEMENT" title="Clients" description="Keep client profiles and engagement context in one place." /><div className="split-layout"><section className="panel form-panel"><div className="panel-heading"><div><h3>Add a client</h3><p>Capture the essentials for a new relationship.</p></div><span className="small-icon-chip"><Plus size={16} /></span></div><form className="form-stack" onSubmit={onSubmit}><label>Client / organisation name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Acme Advisory Group" required /></label><label>Industry or sector<input value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} placeholder="e.g. Financial services" /></label><label>Primary contact<input value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} placeholder="Contact person's name" /></label><label>Contact email<input type="email" value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} placeholder="name@organisation.com" /></label><label>Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Client needs, context or preferences…" rows={3} /></label><button className="button button-primary button-full" disabled={busy}>{busy ? 'Saving…' : 'Save client'} <Plus size={16} /></button></form></section><section className="panel list-panel"><div className="panel-heading"><div><h3>Client directory</h3><p>{clients.length} client record(s)</p></div><div className="search-box"><Search size={15} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search clients" /></div></div>{clients.length ? <div className="record-list">{clients.map((client: Client) => <div className="record-card" key={client.id}><div className="record-avatar">{client.name.slice(0, 1).toUpperCase()}</div><div className="record-main"><strong>{client.name}</strong><span>{client.industry || 'Industry not specified'}{client.contact_name ? ` · ${client.contact_name}` : ''}</span>{client.contact_email && <small>{client.contact_email}</small>}{client.notes && <p>{client.notes}</p>}</div><span className="record-date">Added {new Date(client.created_at).toLocaleDateString()}</span></div>)}</div> : <EmptyState icon={<Users size={22} />} title="No clients found" description="Add your first client or change your search term." />}</section></div></>
}

function ProjectsView({ projects, clients, search, setSearch, form, setForm, onSubmit, busy }: any) {
  return <><PageHeader eyebrow="ENGAGEMENT DELIVERY" title="Projects" description="Monitor consulting engagements, deadlines and delivery status." /><div className="split-layout"><section className="panel form-panel"><div className="panel-heading"><div><h3>Create a project</h3><p>Set up a new client engagement.</p></div><span className="small-icon-chip"><Plus size={16} /></span></div><form className="form-stack" onSubmit={onSubmit}><label>Project name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Market entry assessment" required /></label><label>Client<select value={form.client_id} onChange={(e) => setForm({ ...form, client_id: e.target.value })}><option value="">Unassigned / internal</option>{clients.map((client: Client) => <option value={client.id} key={client.id}>{client.name}</option>)}</select></label><label>Status<select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="planning">Planning</option><option value="active">Active</option><option value="on_hold">On hold</option><option value="completed">Completed</option></select></label><label>Target completion date<input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></label><label>Project summary<textarea rows={3} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} placeholder="Objectives, scope and expected outcome…" /></label><button className="button button-primary button-full" disabled={busy}>{busy ? 'Saving…' : 'Create project'} <Plus size={16} /></button></form></section><section className="panel list-panel"><div className="panel-heading"><div><h3>Project portfolio</h3><p>{projects.length} project(s) recorded</p></div><div className="search-box"><Search size={15} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search projects" /></div></div>{projects.length ? <div className="project-list">{projects.map((project: Project) => <div className="project-card" key={project.id}><div className="project-card-top"><span className="project-icon"><BriefcaseBusiness size={17} /></span><Status value={project.status} /></div><h4>{project.name}</h4><p>{clients.find((client: Client) => client.id === project.client_id)?.name || 'Internal / unassigned client'}</p>{project.summary && <div className="project-summary">{project.summary}</div>}<div className="project-foot"><span><Clock3 size={14} /> Due {formatDate(project.due_date)}</span><span>Created {new Date(project.created_at).toLocaleDateString()}</span></div></div>)}</div> : <EmptyState icon={<FolderKanban size={22} />} title="No projects found" description="Create a project to start tracking an engagement." />}</section></div></>
}

function TasksView({ tasks, projects, form, setForm, onSubmit, onUpdate, filter, setFilter, busy }: any) {
  return <><PageHeader eyebrow="DELIVERY AND FOLLOW-UP" title="Tasks" description="Track responsibilities, priorities and next steps across engagements." /><section className="panel task-create-panel"><form className="task-create-form" onSubmit={onSubmit}><label className="task-input-label">New task<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="What needs to get done?" required /></label><label>Project<select value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })}><option value="">General task</option>{projects.map((project: Project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><label>Priority<select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label><label>Due date<input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></label><button className="button button-primary" disabled={busy}><Plus size={16} /> Add task</button></form></section><section className="panel"><div className="panel-heading"><div><h3>Task board</h3><p>{tasks.length} task(s) in this view</p></div><div className="filter-pills">{[['all', 'All'], ['todo', 'To do'], ['in_progress', 'In progress'], ['done', 'Done']].map(([value, label]) => <button key={value} className={filter === value ? 'selected' : ''} onClick={() => setFilter(value)}>{label}</button>)}</div></div>{tasks.length ? <div className="table-wrap"><table><thead><tr><th>TASK</th><th>PROJECT</th><th>PRIORITY</th><th>DUE DATE</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{tasks.map((task: Task) => <tr key={task.id}><td><strong>{task.title}</strong>{task.created_by === 'ai_suggestion' && <span className="ai-mini-tag">AI suggested</span>}</td><td>{projects.find((project: Project) => project.id === task.project_id)?.name || 'General task'}</td><td><Priority value={task.priority} /></td><td>{formatDate(task.due_date)}</td><td><Status value={task.status} /></td><td>{task.status === 'done' ? <button className="text-button" onClick={() => onUpdate(task, 'todo')}>Reopen</button> : <button className="text-button" onClick={() => onUpdate(task, task.status === 'todo' ? 'in_progress' : 'done')}>{task.status === 'todo' ? 'Start' : 'Complete'} <Check size={14} /></button>}</td></tr>)}</tbody></table></div> : <EmptyState icon={<ClipboardList size={22} />} title="No tasks in this view" description="Add a task or use the AI copilot to extract follow-ups from meeting notes." />}</section></>
}

function KnowledgeView({ documents, clients, clientId, setClientId, onUpload, onDelete, busy }: any) {
  return <><PageHeader eyebrow="COMPANY KNOWLEDGE BASE" title="Knowledge library" description="Upload approved company documents so the AI copilot can use them as reference material." /><div className="knowledge-grid"><section className="panel upload-panel"><div className="upload-illustration"><UploadCloud size={27} /></div><h3>Upload a reference document</h3><p>PDF, Word (.docx) and text (.txt) files are supported. Text is extracted in your browser and saved with the private document record.</p><form onSubmit={onUpload} className="form-stack"><label>Associate with a client <span className="optional">Optional</span><select value={clientId} onChange={(e) => setClientId(e.target.value)}><option value="">General company knowledge</option>{clients.map((client: Client) => <option value={client.id} key={client.id}>{client.name}</option>)}</select></label><label className="file-drop"><input name="document-file" type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" required /><UploadCloud size={19} /><strong>Choose a file</strong><span>Maximum 10 MB · selectable text only</span></label><button className="button button-primary button-full" disabled={busy}>{busy ? 'Processing document…' : 'Upload to knowledge library'} <ArrowDownToLine size={16} /></button></form><div className="privacy-note"><AlertCircle size={15} /><span>For the investor demo, use synthetic or explicitly approved documents. This prototype is not a production document-management system.</span></div></section><section className="panel knowledge-files"><div className="panel-heading"><div><h3>Available documents</h3><p>{documents.length} file(s) in your library</p></div><span className="subtle-badge">PRIVATE</span></div>{documents.length ? <div className="record-list">{documents.map((document: DocumentRecord) => <div className="document-row" key={document.id}><div className="document-icon"><FileText size={18} /></div><div className="record-main"><strong>{document.title}</strong><span>{clients.find((client: Client) => client.id === document.client_id)?.name || 'General company knowledge'}</span><small>{Math.round(document.extracted_text.length / 1000)}k characters · Added {new Date(document.created_at).toLocaleDateString()}</small></div><button className="icon-button danger-hover" onClick={() => onDelete(document)} disabled={busy} title="Delete document" aria-label={`Delete ${document.title}`}><Trash2 size={16} /></button></div>)}</div> : <EmptyState icon={<FileText size={22} />} title="Your knowledge library is empty" description="Upload a proposal template, company profile, service catalogue, delivery methodology or sample report." />}</section></div><div className="info-strip"><Sparkles size={18} /><div><strong>What the AI can do with this library</strong><p>Answer questions against the uploaded text, refer to document titles, and use company context when drafting proposals. It does not yet perform semantic vector search or OCR on scanned PDFs.</p></div></div></>
}

function CopilotView(props: any) {
  const { clients, selectedClient, setSelectedClient, mode, setMode, chatInput, setChatInput, messages, onChat, busy, meetingNotes, setMeetingNotes, suggestedTasks, setSuggestedTasks, onExtractActions, onApproveTasks, proposalBrief, setProposalBrief, proposalDraft, onProposal } = props
  return <><PageHeader eyebrow="AI-POWERED WORKFLOW" title="AI copilot" description="Ask questions, draft client deliverables, or turn meeting notes into reviewable actions." action={<div className="ai-status"><span /> AI connection configured</div>} /><div className="copilot-context panel"><div><strong><Sparkles size={16} /> Context for this session</strong><span>Choose a client to focus the AI on their profile, related projects and approved client documents.</span></div><select value={selectedClient} onChange={(e) => setSelectedClient(e.target.value)}><option value="">General company context</option>{clients.map((client: Client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></div><div className="ai-workspace"><div className="ai-mode-tabs">{[['chat', 'Ask knowledge', MessageSquareText], ['proposal', 'Draft proposal', FileText], ['actions', 'Meeting actions', ClipboardList]].map(([value, label, Icon]: any) => <button key={value} className={mode === value ? 'selected' : ''} onClick={() => setMode(value)}><Icon size={16} />{label}</button>)}</div>
    {mode === 'chat' && <div className="panel chat-panel"><div className="chat-title"><div className="ai-avatar"><Bot size={20} /></div><div><strong>PracticePilot assistant</strong><span>Grounded in your workspace context</span></div><span className="subtle-badge">AI ASSISTANT</span></div><div className="chat-messages">{messages.map((message: any, index: number) => <div className={`chat-message ${message.role}`} key={`${message.role}-${index}`}><div className="message-avatar">{message.role === 'assistant' ? <Sparkles size={15} /> : 'Y'}</div><div className="message-bubble">{message.text}</div></div>)}{busy && <div className="chat-message assistant"><div className="message-avatar"><Sparkles size={15} /></div><div className="message-bubble typing"><i /><i /><i /> Thinking with your workspace context…</div></div>}</div><form className="chat-composer" onSubmit={onChat}><textarea value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Ask about a client, project, process or uploaded document…" rows={2} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.currentTarget.form as HTMLFormElement)?.requestSubmit() } }} /><button className="send-button" type="submit" disabled={busy || !chatInput.trim()} aria-label="Send message"><Send size={18} /></button></form><div className="chat-disclaimer">AI-generated information can be incomplete. Verify important facts before sharing with clients.</div></div>}
    {mode === 'proposal' && <div className="panel tool-panel"><div className="tool-heading"><div className="tool-icon purple"><FileText size={20} /></div><div><h3>Proposal drafting assistant</h3><p>Generate a first draft from your brief and the workspace context. Review pricing, scope and commitments manually.</p></div></div><form className="form-stack" onSubmit={onProposal}><label>Describe the client need and proposed engagement<textarea rows={6} value={proposalBrief} onChange={(e) => setProposalBrief(e.target.value)} placeholder="Example: A mid-sized retail company wants an operational efficiency review across procurement, inventory and customer service. They need a 6-week assessment with interviews, process mapping and a prioritised improvement roadmap…" required /></label><button className="button button-primary" disabled={busy || !proposalBrief.trim()}>{busy ? 'Drafting proposal…' : 'Generate proposal draft'} <Sparkles size={16} /></button></form>{proposalDraft && <div className="generated-output"><div className="generated-output-head"><strong><CheckCircle2 size={16} /> Draft generated</strong><button className="text-button" onClick={() => navigator.clipboard?.writeText(proposalDraft)}>Copy text</button></div><pre>{proposalDraft}</pre></div>}</div>}
    {mode === 'actions' && <div className="panel tool-panel"><div className="tool-heading"><div className="tool-icon green"><ClipboardList size={20} /></div><div><h3>Meeting-to-actions agent</h3><p>Paste meeting notes. AI will suggest clear follow-ups, then wait for your approval before creating tasks.</p></div></div><form className="form-stack" onSubmit={onExtractActions}><label>Meeting notes<textarea rows={7} value={meetingNotes} onChange={(e) => setMeetingNotes(e.target.value)} placeholder="Client review meeting — 29 November\n- Client wants revised implementation timeline by next Tuesday\n- Finance team to share current cost baseline\n- Consultancy team to prepare process map for procurement workflow\n- Confirm whether phase two includes staff training…" required /></label><button className="button button-primary" disabled={busy || !meetingNotes.trim()}>{busy ? 'Extracting action items…' : 'Extract suggested tasks'} <Sparkles size={16} /></button></form>{suggestedTasks.length > 0 && <div className="suggested-block"><div className="generated-output-head"><div><strong><CheckCircle2 size={16} /> Review AI suggestions</strong><p>{suggestedTasks.length} potential actions identified. Select the ones to add.</p></div><button className="text-button" onClick={() => setSuggestedTasks([])}>Discard</button></div><div className="suggested-list">{suggestedTasks.map((task: SuggestedTask, index: number) => <label className="suggested-task" key={`${task.title}-${index}`}><input type="checkbox" checked={task.selected} onChange={(e) => setSuggestedTasks((current: SuggestedTask[]) => current.map((item, itemIndex) => itemIndex === index ? { ...item, selected: e.target.checked } : item))} /><span className="suggested-task-main"><strong>{task.title}</strong><small>{task.reason}</small><span><Priority value={task.priority} /> · {task.due_date ? formatDate(task.due_date) : 'No due date suggested'}</span></span></label>)}</div><button className="button button-primary" onClick={onApproveTasks} disabled={busy || !suggestedTasks.some((task: SuggestedTask) => task.selected)}>Approve selected and add to tasks <Check size={16} /></button></div>}</div>}
  </div></>
}

function Status({ value }: { value: string }) {
  const labels: Record<string, string> = { planning: 'Planning', active: 'Active', on_hold: 'On hold', completed: 'Completed', todo: 'To do', in_progress: 'In progress', done: 'Done' }
  return <span className={`status status-${value}`}>{labels[value] || value}</span>
}
function Priority({ value }: { value: string }) { return <span className={`priority priority-${value}`}>{value}</span> }
function EmptyState({ icon, title, description, action, onClick }: { icon: ReactNode; title: string; description: string; action?: string; onClick?: () => void }) {
  return <div className="empty-state"><div>{icon}</div><strong>{title}</strong><p>{description}</p>{action && onClick && <button className="text-button" onClick={onClick}>{action} <ArrowUpRight size={14} /></button>}</div>
}
