import { failBox } from '../ui/dialogs.jsx';
import { toast } from '../ui/ui.js';
import { forget, loadCustomers, refresh } from '../state/store.js';

// Run something, tell the person how it went, then refresh what is on screen.
export async function act(fn, done, slug) {
  try {
    const result = await fn();
    if (done) toast(done);
    if (slug) forget(slug);
    await loadCustomers();
    refresh();
    return result;
  } catch (error) {
    await failBox(error);
    if (slug) forget(slug);
    await loadCustomers();
    refresh();
    return undefined;
  }
}
