import { issueContext, myFocus, projectPulse } from './lib/pulse';

function args(payload) {
  return payload?.input || payload?.arguments || payload?.args || payload || {};
}

export async function getProjectPulse(payload) {
  return projectPulse(args(payload));
}

export async function getIssueContext(payload) {
  return issueContext(args(payload));
}

export async function getMyFocus(payload) {
  return myFocus(args(payload));
}
