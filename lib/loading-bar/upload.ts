import { beginLoading, reportLoadingProgress } from "./store";

export interface UploadOutcome { ok: boolean; status: number }

export interface UploadOptions {
  contentType: string;
  /** Bytes sent so far, as the browser reports them. */
  onProgress?: (loaded: number, total: number) => void;
  signal?: AbortSignal;
  /**
   * Several files sent one after another fill one bar: `before` bytes already went, `total` across all.
   * Left out, this file is the whole bar.
   */
  share?: { before: number; total: number };
}

/**
 * PUTs a file straight to a signed storage address and drives the top loading bar with the real
 * upload progress. `fetch` cannot report upload progress, so this uses XMLHttpRequest. A signed
 * address that redirects is refused, as `fetch(..., { redirect: "error" })` would. Cookies are never
 * sent (XMLHttpRequest leaves them out of cross-site requests by default).
 */
export function putWithProgress(url: string, file: Blob, { contentType, onProgress, signal, share }: UploadOptions): Promise<UploadOutcome> {
  if (typeof XMLHttpRequest === "undefined") {
    // Outside a browser (server-side tests): same request, no progress to report.
    return fetch(url, { method: "PUT", headers: { "Content-Type": contentType }, body: file, credentials: "omit", redirect: "error", signal })
      .then((response) => ({ ok: response.ok, status: response.status }));
  }

  const end = beginLoading();
  const report = (loaded: number, total: number) => {
    onProgress?.(loaded, total);
    const whole = share ? share.total : total;
    if (whole > 0) reportLoadingProgress(((share?.before ?? 0) + loaded) / whole);
  };

  return new Promise<UploadOutcome>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Upload cancelled.", "AbortError"));
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("Content-Type", contentType);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) report(event.loaded, event.total);
    };
    request.onload = () => {
      const redirected = Boolean(request.responseURL) && request.responseURL !== new URL(url, location.href).href;
      if (redirected) return reject(new TypeError("The upload address redirected."));
      if (request.status >= 200 && request.status < 300) report(file.size, file.size);
      resolve({ ok: request.status >= 200 && request.status < 300, status: request.status });
    };
    request.onerror = () => reject(new TypeError("The upload failed."));
    request.ontimeout = () => reject(new TypeError("The upload timed out."));
    request.onabort = () => reject(new DOMException("Upload cancelled.", "AbortError"));
    signal?.addEventListener("abort", () => request.abort(), { once: true });
    request.send(file);
  }).finally(end);
}
