const getAdminRoom = (projectId) => `project:${String(projectId)}:admins`;
const getUserRoom = (projectId, userId) => `project:${String(projectId)}:user:${String(userId)}`;

const extractId = (entity) => {
  if (!entity) return null;
  if (typeof entity === 'object' && entity._id) return String(entity._id);
  return String(entity);
};

/**
 * Emit issue_created only to Admins in that project and the assigned Developer/Tester.
 */
const emitIssueCreated = (io, issuePayload) => {
  if (!io || !issuePayload?.projectId) return;

  const projectId = String(issuePayload.projectId);
  const assigneeId = extractId(issuePayload.assignee);

  io.to(getAdminRoom(projectId)).emit('issue_created', issuePayload);
  if (assigneeId) {
    io.to(getUserRoom(projectId, assigneeId)).emit('issue_created', issuePayload);
  }
};

/**
 * Emit issue_updated to Admins and the current assignee, and emit issue_deleted
 * to the previous assignee if the bug was reassigned away from them.
 */
const emitIssueUpdated = (io, updatedIssue, previousAssigneeId = null) => {
  if (!io || !updatedIssue?.projectId) return;

  const projectId = String(updatedIssue.projectId);
  const newAssigneeId = extractId(updatedIssue.assignee);
  const prevId = extractId(previousAssigneeId);

  io.to(getAdminRoom(projectId)).emit('issue_updated', updatedIssue);

  if (newAssigneeId) {
    io.to(getUserRoom(projectId, newAssigneeId)).emit('issue_updated', updatedIssue);
  }

  if (prevId && prevId !== newAssigneeId) {
    io.to(getUserRoom(projectId, prevId)).emit('issue_deleted', {
      _id: String(updatedIssue._id),
      projectId,
    });
  }
};

/**
 * Emit issue_deleted to Admins and the issue's assignee.
 */
const emitIssueDeleted = (io, { _id, projectId, assigneeId = null }) => {
  if (!io || !_id || !projectId) return;

  const proj = String(projectId);
  const payload = { _id: String(_id), projectId: proj };

  io.to(getAdminRoom(proj)).emit('issue_deleted', payload);

  const assignee = extractId(assigneeId);
  if (assignee) {
    io.to(getUserRoom(proj, assignee)).emit('issue_deleted', payload);
  }
};

module.exports = {
  getAdminRoom,
  getUserRoom,
  emitIssueCreated,
  emitIssueUpdated,
  emitIssueDeleted,
};
