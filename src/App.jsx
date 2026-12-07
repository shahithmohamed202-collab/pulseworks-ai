import { useEffect, useMemo, useRef, useState } from 'react'
import SystemBanner from './components/SystemBanner.jsx'
import Navbar from './components/Navbar.jsx'
import Sidebar from './components/Sidebar.jsx'
import TaskCard from './components/TaskCard.jsx'
import TaskForm from './components/TaskForm.jsx'
import Analytics from './components/Analytics.jsx'
import AuthScreen from './components/AuthScreen.jsx'
import WorkspaceActivity from './components/WorkspaceActivity.jsx'
import { getCurrentUser, login, logout, register } from './services/authApi.js'
import { connectWorkspaceSocket } from './services/workspaceSocket.js'
import {
  createTask as createTaskRequest,
  deleteTask as deleteTaskRequest,
  deleteTaskAttachment as deleteTaskAttachmentRequest,
  fetchTasks,
  summarizeTask as summarizeTaskRequest,
  uploadTaskAttachments,
  updateTask as updateTaskRequest,
} from './services/taskApi.js'
import './App.css'

const pageCopy = {
  Dashboard: ['Good morning, Alex', 'Here’s what’s happening across your workspace today.'],
  Tasks: ['All tasks', 'Keep your team’s work moving forward.'],
  'Completed tasks': ['Completed tasks', 'A look at the work your team has finished.'],
  Analytics: ['Workspace analytics', 'A live snapshot of activity from your connected data source.'],
  'Activity & chat': ['Activity & chat', 'Follow updates and share notes in your private workspace.'],
  Settings: ['Workspace settings', 'Manage your workspace preferences.'],
}

const todayLabel = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
}).format(new Date()).toUpperCase()

