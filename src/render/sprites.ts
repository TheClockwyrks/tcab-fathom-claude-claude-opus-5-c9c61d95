/**
 * Sprite-sheet loader for the provided art (specs/assets.md).
 *
 * Every frame is resolved through Vite's directory glob, so the emitted URLs are
 * page-relative and the build runs unchanged from any base path. Nothing here ever
 * constructs a root-absolute `/assets/...` string.
 */
const modules = import.meta.glob('../../assets/**/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

export type SheetName =
  | 'glimmerfin'
  | 'lanternjaw'
  | 'gloamfin'
  | 'flarefish'
  | 'drifter'
  | 'flare-bloom'
  | 'trench-walls';

export type Sheets = Record<SheetName, HTMLImageElement[]>;

function collect(): Record<string, string[]> {
  const byFolder: Record<string, { index: number; url: string }[]> = {};
  for (const [path, url] of Object.entries(modules)) {
    const match = /\/assets\/([^/]+)\/(\d+)\.png$/.exec(path);
    if (!match) continue;
    const [, folder, index] = match;
    (byFolder[folder] ??= []).push({ index: Number(index), url });
  }
  const out: Record<string, string[]> = {};
  for (const [folder, frames] of Object.entries(byFolder)) {
    frames.sort((a, b) => a.index - b.index);
    out[folder] = frames.map((f) => f.url);
  }
  return out;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(img);
    img.src = url;
  });
}

export async function loadSheets(): Promise<Sheets> {
  const urls = collect();

  // The Lanternjaw's disguise frames (8-15) are the drifter sheet, pixel-identical
  // by design (specs/assets.md), and stand in for it wherever it is not seeded.
  if (!urls.drifter && urls.lanternjaw) urls.drifter = urls.lanternjaw.slice(8, 16);

  const names = Object.keys(urls);
  const loaded = await Promise.all(
    names.map(async (name) => [name, await Promise.all(urls[name].map(loadImage))] as const),
  );
  const sheets = {} as Sheets;
  for (const [name, frames] of loaded) (sheets as Record<string, HTMLImageElement[]>)[name] = frames;
  return sheets;
}

/** First frame of the two-frame pair for a facing: down 0/1, up 2/3, left 4/5, right 6/7. */
export const FACING_BASE = [2, 6, 0, 4];
