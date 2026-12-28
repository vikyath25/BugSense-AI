import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import {
  Bot,
  ArrowRight,
  Wifi,
  WifiOff,
  ChevronDown,
  ChevronUp,
  UserCheck,
  Trash2,
  Sparkles,
  CheckCircle2,
  RotateCcw,
  Loader2,
} from 'lucide-react';
import api from '../api';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

const COLUMNS = [
  { id: 'Open', label: 'Open', dotColor: 'bg-amber-500', badgeBg: 'bg-amber-50 text-amber-700' },
  {
    id: 'In Progress',
    label: 'In Progress',
    dotColor: 'bg-blue-500',
    badgeBg: 'bg-blue-50 text-blue-700',
  },
  {
    id: 'Testing',
    label: 'Testing',
    dotColor: 'bg-indigo-500',
    badgeBg: 'bg-indigo-50 text-indigo-700',
  },
  {
    id: 'Resolved',
    label: 'Resolved',
    dotColor: 'bg-emerald-500',
    badgeBg: 'bg-emerald-50 text-emerald-700',
  },
];

const SEVERITY_STYLES = {
  Critical: 'border-rose-200 bg-rose-50 text-rose-700',
  High: 'border-orange-200 bg-orange-50 text-orange-700',
  Medium: 'border-amber-200 bg-amber-50 text-amber-700',
  Low: 'border-slate-200 bg-slate-100 text-slate-700',
};

