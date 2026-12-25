// Makes a plain .xlsx file in the browser, with no library: sheets of text and numbers, a bold first row, column widths and
// a frozen header. (An .xlsx is a zip of a few XML files; the zip here is "stored", which every reader accepts.)
const enc = new TextEncoder();
const CRC = (() => {
  const text = new Uint32Array(256);
  for (let counter = 0; counter < 256; counter++) {
    let item = counter;
    for (let thirdIndex = 0; thirdIndex < 8; thirdIndex++)
      item = item & 1 ? 0xedb88320 ^ (item >>> 1) : item >>> 1;
    text[counter] = item >>> 0;
  }
  return text;
})();
const crc32 = (bytes) => {
  let count = 0xffffffff;
  for (let index = 0; index < bytes.length; index++)
    count = CRC[(count ^ bytes[index]) & 0xff] ^ (count >>> 8);
  return (count ^ 0xffffffff) >>> 0;
};
const esc = (text) =>
  String(text)
    // eslint-disable-next-line no-control-regex -- stripping characters that XML cannot hold
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const colName = (index) => {
  let text = '';
  for (let counter = index + 1; counter > 0; counter = Math.floor((counter - 1) / 26))
    text = String.fromCharCode(65 + ((counter - 1) % 26)) + text;
  return text;
};

// sheets: [{ name, rows: [[cell, ...], ...], widths?: [chars, ...], bold?: true (first row) }]; a cell is a string, a number or empty
function sheetXml({ rows, widths = [], bold = true }) {
  const cols = widths.length
    ? `<cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`
    : '';
  const body = rows
    .map((row, index) => {
      const cells = row
        .map((item, position) => {
          if (item === null || item === undefined || item === '') return '';
          const ref = `${colName(position)}${index + 1}`;
          const style = bold && index === 0 ? ' s="1"' : '';
          return typeof item === 'number' && Number.isFinite(item)
            ? `<c r="${ref}"${style}><v>${item}</v></c>`
            : `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${esc(item)}</t></is></c>`;
        })
        .join('');
      return `<row r="${index + 1}">${cells}</row>`;
    })
    .join('');
  const pane = bold
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}${cols}<sheetData>${body}</sheetData></worksheet>`;
}

function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  const u16 = (number) => [number & 255, (number >>> 8) & 255];
  const u32 = (number) => [
    number & 255,
    (number >>> 8) & 255,
    (number >>> 16) & 255,
    (number >>> 24) & 255,
  ];
  for (const [name, text] of files) {
    const nameBytes = enc.encode(name);
    const data = enc.encode(text);
    const crc = crc32(data);
    const head = new Uint8Array([
      ...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21),
      ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0),
    ]); // prettier-ignore
    parts.push(head, nameBytes, data);
    central.push(
      new Uint8Array([
        ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21),
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0), ...u16(0),
        ...u16(0), ...u16(0), ...u32(0), ...u32(offset),
      ]), // prettier-ignore
      nameBytes,
    );
    offset += head.length + nameBytes.length + data.length;
  }
  const size = central.reduce((total, item) => total + item.length, 0);
  const end = new Uint8Array([
    ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(offset), ...u16(0),
  ]); // prettier-ignore
  return new Blob([...parts, ...central, end], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function makeXlsx(sheets) {
  const NS_MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const NS_REL = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const files = [
    [
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    ],
    [
      '_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ],
    [
      'xl/workbook.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${NS_MAIN} ${NS_REL}><sheets>${sheets.map((sheet, index) => `<sheet name="${esc(sheet.name).slice(0, 31)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ],
    [
      'xl/styles.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet ${NS_MAIN}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ],
    ...sheets.map((sheet, index) => [`xl/worksheets/sheet${index + 1}.xml`, sheetXml(sheet)]),
  ];
  return zip(files);
}

export function downloadBlob(blob, filename) {
  const element = document.createElement('a');
  element.href = URL.createObjectURL(blob);
  element.download = filename;
  document.body.append(element);
  element.click();
  element.remove();
  setTimeout(() => URL.revokeObjectURL(element.href), 2000);
}
