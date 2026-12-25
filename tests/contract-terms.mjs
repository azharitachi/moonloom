// Details typed in the Console contract form, for tests that make contracts.
export const TERMS = {
  ownerName: 'Ali Raza',
  ownerPhone: '0300 1234567',
  ownerId: '35201-1234567-1',
  ownerAddress: '12 Mall Road, Lahore',
  commission: 3,
  package: [{ label: 'Monthly store package', rate: 5000, qty: 1 }],
  startDate: new Date().toISOString().slice(0, 10), // today: the start date has to be near it
  trialDays: 0,
  endDate: '',
};
