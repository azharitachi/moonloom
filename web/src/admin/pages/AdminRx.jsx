import { useEffect, useState } from 'react';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { pharmacistApi } from '../../shared/api/rxApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import RxQueue from '../components/rx/RxQueue.jsx';
import RxRegister from '../components/rx/RxRegister.jsx';
import RxStaff from '../components/rx/RxStaff.jsx';
import { PageSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import '../../shared/components/rx/rx.css';

// Owner's view of the same desk, plus the list of pharmacists.
const RX_TABS = ['queue', 'register', 'staff'];

export default function AdminRx() {
  const { rx } = useSettings();
  const [tab, setTab] = useTabParam(RX_TABS);
  const [me, setMe] = useState(null);
  useEffect(() => {
    if (rx)
      pharmacistApi
        .me()
        .then(setMe)
        .catch(() => setMe({ valid_days: undefined, default_days: undefined }));
  }, [rx]);
  if (!rx)
    return (
      <>
        <PageHeader title="Prescriptions" />
        <Callout tone="info" title="Prescriptions are not switched on">
          This is an extra for pharmacies. Ask your eStore Operations contact to switch it on.
        </Callout>
      </>
    );
  return (
    <div className="stack" style={{ gap: 14 }}>
      <PageHeader
        title="Prescriptions"
        subtitle="Check prescriptions, release held orders and print the register."
      />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'queue', label: 'Review' },
          { value: 'register', label: 'Register' },
          { value: 'staff', label: 'Pharmacists' },
        ]}
      />
      {!me ? (
        <PageSkeleton />
      ) : tab === 'queue' ? (
        <RxQueue validDays={me.valid_days} defaultDays={me.default_days} />
      ) : tab === 'register' ? (
        <RxRegister />
      ) : (
        <RxStaff />
      )}
    </div>
  );
}
