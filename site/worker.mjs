import { inspectPlan } from '../src/local.mjs';

self.onmessage = async ({data}) => {
  try {
    const reports = [];
    for (const plan of data) reports.push(await inspectPlan(plan));
    self.postMessage({reports});
  } catch (error) {
    self.postMessage({error: error.message || 'Could not finish this review. Try a smaller folder.'});
  }
};
