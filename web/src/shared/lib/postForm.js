// Sends the browser to a payment page by posting a form to it ({ action, fields }), as JazzCash's hosted checkout requires.
export function postForm({ action, fields }) {
  const element = document.createElement('form');
  element.method = 'POST';
  element.action = action;
  for (const [name, value] of Object.entries(fields)) {
    const currentElement = document.createElement('input');
    currentElement.type = 'hidden';
    currentElement.name = name;
    currentElement.value = value;
    element.appendChild(currentElement);
  }
  document.body.appendChild(element);
  element.submit();
}
