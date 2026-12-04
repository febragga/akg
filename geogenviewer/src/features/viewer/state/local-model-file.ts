export const modelFilePattern = /\.(?:glb|gltf|3dm|ifc|skp)$/i;

export function readLocalBytes(file: File, signal: AbortSignal): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const reader = new FileReader();
    const cancel = () => reader.abort();
    signal.addEventListener("abort", cancel, { once: true });
    reader.onloadend = () => signal.removeEventListener("abort", cancel);
    reader.onabort = () => reject(signal.reason);
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(file);
  });
}
