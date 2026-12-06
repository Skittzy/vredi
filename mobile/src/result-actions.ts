export type ResultAction = 'sell' | 'give' | 'recycle';

const allActions: ResultAction[] = ['sell', 'give', 'recycle'];

export function resultActions(
  outcome: ResultAction | 'unknown',
  resalePlausible: boolean,
): ResultAction[] {
  if (outcome === 'recycle' && !resalePlausible) return ['recycle'];
  return resalePlausible ? allActions : ['give', 'recycle'];
}
