import Resolver from '@forge/resolver';
import { buildContext, getMoments } from '../past';

const resolver = new Resolver();

// The panel asks for the slider's stops first, then for the view at each stop.
resolver.define('getMoments', ({ payload }) => getMoments(payload.issueKey));

resolver.define('getView', ({ payload }) => buildContext(payload.issueKey, payload.asOf));

export const handler = resolver.getDefinitions();