const KanbanBoard = ({
  projectId,
  issues: controlledIssues,
  onIssuesChange,
  isAdmin = false,
  userRole = null,
  currentUserId = null,
}) => {
  const [internalIssues, setInternalIssues] = useState([]);
  const [socketConnected, setSocketConnected] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [expandedCards, setExpandedCards] = useState({});
  const [statusError, setStatusError] = useState('');
  const [qaNotice, setQaNotice] = useState('');
  const [teamMembers, setTeamMembers] = useState([]);
  const [aiVerifications, setAiVerifications] = useState({});
  const [testOutputs, setTestOutputs] = useState({});
  const [verifyingId, setVerifyingId] = useState(null);

  const loadTeamMembers = () => {
    api
      .get('/auth/team')
      .then(({ data }) => {
        if (Array.isArray(data?.members)) {
          setTeamMembers(data.members);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadTeamMembers();
  }, []);

  const isControlled = Array.isArray(controlledIssues);
  const rawBoardIssues = isControlled ? controlledIssues : internalIssues;
  // Defense-in-depth visibility filter: non-Admins see only issues assigned to themselves
  const boardIssues =
    isAdmin || !currentUserId
      ? rawBoardIssues
      : rawBoardIssues.filter(
          (item) => String(item.assignee?._id || item.assignee || '') === String(currentUserId)
        );

  const isControlledRef = useRef(isControlled);
  const onIssuesChangeRef = useRef(onIssuesChange);
  const isAdminRef = useRef(isAdmin);
  const currentUserIdRef = useRef(currentUserId);
  useEffect(() => {
    isControlledRef.current = isControlled;
    onIssuesChangeRef.current = onIssuesChange;
    isAdminRef.current = isAdmin;
    currentUserIdRef.current = currentUserId;
  }, [isControlled, onIssuesChange, isAdmin, currentUserId]);

  // Fetch issues directly if parent did not supply controlledIssues
  useEffect(() => {
    if (!projectId || isControlled) {
      return;
    }

    let cancelled = false;
    api
      .get(`/issues/${projectId}`)
      .then(({ data }) => {
        if (!cancelled && Array.isArray(data?.issues)) {
          setInternalIssues(data.issues);
        }
      })
      .catch((err) => {
        console.error('Failed to load project issues:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, isControlled]);

  const applyIssuesUpdate = (updater) => {
    if (isControlledRef.current && onIssuesChangeRef.current) {
      onIssuesChangeRef.current(updater);
    } else {
      setInternalIssues(updater);
    }
  };

  // Real-time Socket.IO subscription per project room
  useEffect(() => {
    if (!projectId) {
      return undefined;
    }

    const token = sessionStorage.getItem('token');
    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    const handleConnect = () => {
      setSocketConnected(true);
      socket.emit('join_project', projectId);
    };

    const handleDisconnect = () => {
      setSocketConnected(false);
    };

    const handleIssueCreated = (newIssue) => {
      if (!newIssue || String(newIssue.projectId) !== String(projectId)) {
        return;
      }

      const assigneeId = String(newIssue.assignee?._id || newIssue.assignee || '');
      if (
        !isAdminRef.current &&
        currentUserIdRef.current &&
        assigneeId !== String(currentUserIdRef.current)
      ) {
        return;
      }

      applyIssuesUpdate((prev) => {
        if (prev.some((item) => item._id === newIssue._id)) {
          return prev.map((item) => (item._id === newIssue._id ? newIssue : item));
        }
        return [newIssue, ...prev];
      });
    };

    const handleIssueUpdated = (updatedIssue) => {
      if (!updatedIssue || String(updatedIssue.projectId) !== String(projectId)) {
        return;
      }

      const assigneeId = String(updatedIssue.assignee?._id || updatedIssue.assignee || '');
      if (
        !isAdminRef.current &&
        currentUserIdRef.current &&
        assigneeId !== String(currentUserIdRef.current)
      ) {
        applyIssuesUpdate((prev) => prev.filter((item) => item._id !== updatedIssue._id));
        return;
      }

      applyIssuesUpdate((prev) => {
        const exists = prev.some((item) => item._id === updatedIssue._id);
        if (!exists) {
          return [updatedIssue, ...prev];
        }
        return prev.map((item) => (item._id === updatedIssue._id ? updatedIssue : item));
      });
    };

    const handleIssueDeleted = (payload) => {
      if (!payload?._id || String(payload.projectId) !== String(projectId)) {
        return;
      }
      applyIssuesUpdate((prev) => prev.filter((item) => item._id !== payload._id));
    };

    const handleTeamUpdated = () => {
      loadTeamMembers();
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('issue_created', handleIssueCreated);
    socket.on('issue_updated', handleIssueUpdated);
    socket.on('issue_deleted', handleIssueDeleted);
    socket.on('team_updated', handleTeamUpdated);

    if (socket.connected) {
      handleConnect();
    }

    return () => {
      socket.emit('leave_project', projectId);
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('issue_created', handleIssueCreated);
      socket.off('issue_updated', handleIssueUpdated);
      socket.off('issue_deleted', handleIssueDeleted);
      socket.off('team_updated', handleTeamUpdated);
      socket.disconnect();
      setSocketConnected(false);
    };
  }, [projectId]);

  const handleStatusChange = async (issueId, newStatus, extraBody = {}) => {
    setStatusError('');
    setQaNotice('');
    setUpdatingId(issueId);

    const previousSnapshot = boardIssues;
    applyIssuesUpdate((prev) =>
      prev.map((item) => (item._id === issueId ? { ...item, status: newStatus } : item))
    );

    try {
      const { data } = await api.patch(`/issues/${issueId}/status`, {
        status: newStatus,
        ...extraBody,
      });
      if (data?.issue) {
        const updatedAssigneeId = String(
          data.issue.assignee?._id || data.issue.assignee || ''
        );
        if (extraBody.solved === false) {
          setQaNotice(
            `Not solved in Testing — returned to ${data.issue.assignee?.name || 'Developer'} (In Progress).`
          );
        }
        if (!isAdmin && currentUserId && updatedAssigneeId !== String(currentUserId)) {
          // Issue moved to another role (e.g., Developer -> Testing/Tester, or Tester -> Developer); remove from my board
          applyIssuesUpdate((prev) => prev.filter((item) => item._id !== issueId));
        } else {
          applyIssuesUpdate((prev) =>
            prev.map((item) => (item._id === issueId ? data.issue : item))
          );
        }
      }
    } catch (err) {
      applyIssuesUpdate(() => previousSnapshot);
      setStatusError(err.response?.data?.message || 'Failed to update issue status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleAssigneeChange = async (issueId, assigneeId) => {
    setStatusError('');
    setUpdatingId(issueId);

    const previousSnapshot = boardIssues;
    const matchedMember = teamMembers.find((m) => m._id === assigneeId) || null;

    applyIssuesUpdate((prev) =>
      prev.map((item) => (item._id === issueId ? { ...item, assignee: matchedMember } : item))
    );

    try {
      const { data } = await api.patch(`/issues/${issueId}/status`, {
        assignee: assigneeId || null,
      });
      if (data?.issue) {
        applyIssuesUpdate((prev) =>
          prev.map((item) => (item._id === issueId ? data.issue : item))
        );
      }
    } catch (err) {
      applyIssuesUpdate(() => previousSnapshot);
      setStatusError(err.response?.data?.message || 'Failed to update assignee.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteIssue = async (issueId) => {
    setStatusError('');
    setUpdatingId(issueId);

    const previousSnapshot = boardIssues;
    applyIssuesUpdate((prev) => prev.filter((item) => item._id !== issueId));

    try {
      await api.delete(`/issues/${issueId}`);
    } catch (err) {
      applyIssuesUpdate(() => previousSnapshot);
      setStatusError(err.response?.data?.message || 'Failed to delete issue.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleAiVerify = async (issueId) => {
    setStatusError('');
    setQaNotice('');
    setVerifyingId(issueId);

    try {
      const { data } = await api.post(`/issues/${issueId}/ai-verify`, {
        testOutput: testOutputs[issueId] || '',
      });
      if (data?.verification) {
        setAiVerifications((prev) => ({ ...prev, [issueId]: data.verification }));
      }

      if (data?.issue) {
        const updatedAssigneeId = String(
          data.issue.assignee?._id || data.issue.assignee || ''
        );
        if (data.autoReopened) {
          setQaNotice(
            `AI QA check failed — bug is not solved. Returned to ${
              data.issue.assignee?.name || 'Developer'
            } (In Progress).`
          );
        }

        if (!isAdmin && currentUserId && updatedAssigneeId !== String(currentUserId)) {
          applyIssuesUpdate((prev) => prev.filter((item) => item._id !== issueId));
        } else {
          applyIssuesUpdate((prev) =>
            prev.map((item) => (item._id === issueId ? data.issue : item))
          );
        }
      }
    } catch (err) {
      setStatusError(err.response?.data?.message || 'AI verification failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  const canMarkResolved = (issue) => {
    if (isAdmin) return true;
    return (
      userRole === 'Tester' &&
      Boolean(currentUserId) &&
      String(issue.assignee?._id || issue.assignee || '') === String(currentUserId)
    );
  };

  const getNextStatus = (currentStatus) => {
    const idx = COLUMNS.findIndex((col) => col.id === currentStatus);
    if (idx === -1 || idx === COLUMNS.length - 1) return null;
    return COLUMNS[idx + 1].id;
  };

  const toggleExpand = (id) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-3">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-700">Board</h2>
        <div className="flex flex-wrap items-center gap-3">
          {qaNotice && (
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
              {qaNotice}
            </span>
          )}
          {statusError && (
            <span className="text-xs font-medium text-rose-600">{statusError}</span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
              socketConnected
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {socketConnected ? (
              <>
                <Wifi className="h-3 w-3" />
                Live
              </>
            ) : (
              <>
                <WifiOff className="h-3 w-3" />
                Connecting...
              </>
            )}
          </span>
        </div>
      </div>

      {/* 4-Column Kanban Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((column) => {
          const columnIssues = boardIssues.filter((issue) => issue.status === column.id);

          return (
            <div
              key={column.id}
              className="flex min-h-[380px] flex-col rounded-2xl border border-slate-200/80 bg-slate-100/60 p-3"
            >
              {/* Column Header */}
              <div className="mb-3 flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${column.dotColor}`} />
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    {column.label}
                  </h3>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${column.badgeBg}`}
                >
                  {columnIssues.length}
                </span>
              </div>

              {/* Cards Stack */}
              <div className="flex-1 space-y-2.5">
                {columnIssues.length === 0 ? (
                  <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-slate-300/80 text-xs text-slate-400">
                    Empty
                  </div>
                ) : (
                  columnIssues.map((issue) => {
                    const nextStatus = getNextStatus(issue.status);
                    const isExpanded = Boolean(expandedCards[issue._id]);
                    const canDelete = isAdmin && issue.status === 'Resolved';

                    return (
                      <article
                        key={issue._id}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-indigo-200 hover:shadow"
                      >
                        {/* Badges + Admin Delete */}
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                SEVERITY_STYLES[issue.severity] || SEVERITY_STYLES.Medium
                              }`}
                            >
                              {issue.severity}
                            </span>

                            {issue.source === 'SDK-Auto' && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-purple-200 bg-purple-100 px-2 py-0.5 text-[11px] font-semibold text-purple-800">
                                <Bot className="h-3 w-3" />
                                SDK-Auto
                              </span>
                            )}

                            {issue.assignee?.name && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                  issue.assignee.role === 'Tester'
                                    ? 'border-teal-200 bg-teal-50 text-teal-800'
                                    : 'border-sky-200 bg-sky-50 text-sky-800'
                                }`}
                              >
                                <UserCheck className="h-3 w-3" />
                                {issue.assignee.name} · {issue.assignee.role}
                              </span>
                            )}
                          </div>

                          {canDelete && (
                            <button
                              type="button"
                              disabled={updatingId === issue._id}
                              onClick={() => handleDeleteIssue(issue._id)}
                              title="Delete resolved bug"
                              aria-label={`Delete ${issue.title}`}
                              className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        {/* Title & Description */}
                        <h4 className="text-sm font-semibold leading-snug text-slate-900">
                          {issue.title}
                        </h4>

                        {issue.description && (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                            {issue.description}
                          </p>
                        )}

                        {/* Compact Tags */}
                        {Array.isArray(issue.tags) && issue.tags.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {issue.tags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Collapsible AI Cause & Steps */}
                        {(issue.possibleCause ||
                          (Array.isArray(issue.debuggingSteps) &&
                            issue.debuggingSteps.length > 0)) && (
                          <div className="mt-2 pt-1.5">
                            <button
                              type="button"
                              onClick={() => toggleExpand(issue._id)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700"
                            >
                              {isExpanded ? (
                                <>
                                  <ChevronUp className="h-3 w-3" />
                                  Hide AI Triage
                                </>
                              ) : (
                                <>
                                  <ChevronDown className="h-3 w-3" />
                                  AI Triage
                                </>
                              )}
                            </button>

                            {isExpanded && (
                              <div className="mt-1.5 space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                                {issue.possibleCause && (
                                  <p>
                                    <span className="font-semibold text-slate-800">Cause: </span>
                                    {issue.possibleCause}
                                  </p>
                                )}
                                {Array.isArray(issue.debuggingSteps) &&
                                  issue.debuggingSteps.length > 0 && (
                                    <ul className="list-disc space-y-0.5 pl-4">
                                      {issue.debuggingSteps.map((step, idx) => (
                                        <li key={idx}>{step}</li>
                                      ))}
                                    </ul>
                                  )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Testing Phase Actions: Tester Pass/Not Solved or AI QA Verification */}
                        {issue.status === 'Testing' && (
                          <div className="mt-2.5 space-y-2 rounded-lg border border-indigo-100 bg-indigo-50/50 p-2.5">
                            <input
                              type="text"
                              value={testOutputs[issue._id] || ''}
                              onChange={(e) =>
                                setTestOutputs((prev) => ({ ...prev, [issue._id]: e.target.value }))
                              }
                              placeholder="Optional: paste test output or error if still failing..."
                              className="w-full rounded-md border border-indigo-200 bg-white px-2 py-1 text-[11px] text-slate-700 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                            />

                            <div className="flex flex-wrap items-center gap-1.5">
                              {canMarkResolved(issue) && (
                                <button
                                  type="button"
                                  disabled={updatingId === issue._id || issue.qaStatus === 'Failed'}
                                  onClick={() => handleStatusChange(issue._id, 'Resolved', { solved: true })}
                                  title={
                                    issue.qaStatus === 'Failed'
                                      ? 'Cannot resolve after QA failure — return to Developer'
                                      : 'Mark solved and move to Resolved'
                                  }
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Solved
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={updatingId === issue._id}
                                onClick={() =>
                                  handleStatusChange(issue._id, 'In Progress', { solved: false })
                                }
                                title="Bug not solved — return to Developer"
                                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Not Solved → Dev
                              </button>

                              <button
                                type="button"
                                disabled={verifyingId === issue._id}
                                onClick={() => handleAiVerify(issue._id)}
                                className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                              >
                                {verifyingId === issue._id ? (
                                  <>
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                    AI Checking...
                                  </>
                                ) : (
                                  <>
                                    <Sparkles className="h-3 w-3" />
                                    AI Verify
                                  </>
                                )}
                              </button>
                            </div>

                            {aiVerifications[issue._id] && (
                              <div className="space-y-1 rounded-md bg-white p-2 text-[11px] text-slate-700 ring-1 ring-indigo-100">
                                <p className="font-medium text-slate-800">
                                  {aiVerifications[issue._id].summary}
                                </p>
                                <ul className="list-disc space-y-0.5 pl-4 text-slate-600">
                                  {aiVerifications[issue._id].testCases.map((tc, idx) => (
                                    <li key={idx}>{tc}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Clean 1-row Footer: Assignee (Admin) + Status + Advance */}
                        <div className="mt-2.5 flex items-center gap-1.5 border-t border-slate-100 pt-2.5">
                          {isAdmin && (
                            <select
                              value={issue.assignee?._id || ''}
                              disabled={updatingId === issue._id}
                              onChange={(e) => handleAssigneeChange(issue._id, e.target.value)}
                              aria-label={`Assign team member for ${issue.title}`}
                              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                            >
                              <option value="">Unassigned</option>
                              {teamMembers.some((m) => m.role === 'Developer') && (
                                <optgroup label="Developers">
                                  {teamMembers
                                    .filter((m) => m.role === 'Developer')
                                    .map((dev) => (
                                      <option key={dev._id} value={dev._id}>
                                        {dev.name}
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                              {teamMembers.some((m) => m.role === 'Tester') && (
                                <optgroup label="Testers">
                                  {teamMembers
                                    .filter((m) => m.role === 'Tester')
                                    .map((tester) => (
                                      <option key={tester._id} value={tester._id}>
                                        {tester.name}
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                            </select>
                          )}

                          <select
                            value={issue.status}
                            disabled={updatingId === issue._id}
                            onChange={(e) => handleStatusChange(issue._id, e.target.value)}
                            aria-label={`Change status for ${issue.title}`}
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                          >
                            {COLUMNS.map((col) => (
                              <option
                                key={col.id}
                                value={col.id}
                                disabled={
                                  col.id === 'Resolved' &&
                                  (!canMarkResolved(issue) ||
                                    (issue.status === 'Testing' && issue.qaStatus === 'Failed'))
                                }
                              >
                                {col.label}
                              </option>
                            ))}
                          </select>

                          {nextStatus &&
                            (nextStatus !== 'Resolved' || canMarkResolved(issue)) && (
                              <button
                                type="button"
                                disabled={
                                  updatingId === issue._id ||
                                  (issue.status === 'Testing' &&
                                    nextStatus === 'Resolved' &&
                                    issue.qaStatus === 'Failed')
                                }
                                onClick={() => handleStatusChange(issue._id, nextStatus)}
                                title={`Move to ${nextStatus}`}
                                className="inline-flex shrink-0 items-center rounded-lg bg-indigo-50 p-1.5 text-indigo-600 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default KanbanBoard;
