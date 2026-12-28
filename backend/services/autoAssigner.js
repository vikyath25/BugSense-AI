const User = require('../models/User');

/**
 * Determine which team role owns an issue in a given Kanban status.
 * - 'Open' / 'In Progress' belong to 'Developer'
 * - 'Testing' belongs to 'Tester'
 * - 'Resolved' preserves the existing assignee
 *
 * @param {string} status
 * @returns {'Developer'|'Tester'|null}
 */
const getTargetRoleForStatus = (status) => {
  if (status === 'Testing') {
    return 'Tester';
  }
  if (status === 'Open' || status === 'In Progress') {
    return 'Developer';
  }
  return null;
};

/**
 * Auto-assign an issue to a real registered user of the target role
 * ('Developer' or 'Tester'), picking the least-loaded member in the project.
 * Returns null if no users with that role have registered yet.
 *
 * @param {object} params
 * @param {'Developer'|'Tester'} params.role
 * @param {string|import('mongoose').Types.ObjectId} [params.projectId]
 * @param {import('mongoose').Model} [params.IssueModel]
 * @returns {Promise<import('mongoose').Document|null>}
 */
const autoAssignByRole = async ({ role, projectId, IssueModel }) => {
  if (!role) {
    return null;
  }

  const candidates = await User.find({ role })
    .select('_id name email role')
    .sort({ createdAt: 1 });

  if (candidates.length === 0) {
    return null;
  }

  if (projectId && IssueModel) {
    const activeStatuses = role === 'Tester' ? ['Testing'] : ['Open', 'In Progress'];
    const activeCounts = await IssueModel.aggregate([
      {
        $match: {
          projectId,
          status: { $in: activeStatuses },
          assignee: { $ne: null },
        },
      },
      { $group: { _id: '$assignee', count: { $sum: 1 } } },
    ]);

    const countMap = new Map(activeCounts.map((row) => [String(row._id), row.count]));
    candidates.sort(
      (a, b) => (countMap.get(String(a._id)) || 0) - (countMap.get(String(b._id)) || 0)
    );
  }

  return candidates[0];
};

module.exports = {
  getTargetRoleForStatus,
  autoAssignByRole,
};
