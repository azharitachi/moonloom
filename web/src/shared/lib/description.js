// A description typed with new lines reads as paragraphs, and lines that start with "-", "•" or "*" as one bullet list.
// Returns [{ text }] for a paragraph and [{ list: [...] }] for a run of bullets.
export function descriptionBlocks(text) {
  const blocks = [];
  for (const line of String(text || '')
    .split(/\r?\n/)
    .map((part) => part.trim())) {
    if (!line) continue;
    const bullet = line.match(/^[-•*]\s+(.*)$/);
    const last = blocks[blocks.length - 1];
    if (bullet && last?.list) last.list.push(bullet[1]);
    else blocks.push(bullet ? { list: [bullet[1]] } : { text: line });
  }
  return blocks;
}
