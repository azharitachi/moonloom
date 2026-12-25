// Tiny question helpers for the guided mode (plain numbered menus; no typing of flags).
import readline from 'node:readline/promises';

export const interactive = () => !!(process.stdin.isTTY && process.stdout.isTTY);
let rl;
const io = () =>
  (rl ||= readline.createInterface({ input: process.stdin, output: process.stdout }));
export const closePrompt = () => {
  rl?.close();
  rl = null;
};

export async function ask(question, def = '') {
  const text = (await io().question(`${question}${def ? ` [${def}]` : ''}: `)).trim();
  return text || def;
}
export async function yes(question, def = true) {
  const lowerCase = (await io().question(`${question} [${def ? 'Y/n' : 'y/N'}] `))
    .trim()
    .toLowerCase();
  return lowerCase ? lowerCase.startsWith('y') : def;
}
// items: [{ label, hint? }] -> index, or -1 for "0 = back"
export async function choose(title, items, { back = 'Back' } = {}) {
  console.log(`\n${title}`);
  items.forEach((it, index) =>
    console.log(`  ${String(index + 1).padStart(2)}) ${it.label}${it.hint ? `   ${it.hint}` : ''}`),
  );
  console.log(`   0) ${back}`);
  for (;;) {
    const number = Number(await io().question('Type a number and press Enter: '));
    if (number === 0) return -1;
    if (Number.isInteger(number) && number >= 1 && number <= items.length) return number - 1;
    console.log('  Please type one of the numbers above.');
  }
}
export const pause = async () => {
  await io().question('\nPress Enter to continue… ');
};
