// Where shoppers send a bank transfer, and where they send the receipt. Set by the store under Settings → Bank transfer.
export const BANK_KEYS = [
  'bank_name',
  'bank_title',
  'bank_number',
  'bank_iban',
  'bank_branch',
  'bank_other',
  'receipt_whatsapp',
  'receipt_email',
];

// What the shop window and the emails use, or null when the store has not entered any account yet.
export function bankOf(all) {
  const bank = {
    name: all.bank_name || '',
    title: all.bank_title || '',
    number: all.bank_number || '',
    iban: all.bank_iban || '',
    branch: all.bank_branch || '',
    other: all.bank_other || '',
    // the receipt goes to the store's WhatsApp unless another number is given
    receiptWhatsapp: all.receipt_whatsapp || all.whatsapp || '',
    receiptEmail: all.receipt_email || '',
  };
  return bank.number || bank.iban || bank.other ? bank : null;
}
