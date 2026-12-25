import Sheet from '../../../shared/components/ui/Sheet.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';

// Side panel for "copy web pictures into my storage": what is done, what is left and which pictures could not be copied.
// progress: { copied, failed, remaining, total, errors: [{ place, url }] }
// copied counts pictures; remaining and total count the products and categories that still have web pictures.
export default function PicturesSheet({ open, onClose, progress, running, onRetry }) {
  const { copied = 0, failed = 0, remaining = 0, total = 1, errors = [] } = progress || {};
  const percent = Math.min(100, Math.round(((total - remaining) / total) * 100));
  const done = !running && !remaining;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="drawer"
      title="Copying pictures"
      footer={
        <>
          {!running && (failed > 0 || remaining > 0) && (
            <Button variant="ghost" onClick={onRetry} data-testid="pictures-retry">
              Try again
            </Button>
          )}
          <Button onClick={onClose} disabled={running}>
            {running ? 'Copying…' : 'Close'}
          </Button>
        </>
      }
    >
      <div className="stack" style={{ gap: 14 }} data-testid="import-pictures">
        <p className="muted">
          Pictures that point to other websites are copied into your own storage, so your shop never
          depends on them.
        </p>
        <div className="pic-stats">
          <div>
            <span className="muted">Copied</span>
            <b>{copied}</b>
          </div>
          <div>
            <span className="muted">Left</span>
            <b>{remaining}</b>
          </div>
        </div>
        <div
          className="pic-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label="Pictures copied"
        >
          <div style={{ width: `${percent}%` }} />
        </div>
        <p className="muted pic-note">
          {percent}% done. “Left” counts products and categories still using web pictures.
        </p>
        {done && !failed && <Callout tone="tip" title="All pictures are in your storage" />}
        {failed > 0 && (
          <Callout tone="warn" title={`${failed} could not be copied`}>
            <p className="muted">
              They stay as web addresses. The site did not answer, the file is not a JPG, PNG or
              WebP, it is over 5 MB, or the address is not public.
            </p>
            <ul className="clear-list">
              {errors.map((item) => (
                <li key={`${item.place}${item.url}`}>
                  <b>{item.place}</b>
                  <br />
                  <span style={{ wordBreak: 'break-all' }}>{item.url}</span>
                </li>
              ))}
            </ul>
          </Callout>
        )}
      </div>
    </Sheet>
  );
}
