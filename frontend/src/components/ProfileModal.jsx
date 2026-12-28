import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
  Copy,
  Check,
  Lock,
  Loader2,
  User as UserIcon,
} from 'lucide-react';
import api from '../api';

const ProfileModal = ({ isOpen, onClose, user }) => {
  const [adminProjects, setAdminProjects] = useState([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [revealedIds, setRevealedIds] = useState({});
  const [copiedId, setCopiedId] = useState(null);
  const [error, setError] = useState('');

  const isAdmin = user?.role === 'Admin';

  useEffect(() => {
    if (!isOpen) {
      setRevealedIds({});
      setCopiedId(null);
      setError('');
      return;
    }

    if (!isAdmin) {
      return;
    }

    let cancelled = false;
    setLoadingKeys(true);
    setError('');

    api
      .get('/projects/admin/keys')
      .then(({ data }) => {
        if (!cancelled) {
          setAdminProjects(Array.isArray(data?.projects) ? data.projects : []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.response?.data?.message || 'Unable to load SDK keys.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingKeys(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, isAdmin]);

  if (!isOpen) {
    return null;
  }

  const toggleReveal = (projectId) => {
    setRevealedIds((prev) => ({ ...prev, [projectId]: !prev[projectId] }));
  };

  const handleCopy = async (projectId, apiKey) => {
    try {
      await navigator.clipboard.writeText(apiKey);
      setCopiedId(projectId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  const maskKey = (key = '') => {
    if (key.length <= 10) return '••••••••••••';
    return `${key.slice(0, 6)}••••••••••••••••${key.slice(-4)}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <UserIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Profile Dashboard</h2>
              <p className="text-xs text-slate-500">Account details & SDK key management</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close profile dashboard"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-6 p-6">
          {/* User Account Details */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-base font-semibold text-slate-900">{user?.name || 'User'}</p>
                <p className="text-sm text-slate-500">{user?.email || ''}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                {user?.role || 'Tester'}
              </span>
            </div>
          </div>

          {/* Admin-only SDK Keys Section */}
          {isAdmin ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-semibold text-slate-800">
                  Admin Project SDK Keys
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Only Admins can view project SDK keys. Copy a key below and paste it when
                prompted by the <strong>BugSense AI VS Code Extension</strong>.
              </p>

              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}

              {loadingKeys ? (
                <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                  Loading Admin SDK keys...
                </div>
              ) : adminProjects.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                  No projects created yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {adminProjects.map((project) => {
                    const isRevealed = Boolean(revealedIds[project._id]);
                    const isCopied = copiedId === project._id;

                    return (
                      <div
                        key={project._id}
                        className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-800">{project.name}</p>
                          <code className="mt-0.5 block truncate font-mono text-xs text-slate-600">
                            {isRevealed ? project.apiKey : maskKey(project.apiKey)}
                          </code>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleReveal(project._id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {isRevealed ? (
                              <>
                                <EyeOff className="h-3.5 w-3.5" />
                                Hide
                              </>
                            ) : (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                Reveal
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopy(project._id, project.apiKey)}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            {isCopied ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div>
                <p className="font-semibold text-slate-800">SDK Keys Restricted</p>
                <p className="mt-0.5">
                  Project SDK API keys are only visible to <strong>Admin</strong> accounts in
                  their Profile Dashboard.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ProfileModal;
