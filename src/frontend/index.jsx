import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Button, Heading, Stack, Text, Textfield } from '@forge/react';
import { invoke } from '@forge/bridge';

function IssueLine({ issue }) {
  return (
    <Box padding="space.150">
      <Text>{issue.key} · {issue.summary}</Text>
      <Text>{issue.status} · {issue.priority} · {issue.assignee || 'Unassigned'}{issue.dueDate ? ` · due ${issue.dueDate}` : ''} · risk {issue.riskScore}</Text>
      {issue.flags?.length ? <Text>Flags: {issue.flags.join(', ')}</Text> : null}
    </Box>
  );
}

const App = () => {
  const [projectKey, setProjectKey] = useState('KAN');
  const [pulse, setPulse] = useState(null);
  const [focus, setFocus] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const loadPulse = async (key = projectKey) => {
    setLoading(true);
    setError('');
    try {
      setPulse(await invoke('getProjectPulse', { projectKey: key }));
    } catch (e) {
      setError(e.message || 'Could not load the project pulse. Check the project key and try again.');
    } finally {
      setLoading(false);
    }
  };

  const loadFocus = async () => {
    setLoading(true);
    setError('');
    try {
      setFocus(await invoke('getMyFocus', { limit: 8 }));
    } catch (e) {
      setError(e.message || 'Could not load your focus list.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadPulse('KAN'); }, []);

  return (
    <Stack space="space.300">
      <Heading size="large">ContextPulse MCP</Heading>
      <Text>Live Jira team context for humans and AI agents: what is at risk, who owns it, and what to do next. The same engine powers the get_project_pulse, get_issue_context, and get_my_focus MCP tools in Rovo.</Text>
      <Stack space="space.100">
        <Text>Project key</Text>
        <Textfield value={projectKey} onChange={(e) => setProjectKey(e.target.value.toUpperCase())} placeholder="KAN" />
        <Button appearance="primary" onClick={() => loadPulse()} isDisabled={loading}>Run project pulse</Button>
        <Button onClick={loadFocus} isDisabled={loading}>Show my focus</Button>
      </Stack>
      {loading ? <Text>Reading Jira context...</Text> : null}
      {error ? <Text>{error}</Text> : null}
      {pulse ? (
        <Stack space="space.200">
          <Heading size="medium">{pulse.headline}</Heading>
          <Text>Health: {pulse.health} · Open: {pulse.totals.open} · Overdue: {pulse.totals.overdue} · Unassigned: {pulse.totals.unassigned} · Stale: {pulse.totals.stale}</Text>
          <Heading size="small">Needs attention</Heading>
          {pulse.attention.length ? pulse.attention.map((issue) => <IssueLine key={issue.key} issue={issue} />) : <Text>Nothing is flagged. This project looks on track.</Text>}
          <Heading size="small">Recommended next actions</Heading>
          {pulse.recommendedNextActions.map((action) => <Text key={action}>• {action}</Text>)}
        </Stack>
      ) : null}
      {focus ? (
        <Stack space="space.200">
          <Heading size="medium">My focus</Heading>
          <Text>{focus.headline}</Text>
          {focus.focus.map((issue) => <IssueLine key={issue.key} issue={issue} />)}
        </Stack>
      ) : null}
      <Text>Try in Rovo: “Use get_project_pulse for project {projectKey || 'KAN'}” or “Use get_my_focus”.</Text>
    </Stack>
  );
};

ForgeReconciler.render(<App />);
