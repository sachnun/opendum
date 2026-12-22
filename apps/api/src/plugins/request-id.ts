import type { HyperPlugin } from "@hyper/core";

const REQUEST_ID_HEADER = "x-request-id";
const MAX_REQUEST_ID_LENGTH = 128;

function isSafeRequestId(value: string): boolean {
  if (value.length === 0 || value.length > MAX_REQUEST_ID_LENGTH) return false;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 33 || code > 126 || code === 34 || code === 39) return false;
  }
  return true;
}

export const requestIdPlugin: HyperPlugin = {
  name: "opendum-request-id",
  request: {
    before({ req }) {
      const incoming = req.headers.get(REQUEST_ID_HEADER);
      if (incoming !== null && isSafeRequestId(incoming)) return;
      req.headers.set(REQUEST_ID_HEADER, Bun.randomUUIDv7());
    },
  },
};
