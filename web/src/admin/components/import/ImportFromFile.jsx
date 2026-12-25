import { useEffect, useState } from 'react';
import { noticeText } from '../../../shared/lib/launch.js';
import { adminApi } from '../../api/adminApi.js';
import Callout from '../../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';
import DropZone from './DropZone.jsx';
import PicturesSheet from './PicturesSheet.jsx';
import ImportReport from './ImportReport.jsx';
import TemplateCards from './TemplateCards.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { readWorkbook } from '../../lib/xlsxSheets.js';

const MAX_BYTES = 5 * 1024 * 1024;

function Step({ n: number, title, done, children }) {
  return (
    <section className="card imp-step">
      <header>
        <span className={`imp-n ${done ? 'done' : ''}`}>{done ? '✓' : number}</span>
        <h2 className="card-title">{title}</h2>
      </header>
      {children}
    </section>
  );
}

// Add or update many products, categories and filters at once from an Excel file.
export default function ImportFromFile() {
  const [file, setFile] = useState(null);
  const [body, setBody] = useState(null);
  const [mode, setMode] = useState('merge');
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState('');
  const [pictures, setPictures] = useState(null);
  const [problem, setProblem] = useState('');
  const [panel, setPanel] = useState(false);
  const [outside, setOutside] = useState(0); // pictures in the catalogue that still point to other websites
  const toast = useToast();
  const confirm = useConfirm();

  const clear = () => {
    setFile(null);
    setBody(null);
    setReport(null);
    setPictures(null);
    setProblem('');
  };
  const pick = async (currentFile) => {
    clear();
    if (!/\.xlsx$/i.test(currentFile.name)) {
      setProblem(
        'That is not an .xlsx file. In Excel use File → Save As → Excel Workbook (.xlsx).',
      );
      return;
    }
    if (currentFile.size > MAX_BYTES) {
      setProblem('The file is larger than 5 MB. Split it up or remove large pictures.');
      return;
    }
    setFile(currentFile);
    setBusy('read');
    try {
      const sheets = await readWorkbook(currentFile);
      if (!Object.keys(sheets).length) throw new Error('empty');
      setBody(sheets);
    } catch {
      setProblem(
        'Could not read that workbook. Make sure it is a valid .xlsx file with the sheet names from the template.',
      );
      setFile(null);
    }
    setBusy('');
  };

  // The import copies a limited number of pictures in its own request (a Worker may only fetch so many per call).
  // The rest are copied here, a few per call, until none is left, so every web address ends up in R2.
  const copyRest = async () => {
    let skip = {};
    const sum = { copied: 0, failed: 0, remaining: 1, total: 1, errors: [] };
    setBusy('pictures');
    setPanel(true);
    setPictures({ ...sum });
    try {
      sum.total = Math.max(1, (await adminApi.migrate.imagesLeft(true)).remaining);
      sum.remaining = sum.total;
      while (sum.remaining) {
        const step = await adminApi.migrate.copyImages(skip, true);
        skip = step.skip;
        sum.copied += step.copied;
        sum.failed += step.failed;
        sum.remaining = step.remaining;
        sum.errors = [...sum.errors, ...(step.errors || [])].slice(0, 50);
        setPictures({ ...sum });
        if (!step.copied && !step.failed) break;
      }
    } catch (error) {
      setProblem(`Copying pictures stopped: ${error.message}. Press “Copy pictures” to continue.`);
    }
    setOutside(
      await adminApi.migrate.imagesLeft(true).then(
        (res) => res.remaining,
        () => 0,
      ),
    );
    setBusy('');
  };

  // pictures left from earlier imports or saves show up here, so none is forgotten
  useEffect(() => {
    adminApi.migrate.imagesLeft(true).then(
      (res) => setOutside(res.remaining),
      () => setOutside(0),
    );
  }, []);

  const run = async (dry) => {
    if (
      !dry &&
      mode === 'replace' &&
      !(await confirm({
        title: 'Replace the whole catalogue?',
        text: 'All current products and categories (and custom filters, if your file has a Filters sheet) are removed first, then the file is imported. Orders are kept. This cannot be undone.',
        confirmLabel: 'Replace catalogue',
        danger: true,
      }))
    )
      return;
    setBusy(dry ? 'check' : 'import');
    setProblem('');
    try {
      const res = await adminApi.import({ mode, sheets: body }, dry);
      setReport(res);
      setPictures(null);
      if (!dry && res.applied) {
        toast('Import finished');
        for (const notice of res.notices || []) {
          const currentNoticeText = noticeText(notice);
          if (currentNoticeText) toast(currentNoticeText);
        }
        if (res.pictures?.left) {
          setPictures({ copied: 0, failed: 0, remaining: res.pictures.left });
          await copyRest();
          toast('Pictures copied');
        }
      }
    } catch (error) {
      setProblem(error.message);
    }
    setBusy('');
  };

  const checked = report && !report.errors?.length;
  return (
    <>
      <div className="imp-wrap">
        <Step n={1} title="Get a template" done={!!file}>
          <TemplateCards />
        </Step>

        <Step n={2} title="Upload your file" done={!!body}>
          <DropZone
            file={file}
            sheets={body}
            busy={busy === 'read'}
            onFile={pick}
            onClear={clear}
          />
          {problem && (
            <Callout tone="danger" title="We couldn’t use that file">
              {problem}
            </Callout>
          )}
        </Step>

        <Step n={3} title="Check and import" done={!!report?.applied}>
          <fieldset className="imp-mode">
            <legend>How should it be applied?</legend>
            <label className={mode === 'merge' ? 'on' : ''}>
              <input
                type="radio"
                name="mode"
                checked={mode === 'merge'}
                onChange={() => setMode('merge')}
              />
              <span>
                <b>Add &amp; update</b>
                <small>
                  New items are added, existing ones (same name) are updated. Nothing is removed.
                </small>
              </span>
            </label>
            <label className={mode === 'replace' ? 'on warn' : ''}>
              <input
                type="radio"
                name="mode"
                checked={mode === 'replace'}
                onChange={() => setMode('replace')}
              />
              <span>
                <b>Replace catalogue</b>
                <small>
                  Removes current products and categories first. Needs the Categories and Products
                  sheets. Orders are kept.
                </small>
              </span>
            </label>
          </fieldset>
          <div className="row">
            <Button
              variant="ghost"
              disabled={!body}
              loading={busy === 'check'}
              onClick={() => run(true)}
            >
              Check file
            </Button>
            <Button
              disabled={!body || !checked || report.applied}
              loading={busy === 'import'}
              onClick={() => run(false)}
            >
              Import now
            </Button>
          </div>
          <Callout tone="tip" title="Safe to try">
            “Check file” only reads your file and shows what would happen. “Import now” unlocks once
            the check has no errors.
          </Callout>
        </Step>
      </div>
      {outside > 0 && busy !== 'pictures' && (
        <Callout
          tone="warn"
          title={`${outside} products or categories still use pictures from other websites`}
        >
          <Button onClick={copyRest} data-testid="copy-pictures">
            Copy pictures into my storage
          </Button>
        </Callout>
      )}
      <PicturesSheet
        open={panel}
        onClose={() => setPanel(false)}
        progress={pictures}
        running={busy === 'pictures'}
        onRetry={copyRest}
      />
      {report && <ImportReport report={report} />}
    </>
  );
}
