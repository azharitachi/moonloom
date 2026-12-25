// Request errors with a status code (400, 401, 403, 404, 409) and a reader for a JSON request body.
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (msg, details) => new HttpError(400, msg, details);
export const unauthorized = (msg = 'Please log in') => new HttpError(401, msg);
export const forbidden = (msg = 'Not allowed') => new HttpError(403, msg);
export const notFound = (msg = 'Not found') => new HttpError(404, msg);
export const conflict = (msg) => new HttpError(409, msg);

// The JSON body of a request, or a clear 400 when it cannot be read (empty, cut off, not JSON).
export const readJson = async (context) => {
  try {
    return await context.req.json();
  } catch {
    throw badRequest('The request could not be read');
  }
};
