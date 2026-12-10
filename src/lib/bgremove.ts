/* Background removal in the browser (@imgly/background-removal, open source).
   Lazy-loaded only when a logo is picked/uploaded, so the app shell stays light. */
export async function removeBackground(dataUrl: string): Promise<string> {
  const { removeBackground: rb } = await import("@imgly/background-removal");
  const blob = await (await fetch(dataUrl)).blob();
  const out: Blob = await rb(blob, { progress: () => {}, output: { format: "image/png", quality: 1 } });
  return await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(out); });
}
