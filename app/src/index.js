export { handler } from './resolvers';

// Spike: blocks every transition that has this validator, to prove the block appears.
export const gate = async () => ({
  result: false,
  errorMessage: 'Result Radius: this decision depends on a flagged result.',
});
