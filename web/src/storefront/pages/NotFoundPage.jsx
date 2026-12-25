import { EmptyState } from '../../shared/components/ui/Feedback.jsx';

import { useSite } from '../../shared/hooks/useSettings.js';

export default function NotFoundPage() {
  return (
    <EmptyState
      icon="search"
      title="Page not found"
      text={useSite().wording.not_found}
      to="/"
      action="Back home"
    />
  );
}
