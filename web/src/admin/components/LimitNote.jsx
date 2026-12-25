import Callout from '../../shared/components/ui/Callout.jsx';

// Shown when a store is at (or close to) what its plan allows. The server enforces the limit either way.
export default function LimitNote({ lim, word }) {
  if (!lim.limit || (!lim.full && !lim.near)) return null;
  return (
    <Callout tone={lim.full ? 'warn' : 'info'}>
      {lim.full
        ? `You have reached the ${word} your plan allows (${lim.used} of ${lim.limit}). Remove some, or contact support to raise the limit.`
        : `You are using ${lim.used} of the ${lim.limit} ${word} your plan allows.`}
    </Callout>
  );
}
