import Resolver from '@forge/resolver';
import { issueContext, myFocus, projectPulse } from '../lib/pulse';

const resolver = new Resolver();

resolver.define('getProjectPulse', async (req) => projectPulse(req.payload || {}));
resolver.define('getIssueContext', async (req) => issueContext(req.payload || {}));
resolver.define('getMyFocus', async (req) => myFocus(req.payload || {}));

export const handler = resolver.getDefinitions();
