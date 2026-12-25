import { useEffect, useState } from 'react';
import { fetchRxFile } from '../../../shared/api/rxApi.js';
import { Spinner } from '../../../shared/components/ui/Feedback.jsx';

// Shows a prescription photo or PDF. The file is private, so it is fetched with the sign-in or the upload's token.
export default function RxFile({ id, token, height = 360 }) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let url = '';
    let gone = false;
    setFile(null);
    setError('');
    fetchRxFile(id, token)
      .then((item) => {
        if (gone) URL.revokeObjectURL(item.url);
        else {
          url = item.url;
          setFile(item);
        }
      })
      .catch((failure) => !gone && setError(failure.message));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, token]);
  if (error)
    return (
      <p className="muted rx-file-msg" role="alert">
        {error}
      </p>
    );
  if (!file)
    return (
      <div className="rx-file-msg">
        <Spinner />
      </div>
    );
  return (
    <div className="rx-file">
      {file.type === 'application/pdf' ? (
        <iframe title="Prescription" src={file.url} style={{ height }} />
      ) : (
        <a href={file.url} target="_blank" rel="noreferrer" title="Open full size">
          <img src={file.url} alt="Prescription" style={{ maxHeight: height }} />
        </a>
      )}
      <a className="small" href={file.url} target="_blank" rel="noreferrer">
        Open full size
      </a>
    </div>
  );
}
