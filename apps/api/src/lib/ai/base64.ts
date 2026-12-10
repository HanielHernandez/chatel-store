/** Bytes per String.fromCharCode call; keeps the argument list well under engine call-stack limits. */
const chunkSize = 0x8000;

/**
 * Base64 without Node's Buffer, so it runs on any JavaScript runtime
 * (Node, Workers, browsers). Converts in chunks: spreading a whole
 * multi-megabyte array into one String.fromCharCode call overflows the stack.
 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let start = 0; start < bytes.length; start += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(start, start + chunkSize));
  }
  return btoa(binary);
}
