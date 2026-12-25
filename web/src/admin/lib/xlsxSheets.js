// Reads every sheet of an .xlsx file in the browser and returns the JSON the import API expects.
const cellText = (text) => {
  if (text == null) return '';
  if (text instanceof Date) return text.toISOString().slice(0, 10);
  return typeof text === 'string' ? text.trim() : text;
};
const headerKey = (item) =>
  String(item ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');

function toObjects(data) {
  const [head = [], ...rows] = data;
  const keys = head.map(headerKey);
  const out = [];
  rows.forEach((row, index) => {
    const options = { __row: index + 2 };
    let any = false;
    keys.forEach((key, position) => {
      if (!key) return;
      const currentCellText = cellText(row[position]);
      if (currentCellText !== '') any = true;
      options[key] = currentCellText;
    });
    if (any) out.push(options);
  });
  return out;
}

export async function readWorkbook(file) {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  return sheetsToBody(await readXlsxFile(file));
}

// [{sheet, data}] -> { SheetName: [row objects] }   (also used by tests/manual/import-xlsx.mjs)
export function sheetsToBody(sheets) {
  const body = {};
  for (const { sheet, data } of sheets) {
    const name = sheet.toLowerCase().replace(/[^a-z]/g, '');
    if (name === 'readme') continue;
    if (name === 'store') {
      // Key | Value sheet
      body[sheet] = toObjects(data)
        .map((item) => ({ key: item.key, value: item.value, __row: item.__row }))
        .filter((item) => item.key);
    } else {
      body[sheet] = toObjects(data);
    }
  }
  return body;
}
