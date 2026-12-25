// Which display styles make sense for each filter type (first = default). The form and the server use this same list.
export const DISPLAYS = {
  custom: ['chips', 'list', 'swatches'],
  size: ['chips', 'list'],
  option: ['chips', 'list', 'swatches'],
  color: ['swatches', 'chips', 'list'],
  category: ['chips', 'list'],
  price: ['range'],
};
