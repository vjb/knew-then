import Resolver from '@forge/resolver';
import { buildContext, getOpening } from '../past';

const resolver = new Resolver();

// The panel's first call brings the slider's stops and the first view together; later moves fetch one view each.
resolver.define('getOpening', ({ payload }) => getOpening(payload.issueKey, payload.wantedAt));

resolver.define('getView', ({ payload }) => buildContext(payload.issueKey, payload.asOf, undefined, { forPanel: true }));

export const handler = resolver.getDefinitions();
