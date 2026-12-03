// Images the person pasted into prompts (Ctrl+V, a dropped file): kept as PNG
// files so In/Out › Inputs › Pastes lists them and its preview draws them
// (the terminal's Image leaf takes PNG only; the engine often hands JPEG).
import type { Output } from './record'
import { clip } from './text'

// One pasted image as the cockpit keeps it, before its file is written.
export type PasteImage = {
  n?: number // the [Image #N] the prompt shows for it
  mediaType: string
  base64: string
}

// The [Image #N] placeholders of a prompt, in order: the attachments come in
// the same order, so the i-th image is the i-th number.
export function imageNumbers(text: string): number[] {
  return [...text.matchAll(/\[Image #(\d+)\]/g)].map((m) => Number(m[1]))
}

// The prompt's own words, without the placeholders: what the image was about.
export function promptGist(text: string, width = 60): string {
  return clip(text.replace(/\[Image #\d+\]/g, ' ').replace(/\s+/g, ' ').trim(), width)
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }

export function extOf(mediaType: string): string {
  return EXT[mediaType.toLowerCase()] ?? 'img'
}

// Where one image lives: per session, named by its number (or its order when
// the prompt had no placeholder), so a reload or a backfill finds the same
// file instead of writing a second.
export function pastePath(dir: string, sid: string, img: PasteImage, i: number): string {
  return dir + '/' + sid + '/' + (img.n !== undefined ? 'image-' + img.n : 'paste-' + i) + '.png'
}

export function pasteOutput(path: string, img: PasteImage, prompt: string, at: number, bytes: number, turnId?: string): Output {
  const gist = promptGist(prompt)
  return {
    id: 'paste:' + path,
    kind: 'paste',
    title: (img.n !== undefined ? '[Image #' + img.n + ']' : 'pasted image') + (gist ? ' · ' + gist : ''),
    path,
    at,
    turnId,
    detail: kb(bytes) + (img.mediaType === 'image/png' ? '' : ' · ' + extOf(img.mediaType)),
  }
}

function kb(bytes: number): string {
  return bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB'
}

// The command that turns a non-PNG file into the PNG beside it: sips on a
// Mac, Pillow elsewhere (warren workspaces have it; ImageMagick is absent).
export function convertCommand(platform: string, src: string, dst: string): string[] {
  if (platform === 'darwin') return ['sips', '-s', 'format', 'png', src, '--out', dst]
  return ['python3', '-c', 'import sys\nfrom PIL import Image\nImage.open(sys.argv[1]).save(sys.argv[2], "PNG")', src, dst]
}
