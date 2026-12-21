/**
 * Replaces the global `fetch` with a handler that sees the request URL and its JSON body, and returns a function that
 * puts the real one back. Request bodies in these tests are always JSON.
 */
export function stubFetch(handler: (url: string, body: unknown) => Response | Promise<Response>): () => void {
  const realFetch = globalThis.fetch;
  // Object.assign carries over whatever else the runtime's fetch has (Bun adds `preconnect`), so the stub keeps its type.
  globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    return handler(url, typeof init?.body === "string" ? JSON.parse(init.body) : undefined);
  }, realFetch);
  return () => {
    globalThis.fetch = realFetch;
  };
}