function App() {
  const [user, setUser] = useState(null)
  const [sessionLoading, setSessionLoading] = useState(true)
  const [sessionError, setSessionError] = useState('')
  const [tasks, setTasks] = useState([])
  const [tasksLoading, setTasksLoading] = useState(true)
  const [tasksLoadError, setTasksLoadError] = useState('')
  const [taskError, setTaskError] = useState('')
  const [actionTaskId, setActionTaskId] = useState(null)
  const [summaryTaskId, setSummaryTaskId] = useState(null)
  const [taskSummaries, setTaskSummaries] = useState({})
  const [reloadTasks, setReloadTasks] = useState(0)
  const [activePage, setActivePage] = useState('Dashboard')
  const [search, setSearch] = useState('')
  const [showTaskForm, setShowTaskForm] = useState(false)
  const [showSidebar, setShowSidebar] = useState(false)
  const [toast, setToast] = useState('')
  const [activities, setActivities] = useState([])
  const [messages, setMessages] = useState([])
  const [realtimeStatus, setRealtimeStatus] = useState('offline')
  const [realtimeError, setRealtimeError] = useState('')
  const workspaceSocket = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    getCurrentUser(controller.signal)
      .then((currentUser) => {
        setUser(currentUser)
        if (currentUser) setRealtimeStatus('connecting')
        setSessionError('')
        setSessionLoading(false)
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setSessionError(error.message || 'The session could not be checked.')
          setSessionLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!user) return undefined

    const socket = connectWorkspaceSocket()
    workspaceSocket.current = socket
    socket.on('connect', () => {
      setRealtimeStatus('connected')
      setRealtimeError('')
    })
    socket.on('disconnect', () => setRealtimeStatus('offline'))
    socket.on('connect_error', () => {
      setRealtimeStatus('offline')
      setRealtimeError('Live updates could not connect. Reconnecting…')
    })
    socket.on('workspace:error', (error) => {
      setRealtimeError(error.message || 'Workspace history could not be loaded.')
    })
    socket.on('workspace:snapshot', (snapshot) => {
      setActivities(Array.isArray(snapshot.activities) ? snapshot.activities : [])
      setMessages(Array.isArray(snapshot.messages) ? snapshot.messages : [])
    })
    socket.on('workspace:activity', (activity) => {
      setActivities((current) => [
        ...current.filter((entry) => entry.id !== activity.id),
        activity,
      ].slice(-50))
    })
    socket.on('workspace:message', (message) => {
      setMessages((current) => [
        ...current.filter((entry) => entry.id !== message.id),
        message,
      ].slice(-50))
    })
    socket.on('workspace:read', () => {
      setActivities((current) => current.map((activity) => ({ ...activity, read: true })))
    })

    return () => {
      socket.disconnect()
      if (workspaceSocket.current === socket) workspaceSocket.current = null
    }
  }, [user])

  useEffect(() => {
    if (!user) return undefined

    const controller = new AbortController()
    fetchTasks(controller.signal)
      .then((loadedTasks) => {
        setTasks(loadedTasks)
        setTasksLoadError('')
        setTasksLoading(false)
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          if (error.status === 401) {
            setUser(null)
            setTasksLoading(false)
          }
          setTasksLoadError(error.message || 'Tasks could not be loaded.')
          setTasksLoading(false)
        }
      })

    return () => controller.abort()
  }, [reloadTasks, user])

  const handleAuthenticate = async (mode, credentials) => {
    const authenticatedUser = mode === 'register'
      ? await register(credentials)
      : await login(credentials)
    setUser(authenticatedUser)
    setRealtimeStatus('connecting')
    setRealtimeError('')
    setSessionError('')
    setTasksLoading(true)
  }

  const handleLogout = async () => {
    try {
      await logout()
      setUser(null)
      setTasks([])
      setActivities([])
      setMessages([])
      setRealtimeStatus('offline')
      setRealtimeError('')
      setTasksLoading(false)
      setTaskError('')
      setTaskSummaries({})
      setShowTaskForm(false)
    } catch (error) {
      setTaskError(error.message || 'You could not be signed out. Please try again.')
    }
  }

  const sendWorkspaceMessage = (text) => new Promise((resolve, reject) => {
    const socket = workspaceSocket.current
    if (!socket?.connected) {
      reject(new Error('The live connection is unavailable. Try again shortly.'))
      return
    }
    socket.timeout(10000).emit('workspace:message', text, (timeoutError, response) => {
      if (timeoutError) {
        reject(new Error('The message could not be delivered. Try again.'))
      } else if (!response?.ok) {
        reject(new Error(response?.message || 'The message could not be saved.'))
      } else {
        resolve(response.message)
      }
    })
  })

  const markNotificationsRead = () => {
    const socket = workspaceSocket.current
    if (!socket?.connected) return
    socket.emit('workspace:read', (response) => {
      if (!response?.ok) {
        setRealtimeError(response?.message || 'Notifications could not be marked as read.')
      }
    })
  }

  const visibleTasks = useMemo(() => {
    const query = search.trim().toLowerCase()
    return tasks.filter((task) => {
      const matchesPage = activePage !== 'Completed tasks' || task.status === 'Completed'
      const matchesSearch =
        !query ||
        `${task.title} ${task.description} ${task.category}`.toLowerCase().includes(query)
      return matchesPage && matchesSearch
    })
  }, [activePage, search, tasks])

  const handleTaskCreated = async (task, files = []) => {
    let savedTask
    try {
      savedTask = await createTaskRequest(task)
    } catch (error) {
      if (error.status === 401) setUser(null)
      throw error
    }
    setTasks((currentTasks) => [savedTask, ...currentTasks])
    setTaskError('')
    let attachmentError = ''
    if (files.length) {
      try {
        const taskWithAttachments = await uploadTaskAttachments(savedTask.id, files)
        setTasks((currentTasks) =>
          currentTasks.map((currentTask) =>
            currentTask.id === savedTask.id ? taskWithAttachments : currentTask,
          ),
        )
      } catch (error) {
        if (error.status === 401) setUser(null)
        attachmentError = `Task created, but attachments could not be uploaded: ${error.message}`
      }
    }
    setToast(attachmentError ? 'Task created successfully.' : 'Task created successfully.')
    window.setTimeout(() => setToast(''), 3500)
    return { attachmentError }
  }

  const updateTaskStatus = async (taskId, status) => {
    if (actionTaskId) return
    setActionTaskId(taskId)
    setTaskError('')
    try {
      const savedTask = await updateTaskRequest(taskId, { status })
      setTasks((currentTasks) =>
        currentTasks.map((task) => (task.id === taskId ? savedTask : task)),
      )
    } catch (error) {
      if (error.status === 401) setUser(null)
      setTaskError(error.message || 'The task could not be updated.')
    } finally {
      setActionTaskId(null)
    }
  }

  const deleteTask = async (taskId) => {
    if (actionTaskId) return
    setActionTaskId(taskId)
    setTaskError('')
    try {
      await deleteTaskRequest(taskId)
      setTasks((currentTasks) => currentTasks.filter((task) => task.id !== taskId))
    } catch (error) {
      if (error.status === 401) setUser(null)
      setTaskError(error.message || 'The task could not be deleted.')
    } finally {
      setActionTaskId(null)
    }
  }

  const deleteTaskAttachment = async (taskId, attachmentId) => {
    if (actionTaskId) return
    setActionTaskId(taskId)
    setTaskError('')
    try {
      const updatedTask = await deleteTaskAttachmentRequest(taskId, attachmentId)
      setTasks((currentTasks) =>
        currentTasks.map((task) => (task.id === taskId ? updatedTask : task)),
      )
    } catch (error) {
      if (error.status === 401) setUser(null)
      setTaskError(error.message || 'The attachment could not be deleted.')
    } finally {
      setActionTaskId(null)
    }
  }

  const summarizeTask = async (taskId) => {
    if (summaryTaskId) return
    setSummaryTaskId(taskId)
    setTaskError('')
    try {
      const summary = await summarizeTaskRequest(taskId)
      setTaskSummaries((current) => ({ ...current, [taskId]: summary }))
    } catch (error) {
      if (error.status === 401) setUser(null)
      setTaskError(error.message || 'The task could not be summarized.')
    } finally {
      setSummaryTaskId(null)
    }
  }

  const [pageTitle, description] = pageCopy[activePage]
  const title = activePage === 'Dashboard'
    ? `Good morning, ${user?.name.split(/\s+/)[0] || 'there'}`
    : pageTitle
  const completedCount = tasks.filter((task) => task.status === 'Completed').length
  const activeCount = tasks.filter((task) => task.status !== 'Completed').length

  if (sessionLoading) {
    return (
      <main className="auth-page" aria-busy="true" role="status">
        <p>Checking your session…</p>
      </main>
    )
  }

  if (!user) {
    return <AuthScreen onAuthenticate={handleAuthenticate} initialError={sessionError} />
  }

  return (
    <div className="app-shell">
      <SystemBanner />
      <Navbar
        user={user}
        onLogout={handleLogout}
        notifications={activities}
        unreadCount={activities.filter((activity) => !activity.read).length}
        onNotificationsOpen={markNotificationsRead}
        search={search}
        onSearchChange={setSearch}
        onMenuClick={() => setShowSidebar((visible) => !visible)}
        onHomeClick={() => setActivePage('Dashboard')}
      />
      <div className="workspace">
        <Sidebar
          activePage={activePage}
          isOpen={showSidebar}
          taskCount={tasks.length}
          onNavigate={(page) => {
            setActivePage(page)
            setShowSidebar(false)
          }}
        />
        {showSidebar && (
          <button
            type="button"
            className="sidebar-backdrop"
            aria-label="Close navigation menu"
            onClick={() => setShowSidebar(false)}
          />
        )}
        <main className="main-content" id="dashboard">
          <div className="page-heading">
            <div>
              <p className="eyebrow">{activePage === 'Dashboard' ? todayLabel : 'WORKSPACE'}</p>
              <h1>{title}</h1>
              <p className="page-description">{description}</p>
            </div>
            {activePage !== 'Settings' && activePage !== 'Analytics' && activePage !== 'Activity & chat' && (
              <button
                type="button"
                className="primary-button"
                onClick={() => setShowTaskForm((visible) => !visible)}
                aria-expanded={showTaskForm}
              >
                <span aria-hidden="true">+</span>
                {showTaskForm ? 'Close form' : 'New task'}
              </button>
            )}
          </div>

          {activePage === 'Dashboard' && (
            <section className="overview-grid" aria-label="Task overview">
              <article className="overview-card">
                <span className="overview-icon icon-lilac" aria-hidden="true">◷</span>
                <div><p>Active tasks</p><strong>{activeCount}</strong></div>
                <span className="overview-note">Across your workspace</span>
              </article>
              <article className="overview-card">
                <span className="overview-icon icon-mint" aria-hidden="true">✓</span>
                <div><p>Completed</p><strong>{completedCount}</strong></div>
                <span className="overview-note">Nice work, team</span>
              </article>
              <article className="overview-card">
                <span className="overview-icon icon-peach" aria-hidden="true">↗</span>
                <div>
                  <p>Due this week</p>
                  <strong>
                    {tasks.filter((task) => {
                      if (task.status === 'Completed') return false
                      if (!task.dueDate) return false
                      const [year, month, day] = task.dueDate.split('-').map(Number)
                      const due = Date.UTC(year, month - 1, day)
                      const now = new Date()
                      const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
                      const daysUntilDue = (due - today) / 86400000
                      return daysUntilDue >= 0 && daysUntilDue <= 7
                    }).length}
                  </strong>
                </div>
                <span className="overview-note">Keep things on track</span>
              </article>
            </section>
          )}

          {showTaskForm && activePage !== 'Settings' && activePage !== 'Analytics' && activePage !== 'Activity & chat' && (
            <TaskForm
              onTaskCreated={handleTaskCreated}
              onCancel={() => setShowTaskForm(false)}
            />
          )}

          {toast && <p className="toast-message" role="status">{toast}</p>}
          {taskError && <p className="toast-message" role="alert">{taskError}</p>}

          {activePage === 'Settings' ? (
            <section className="settings-card">
              <div>
                <h2>Workspace preferences</h2>
                <p>Personalize how you keep up with work in PulseWorks AI.</p>
              </div>
              <label className="settings-row">
                <span><strong>Email notifications</strong><small>Receive updates when a task is assigned to you.</small></span>
                <input type="checkbox" defaultChecked aria-label="Email notifications" />
              </label>
              <label className="settings-row">
                <span><strong>Weekly summary</strong><small>Get a Monday summary of your team's progress.</small></span>
                <input type="checkbox" aria-label="Weekly summary" />
              </label>
            </section>
          ) : activePage === 'Analytics' ? (
            <Analytics />
          ) : activePage === 'Activity & chat' ? (
            <WorkspaceActivity
              activities={activities}
              messages={messages}
              status={realtimeStatus}
              error={realtimeError}
              onSendMessage={sendWorkspaceMessage}
            />
          ) : (
            <section className="task-section">
              <div className="section-heading">
                <div>
                  <h2>{activePage === 'Completed tasks' ? 'Recently completed' : 'Your tasks'}</h2>
                  <p>{visibleTasks.length} {visibleTasks.length === 1 ? 'task' : 'tasks'} in view</p>
                </div>
                <label className="filter-label">
                  <span className="sr-only">Filter tasks by status</span>
                  <select
                    aria-label="Filter tasks by status"
                    onChange={(event) => {
                      if (event.target.value === 'all') setActivePage('Tasks')
                      else setActivePage(event.target.value)
                    }}
                    value={activePage === 'Completed tasks' ? 'Completed tasks' : 'all'}
                  >
                    <option value="all">All tasks</option>
                    <option value="Completed tasks">Completed</option>
                  </select>
                </label>
              </div>
              {tasksLoading ? (
                <div className="empty-state" aria-busy="true" role="status">
                  <p>Loading tasks…</p>
                </div>
              ) : tasksLoadError ? (
                <div className="empty-state" role="alert">
                  <h3>Tasks are unavailable</h3>
                  <p>{tasksLoadError}</p>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setTasksLoading(true)
                      setTasksLoadError('')
                      setReloadTasks((count) => count + 1)
                    }}
                  >
                    Retry loading tasks
                  </button>
                </div>
              ) : visibleTasks.length > 0 ? (
                <div className="task-list">
                  {visibleTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      onStatusChange={updateTaskStatus}
                      onDelete={deleteTask}
                      onAttachmentDelete={deleteTaskAttachment}
                      onSummarize={summarizeTask}
                      summary={taskSummaries[task.id] || ''}
                      summaryLoading={summaryTaskId === task.id}
                      summaryDisabled={summaryTaskId !== null}
                      disabled={actionTaskId !== null}
                    />
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <span aria-hidden="true">✦</span>
                  <h3>No tasks found</h3>
                  <p>Try a different search or create a new task to get started.</p>
                  <button type="button" className="text-button" onClick={() => setShowTaskForm(true)}>
                    Create a task
                  </button>
                </div>
              )}
            </section>
          )}
          <footer className="page-footer">Made for focused teams <span aria-hidden="true">·</span> PulseWorks AI</footer>
        </main>
      </div>
    </div>
  )
}

export default App
