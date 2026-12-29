import React, { useState, useEffect, useCallback } from 'react';
import { io } from 'socket.io-client';
import {
  Bug,
  Plus,
  Copy,
  Check,
  LogOut,
  KeyRound,
  FolderKanban,
  Loader2,
  ShieldCheck,
  User as UserIcon,
  AlertCircle,
  Eye,
  EyeOff,
  Trash2,
} from 'lucide-react';
import api from './api';
import AnalyticsBar from './components/AnalyticsBar';
import KanbanBoard from './components/KanbanBoard';
import CreateBugModal from './components/CreateBugModal';
import ProfileModal from './components/ProfileModal';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

const AuthScreen = ({ onAuthSuccess }) => {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('Developer');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        mode === 'login'
          ? { email: email.trim(), password }
          : { name: name.trim(), email: email.trim(), password, role };

      const { data } = await api.post(endpoint, payload);

      if (data?.token && data?.user) {
        if (window.PasswordCredential && navigator.credentials?.store) {
          try {
            const cred = new window.PasswordCredential({
              id: email.trim(),
              password,
              name: data.user.name,
            });
            await navigator.credentials.store(cred);
          } catch {
            // Browser may decline credential storage depending on origin/settings
          }
        }
        sessionStorage.setItem('token', data.token);
        sessionStorage.setItem('user', JSON.stringify(data.user));
        onAuthSuccess(data.token, data.user);
      } else {
        setError('Unexpected response from authentication server.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-lg">
        {/* Brand Header */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Bug className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">BugSense AI</h1>
          <p className="mt-1 text-sm text-slate-500">
            Semantic deduplication & AI-powered bug triage
          </p>
        </div>

        {/* Mode Toggle */}
        <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'login'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'register'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Register
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form
          id={mode === 'login' ? 'login-form' : 'register-form'}
          method="post"
          autoComplete="on"
          onSubmit={handleSubmit}
          className="space-y-4"
        >
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-sm font-medium text-slate-700">
                Full Name
              </label>
              <input
                id="auth-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jane Doe"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1 block text-sm font-medium text-slate-700">
              Email Address
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1 block text-sm font-medium text-slate-700">
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-3.5 pr-10 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 transition hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="Tester">Tester</option>
                <option value="Developer">Developer</option>
                <option value="Admin">Admin</option>
              </select>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {mode === 'login' ? 'Signing in...' : 'Creating account...'}
              </>
            ) : mode === 'login' ? (
              'Sign In'
            ) : (
              'Create Account'
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

const OneTimeSdkKeyModal = ({ project, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!project?.apiKey) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(project.apiKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              One-Time SDK Key Created for "{project.name}"
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Copy this SDK key now to configure your <strong>BugSense AI VS Code Extension</strong>.
              For security, it is only displayed once on the dashboard. As an Admin, you can
              retrieve it anytime from your <strong>Profile Dashboard</strong>.
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <code className="truncate font-mono text-xs font-semibold text-slate-800">
            {project.apiKey}
          </code>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Key
              </>
            )}
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>Once dismissed, this key will no longer appear on the front dashboard.</span>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            I've Saved This Key
          </button>
        </div>
      </div>
    </div>
  );
};

const App = () => {
  const [token, setToken] = useState(() => sessionStorage.getItem('token'));
  const [user, setUser] = useState(() => {
    try {
      const saved = sessionStorage.getItem('user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [issues, setIssues] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingIssues, setLoadingIssues] = useState(false);
  const [isBugModalOpen, setIsBugModalOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [oneTimeKeyProject, setOneTimeKeyProject] = useState(null);

  // Inline project creation state (Admin only)
  const [showNewProjectForm, setShowNewProjectForm] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [creatingProject, setCreatingProject] = useState(false);
  const [deletingProject, setDeletingProject] = useState(false);
  const [projectError, setProjectError] = useState('');

  const isAdmin = user?.role === 'Admin';

  const handleLogout = useCallback(() => {
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
    setToken(null);
    setUser(null);
    setProjects([]);
    setSelectedProjectId('');
    setIssues([]);
    setOneTimeKeyProject(null);
    setIsProfileOpen(false);
  }, []);

  // Load workspace projects when authenticated (SDK keys are stripped by backend)
  const fetchProjects = useCallback(async () => {
    if (!token) return;
    setLoadingProjects(true);
    setProjectError('');

    try {
      const { data } = await api.get('/projects');
      const projectList = Array.isArray(data) ? data : data?.projects || [];
      setProjects(projectList);

      if (projectList.length > 0) {
        setSelectedProjectId((prev) =>
          projectList.some((p) => p._id === prev) ? prev : projectList[0]._id
        );
      }
    } catch (err) {
      if (err.response?.status === 401) {
        handleLogout();
      } else {
        setProjectError(
          err.response?.data?.message || 'Could not fetch projects from /api/projects.'
        );
      }
    } finally {
      setLoadingProjects(false);
    }
  }, [token, handleLogout]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  // Listen for newly created projects in real time so Developers & Testers see them immediately
  useEffect(() => {
    if (!token) return undefined;

    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    const handleProjectCreated = (newProject) => {
      if (!newProject?._id) return;
      const sanitized = { ...newProject };
      delete sanitized.apiKey;

      setProjects((prev) => {
        if (prev.some((p) => p._id === sanitized._id)) {
          return prev;
        }
        return [sanitized, ...prev];
      });
      setSelectedProjectId((prev) => prev || sanitized._id);
    };

    const handleProjectDeleted = (payload) => {
      const deletedId = String(payload?._id || '');
      if (!deletedId) return;

      setProjects((prev) => {
        const remaining = prev.filter((p) => String(p._id) !== deletedId);
        setSelectedProjectId((current) =>
          String(current) === deletedId ? remaining[0]?._id || '' : current
        );
        return remaining;
      });
    };

    socket.on('project_created', handleProjectCreated);
    socket.on('project_deleted', handleProjectDeleted);

    return () => {
      socket.off('project_created', handleProjectCreated);
      socket.off('project_deleted', handleProjectDeleted);
      socket.disconnect();
    };
  }, [token]);

  // Load issues for the selected project
  useEffect(() => {
    if (!token || !selectedProjectId) {
      setIssues([]);
      return;
    }

    let cancelled = false;
    setLoadingIssues(true);

    api
      .get(`/issues/${selectedProjectId}`)
      .then(({ data }) => {
        if (!cancelled) {
          setIssues(Array.isArray(data?.issues) ? data.issues : []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          if (err.response?.status === 401) {
            handleLogout();
          } else {
            console.error('Failed to load issues:', err);
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingIssues(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token, selectedProjectId, handleLogout]);

  const handleCreateProject = async (e) => {
    e.preventDefault();
    if (!newProjectName.trim() || !isAdmin) return;

    setCreatingProject(true);
    setProjectError('');

    try {
      const { data } = await api.post('/projects', {
        name: newProjectName.trim(),
      });

      const created = data?.project || data;
      if (created?._id) {
        const sanitizedProject = { ...created };
        const oneTimeKey = sanitizedProject.apiKey;
        delete sanitizedProject.apiKey;

        setProjects((prev) => [sanitizedProject, ...prev]);
        setSelectedProjectId(sanitizedProject._id);
        setNewProjectName('');
        setShowNewProjectForm(false);

        if (oneTimeKey) {
          setOneTimeKeyProject({ ...sanitizedProject, apiKey: oneTimeKey });
        }
      }
    } catch (err) {
      setProjectError(err.response?.data?.message || 'Failed to create project.');
    } finally {
      setCreatingProject(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!isAdmin || !selectedProjectId || deletingProject) return;
    const target = projects.find((p) => p._id === selectedProjectId);
    const label = target?.name ? `"${target.name}"` : 'this project';

    if (!window.confirm(`Delete ${label} and all of its issues? This cannot be undone.`)) {
      return;
    }

    setDeletingProject(true);
    setProjectError('');

    try {
      await api.delete(`/projects/${selectedProjectId}`);
      const remaining = projects.filter((p) => p._id !== selectedProjectId);
      setProjects(remaining);
      setSelectedProjectId(remaining[0]?._id || '');
      if (remaining.length === 0) {
        setIssues([]);
      }
    } catch (err) {
      setProjectError(err.response?.data?.message || 'Failed to delete project.');
    } finally {
      setDeletingProject(false);
    }
  };

  const handleIssueCreated = (newIssue) => {
    const assignedId = String(newIssue?.assignee?._id || newIssue?.assignee || '');
    if (!isAdmin && assignedId !== String(user?._id || '')) {
      return;
    }

    setIssues((prev) => {
      if (prev.some((item) => item._id === newIssue._id)) {
        return prev;
      }
      return [newIssue, ...prev];
    });
  };

  if (!token) {
    return (
      <AuthScreen
        onAuthSuccess={(newToken, newUser) => {
          setToken(newToken);
          setUser(newUser);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Bug className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">BugSense AI</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {user && (
              <button
                type="button"
                onClick={() => setIsProfileOpen(true)}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 transition hover:border-indigo-300 hover:bg-indigo-50/60"
                title="Open Profile Dashboard"
              >
                <UserIcon className="h-3.5 w-3.5 text-indigo-600" />
                <span className="text-xs font-semibold text-slate-800">{user.name}</span>
                <span className="inline-flex items-center gap-1 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                  <ShieldCheck className="h-3 w-3" />
                  {user.role}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Project Selector & Report Bug Toolbar (No SDK Key exposed on front dashboard) */}
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <FolderKanban className="h-4 w-4 text-indigo-600" />
              <label htmlFor="project-select" className="text-sm font-semibold text-slate-700">
                Project:
              </label>
              <select
                id="project-select"
                value={selectedProjectId}
                disabled={loadingProjects}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="min-w-[200px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {projects.length === 0 ? (
                  <option value="">No projects available</option>
                ) : (
                  projects.map((project) => (
                    <option key={project._id} value={project._id}>
                      {project.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setShowNewProjectForm((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Project
                </button>
                {selectedProjectId && (
                  <button
                    type="button"
                    disabled={deletingProject}
                    onClick={handleDeleteProject}
                    title="Delete selected project (Admin only)"
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                  >
                    {deletingProject ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    Delete Project
                  </button>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            disabled={!selectedProjectId}
            onClick={() => setIsBugModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Report Bug
          </button>
        </section>

        {/* Inline New Project Form (Admin only) */}
        {isAdmin && showNewProjectForm && (
          <form
            onSubmit={handleCreateProject}
            className="flex flex-wrap items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4"
          >
            <input
              type="text"
              required
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="Enter new project name (e.g. Checkout Service)..."
              className="min-w-[240px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={creatingProject}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {creatingProject && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Project
            </button>
            <button
              type="button"
              onClick={() => setShowNewProjectForm(false)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </form>
        )}

        {projectError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {projectError}
          </div>
        )}

        {/* Analytics Summary */}
        <AnalyticsBar issues={issues} />

        {/* Live Kanban Board */}
        {loadingIssues ? (
          <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
              Loading project issues...
            </div>
          </div>
        ) : selectedProjectId ? (
          <KanbanBoard
            projectId={selectedProjectId}
            issues={issues}
            onIssuesChange={setIssues}
            isAdmin={isAdmin}
            userRole={user?.role}
            currentUserId={user?._id}
          />
        ) : (
          <div className="flex h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
            <FolderKanban className="mb-2 h-8 w-8 text-slate-400" />
            <p className="text-sm font-semibold text-slate-700">No project selected</p>
            <p className="mt-1 text-xs text-slate-500">
              {isAdmin
                ? 'Create or select a project above to view its live Kanban board.'
                : 'Select a project above to view its live Kanban board.'}
            </p>
          </div>
        )}
      </main>

      {/* Create Bug Modal */}
      <CreateBugModal
        isOpen={isBugModalOpen}
        onClose={() => setIsBugModalOpen(false)}
        projectId={selectedProjectId}
        onIssueCreated={handleIssueCreated}
      />

      {/* Profile Dashboard Modal (Admin SDK keys visible here only) */}
      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        user={user}
      />

      {/* One-time SDK Key Reveal Modal on Project Creation */}
      <OneTimeSdkKeyModal
        project={oneTimeKeyProject}
        onClose={() => setOneTimeKeyProject(null)}
      />
    </div>
  );
};

export default App;
