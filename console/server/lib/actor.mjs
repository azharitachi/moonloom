// Who is doing the current work: set per request (or per approved request being run), read wherever a task starts or a store's history is written.
// { email, role, via: [emails of the people who approved it] }
import { AsyncLocalStorage } from 'node:async_hooks';

export const actorStore = new AsyncLocalStorage();
// "ana@x.com" or "ana@x.com (approved by bo@x.com, cy@x.com)"; '' when nobody is signed in (a scheduled or start-up task)
export function actorName(value = actorStore.getStore()) {
  if (!value?.email) return '';
  return value.via?.length ? `${value.email} (approved by ${value.via.join(', ')})` : value.email;
}
