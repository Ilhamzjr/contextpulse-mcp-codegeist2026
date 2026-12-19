import api, { route } from '@forge/api';

const FIELDS = [
  'summary', 'status', 'assignee', 'reporter', 'priority', 'duedate',
  'updated', 'created', 'labels', 'issuetype', 'project', 'description',
  'comment', 'issuelinks', 'subtasks'
];

function cleanProjectKey(value) {
  const key = String(value || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw new Error('projectKey must be a Jira project key such as KAN');
  return key;
}

function cleanIssueKey(value) {
  const key = String(value || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) throw new Error('issueKey must be a Jira issue key such as KAN-1');
  return key;
}

async function jira(path, options = {}) {
  const response = await api.asUser().requestJira(path, {
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    ...options
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Jira request failed (${response.status}): ${body.slice(0, 300)}`);
  }
  return response.json();
}

async function searchIssues(jql, maxResults = 50) {
  const data = await jira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    body: JSON.stringify({ jql, maxResults, fields: FIELDS })
  });
  return data.issues || [];
}

function adfText(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'text' && node.text) out.push(node.text);
  for (const child of node.content || []) adfText(child, out);
  return out;
}

function daysBetween(from, to) {
  return Math.floor((to.getTime() - from.getTime()) / 86400000);
}

function summarizeIssue(issue, now = new Date()) {
  const f = issue.fields || {};
  const due = f.duedate ? new Date(`${f.duedate}T23:59:59Z`) : null;
  const updated = f.updated ? new Date(f.updated) : null;
  const staleDays = updated ? Math.max(0, daysBetween(updated, now)) : null;
  const overdueDays = due && due < now ? Math.max(1, daysBetween(due, now)) : 0;
  const dueInDays = due ? daysBetween(now, due) : null;
  const priority = f.priority?.name || 'None';
  const status = f.status?.name || 'Unknown';
  const description = adfText(f.description).join(' ').replace(/\s+/g, ' ').trim();
  const flags = [];
  let riskScore = 0;
  if (overdueDays > 0) { flags.push(`overdue by ${overdueDays} day(s)`); riskScore += 40; }
  else if (dueInDays !== null && dueInDays <= 2) { flags.push(`due in ${Math.max(0, dueInDays)} day(s)`); riskScore += 20; }
  if (!f.assignee) { flags.push('unassigned'); riskScore += 20; }
  if (staleDays !== null && staleDays >= 7) { flags.push(`stale for ${staleDays} day(s)`); riskScore += 15; }
  if (/highest/i.test(priority)) { flags.push('highest priority'); riskScore += 15; }
  else if (/high/i.test(priority)) { flags.push('high priority'); riskScore += 10; }
  if (/block/i.test(status)) { flags.push('blocked status'); riskScore += 20; }
  if (!description) { flags.push('no description'); riskScore += 5; }
  return {
    key: issue.key,
    summary: f.summary || '',
    type: f.issuetype?.name || 'Issue',
    status,
    statusCategory: f.status?.statusCategory?.name || '',
    priority,
    assignee: f.assignee?.displayName || null,
    reporter: f.reporter?.displayName || null,
    projectKey: f.project?.key || null,
    dueDate: f.duedate || null,
    dueInDays,
    overdueDays,
    staleDays,
    updated: f.updated || null,
    labels: f.labels || [],
    description: description ? description.slice(0, 600) : null,
    commentCount: f.comment?.total ?? f.comment?.comments?.length ?? 0,
    linkedIssues: (f.issuelinks || []).map((link) => ({
      relation: link.type?.outward || link.type?.inward || 'linked',
      key: link.outwardIssue?.key || link.inwardIssue?.key || null,
      summary: link.outwardIssue?.fields?.summary || link.inwardIssue?.fields?.summary || null,
      status: link.outwardIssue?.fields?.status?.name || link.inwardIssue?.fields?.status?.name || null
    })).filter((link) => link.key),
    subtaskCount: (f.subtasks || []).length,
    riskScore,
    flags
  };
}

function countBy(items, pick) {
  return items.reduce((acc, item) => {
    const key = pick(item) || 'Unknown';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

export async function projectPulse(input = {}) {
  const projectKey = cleanProjectKey(input.projectKey);
  const issues = await searchIssues(
    `project = ${projectKey} AND statusCategory != Done ORDER BY duedate ASC, priority DESC, updated ASC`,
    100
  );
  const open = issues.map((issue) => summarizeIssue(issue));
  const attention = [...open].sort((a, b) => b.riskScore - a.riskScore).filter((i) => i.riskScore > 0).slice(0, 10);
  const overdue = open.filter((i) => i.overdueDays > 0);
  const unassigned = open.filter((i) => !i.assignee);
  const stale = open.filter((i) => (i.staleDays ?? 0) >= 7);
  const health = overdue.length || attention.some((i) => i.riskScore >= 55)
    ? 'at risk'
    : attention.length ? 'needs attention' : 'on track';
  return {
    projectKey,
    generatedAt: new Date().toISOString(),
    health,
    headline: `${projectKey} is ${health}: ${open.length} open issue(s), ${overdue.length} overdue, ${unassigned.length} unassigned, ${stale.length} stale.`,
    totals: { open: open.length, overdue: overdue.length, unassigned: unassigned.length, stale: stale.length },
    byStatus: countBy(open, (i) => i.status),
    byPriority: countBy(open, (i) => i.priority),
    byAssignee: countBy(open, (i) => i.assignee || 'Unassigned'),
    attention,
    recommendedNextActions: attention.slice(0, 3).map((i) =>
      `${i.key}: ${i.flags.join(', ') || 'review'} - ${i.assignee ? `ask ${i.assignee} for the next update` : 'assign an owner'}${i.dueDate ? ` before ${i.dueDate}` : ''}.`
    )
  };
}

export async function issueContext(input = {}) {
  const issueKey = cleanIssueKey(input.issueKey);
  const issue = await jira(route`/rest/api/3/issue/${issueKey}?fields=${FIELDS.join(',')}`);
  const brief = summarizeIssue(issue);
  return {
    ...brief,
    generatedAt: new Date().toISOString(),
    handoff: `${brief.key} (${brief.type}) is ${brief.status}, priority ${brief.priority}, owned by ${brief.assignee || 'nobody yet'}${brief.dueDate ? `, due ${brief.dueDate}` : ''}. ${brief.flags.length ? `Watch: ${brief.flags.join(', ')}.` : 'No risk flags detected.'}`,
    recommendedNextActions: [
      brief.assignee ? `Confirm the next step and ETA with ${brief.assignee}.` : 'Assign an owner before starting work.',
      brief.description ? 'Check the description and latest comments for acceptance criteria.' : 'Add acceptance criteria; the description is empty.',
      brief.linkedIssues.length ? `Review ${brief.linkedIssues.length} linked issue(s) for dependencies.` : 'No linked dependencies were found.'
    ]
  };
}

export async function myFocus(input = {}) {
  const limit = Math.min(20, Math.max(1, Number(input.limit) || 8));
  const issues = await searchIssues(
    'assignee = currentUser() AND statusCategory != Done ORDER BY duedate ASC, priority DESC, updated ASC',
    50
  );
  const ranked = issues.map((issue) => summarizeIssue(issue))
    .sort((a, b) => b.riskScore - a.riskScore || String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')))
    .slice(0, limit);
  return {
    generatedAt: new Date().toISOString(),
    headline: ranked.length ? `Start with ${ranked[0].key}: ${ranked[0].summary}` : 'No open issues are assigned to you.',
    focus: ranked
  };
}
