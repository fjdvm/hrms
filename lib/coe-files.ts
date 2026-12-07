import { gatewayMaterialFiles, type MaterialFiles } from "./training-material-files";

/** What a certificate needs from file-storage: upload the generated PDF (Private, Permanent) and open it later. */
export type CoeFiles = Pick<MaterialFiles, "requestUpload" | "confirm" | "viewUrl"> & {
  /** PUTs the bytes to the signed upload address from requestUpload. */
  put(uploadUrl: string, bytes: Uint8Array, contentType: string): Promise<void>;
};

export function gatewayCoeFiles(): CoeFiles {
  return {
    ...gatewayMaterialFiles(),
    async put(uploadUrl, bytes, contentType) {
      if (new URL(uploadUrl).protocol !== "https:") throw new Error("Invalid upload address");
      const response = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": contentType }, body: new Blob([new Uint8Array(bytes)], { type: contentType }), cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error("The certificate could not be stored");
    },
  };
}
