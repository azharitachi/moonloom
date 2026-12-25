import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { cleanRich, plainToRich, richHtml } from '../lib/rich.js';
import { toast } from './ui.js';

// The text as it will be read: use this anywhere an agreement or contract is shown.
export function RichView({ text, className = '', ...rest }) {
  return (
    <div
      {...rest}
      className={`agreement-text rich ${className}`.trim()}
      // richHtml() copies only the allowed tags out of the text
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: richHtml(text) }}
    />
  );
}

export const RICH_FIELDS = [
  ['{store}', 'Store name'],
  ['{company}', 'Your company'],
  ['{sales_partner}', 'Sales partner'],
  ['{date}', 'Date'],
  ['{owner_name}', 'Owner name'],
  ['{owner_phone}', 'Owner phone'],
  ['{owner_id}', 'CNIC / NTN'],
  ['{owner_address}', 'Owner address'],
  ['{package}', 'Package'],
  ['{monthly_charge}', 'Monthly charge'],
  ['{commission}', 'Commission'],
  ['{start_date}', 'Start date'],
  ['{trial}', 'Trial'],
  ['{end_date}', 'End'],
];

function Btn({ label, title, onClick, cls = '' }) {
  return (
    <button
      className={`btn s ${cls}`}
      type="button"
      title={title}
      aria-label={title}
      onMouseDown={(event) => event.preventDefault()} // keep the selection in the text
      onClick={onClick}
    >
      {label}
    </button>
  );
}

// The editor. The parent reads it with a ref: `ref.current.get()` (cleaned HTML, or '' when empty), `.set(text)`, `.focus()`.
export const RichEditor = forwardRef(
  ({ value = '', fields = RICH_FIELDS, minHeight = 340 }, ref) => {
    const page = useRef(null);
    const set = (other) => {
      page.current.innerHTML = richHtml(other) || '<p><br></p>';
    };
    useEffect(() => {
      set(value);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useImperativeHandle(ref, () => ({
      set,
      focus: () => page.current.focus(),
      get: () => {
        const html = cleanRich(page.current.innerHTML);
        return page.current.textContent.trim() || /<(hr|table)\b/.test(html) ? html : '';
      },
    }));
    const run = (cmd, arg) => {
      page.current.focus();
      document.execCommand(cmd, false, arg);
    };
    const closest = (selector) => {
      page.current.focus();
      const anchor = window.getSelection().anchorNode;
      return (anchor?.nodeType === 1 ? anchor : anchor?.parentElement)?.closest(selector) || null;
    };
    const table = () =>
      run(
        'insertHTML',
        `<table><tbody><tr><th>Item</th><th>Details</th></tr>${'<tr><td><br></td><td><br></td></tr>'.repeat(2)}</tbody></table><p><br></p>`,
      );
    const addRow = () => {
      const tr = closest('tr');
      if (!tr) {
        toast('Put the cursor inside a table first.');
        return;
      }
      const row = tr.cloneNode(true);
      row.querySelectorAll('th').forEach((item) => {
        const element = document.createElement('td');
        element.innerHTML = '<br>';
        item.replaceWith(element);
      });
      row.querySelectorAll('td').forEach((item) => {
        item.innerHTML = '<br>';
      });
      tr.after(row);
    };
    const addCol = () => {
      const found = closest('table');
      if (!found) {
        toast('Put the cursor inside a table first.');
        return;
      }
      found.querySelectorAll('tr').forEach((item) => {
        const head = item.firstElementChild?.tagName === 'TH';
        const element = document.createElement(head ? 'th' : 'td');
        element.innerHTML = head ? 'New' : '<br>';
        item.append(element);
      });
    };
    const dropTable = () => {
      const found = closest('table');
      if (found) found.remove();
      else toast('Put the cursor inside the table you want to remove.');
    };
    return (
      <div className="rich-editor">
        <div className="rich-bar" role="toolbar" aria-label="Formatting">
          <span className="grp">
            <Btn label="Text" title="Normal paragraph" onClick={() => run('formatBlock', '<p>')} />
            <Btn
              label="H1"
              title="Big heading"
              onClick={() => run('formatBlock', '<h1>')}
              cls="h1"
            />
            <Btn label="H2" title="Heading" onClick={() => run('formatBlock', '<h2>')} cls="h2" />
            <Btn label="H3" title="Small heading" onClick={() => run('formatBlock', '<h3>')} />
          </span>
          <span className="grp">
            <Btn label="B" title="Bold" onClick={() => run('bold')} cls="b" />
            <Btn label="I" title="Italic" onClick={() => run('italic')} cls="i" />
            <Btn label="U" title="Underline" onClick={() => run('underline')} cls="u" />
            <Btn label="S" title="Strike through" onClick={() => run('strikeThrough')} cls="s" />
          </span>
          <span className="grp">
            <Btn label="• List" title="Bulleted list" onClick={() => run('insertUnorderedList')} />
            <Btn label="1. List" title="Numbered list" onClick={() => run('insertOrderedList')} />
            <Btn label="Quote" title="Quote" onClick={() => run('formatBlock', '<blockquote>')} />
          </span>
          <span className="grp">
            <Btn label="Left" title="Align left" onClick={() => run('justifyLeft')} />
            <Btn label="Centre" title="Centre" onClick={() => run('justifyCenter')} />
            <Btn label="Right" title="Align right" onClick={() => run('justifyRight')} />
            <Btn label="Justify" title="Justify" onClick={() => run('justifyFull')} />
          </span>
          <span className="grp">
            <Btn label="Line" title="Horizontal line" onClick={() => run('insertHorizontalRule')} />
            <Btn label="Table" title="Insert a table" onClick={table} />
            <Btn label="+ Row" title="Add a row to this table" onClick={addRow} />
            <Btn label="+ Column" title="Add a column to this table" onClick={addCol} />
            <Btn label="Remove table" title="Remove this table" onClick={dropTable} />
          </span>
          <span className="grp">
            <Btn label="Undo" title="Undo" onClick={() => run('undo')} />
            <Btn label="Redo" title="Redo" onClick={() => run('redo')} />
            <Btn
              label="Clear"
              title="Remove formatting from the selection"
              onClick={() => {
                run('removeFormat');
                run('formatBlock', '<p>');
              }}
            />
          </span>
        </div>
        {fields.length ? (
          <div className="rich-fields">
            <span className="small muted">Fill in for each store:</span>
            {fields.map(([code, label]) => (
              <Btn
                key={code}
                label={label}
                title={`Insert ${code}`}
                cls="field"
                onClick={() => run('insertText', code)}
              />
            ))}
          </div>
        ) : null}
        <div
          ref={page}
          className="rich rich-page"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          tabIndex={0}
          aria-multiline="true"
          aria-label="Text"
          spellCheck
          style={{ minHeight }}
          onPaste={(event) => {
            const data = event.clipboardData;
            if (!data) return;
            event.preventDefault();
            const html = data.getData('text/html');
            document.execCommand(
              'insertHTML',
              false,
              html ? cleanRich(html) : plainToRich(data.getData('text/plain')),
            );
          }}
          onDrop={(event) => event.preventDefault()}
        />
      </div>
    );
  },
);
