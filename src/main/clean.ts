import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, unlinkSync } from 'node:fs'
import { basename, extname, join } from 'node:path'

/**
 * Tags that describe the container itself, not the person or device that made the file.
 * ffmpeg rewrites these with generic values, so they are safe to leave.
 */
const STRUCTURAL = new Set(['major_brand', 'minor_version', 'compatible_brands', 'handler_name', 'vendor_id', 'language'])

export const VIDEO_EXTS = new Set(['.mp4', '.mov', '.m4v', '.mkv', '.webm'])

export interface Probe {
  durationSec: number | null
  width: number | null
  height: number | null
  /** Identifying tag names found, e.g. "location", "com.apple.quicktime.make". */
  tags: string[]
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        const missing = (err as NodeJS.ErrnoException).code === 'ENOENT'
        reject(new Error(missing ? `${cmd} is not installed or not on the PATH` : lastLines(stderr) || err.message))
      } else resolve(stdout)
    })
  })
}

const lastLines = (s: string): string => s.trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 400)

export async function probe(file: string): Promise<Probe> {
  const out = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file])
  const info = JSON.parse(out) as {
    format?: { duration?: string; tags?: Record<string, string> }
    streams?: { codec_type?: string; width?: number; height?: number; tags?: Record<string, string>; side_data_list?: { rotation?: number }[] }[]
  }
  const tags = new Set<string>()
  const collect = (t?: Record<string, string>): void => {
    for (const k of Object.keys(t ?? {})) if (!STRUCTURAL.has(k.toLowerCase())) tags.add(k)
  }
  collect(info.format?.tags)
  for (const s of info.streams ?? []) collect(s.tags)

  const v = info.streams?.find((s) => s.codec_type === 'video')
  let width = v?.width ?? null
  let height = v?.height ?? null
  // Phone footage is often stored sideways with a rotation flag.
  const rot = Math.abs(v?.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0)
  if (width && height && (rot === 90 || rot === 270)) [width, height] = [height, width]

  const d = Number(info.format?.duration)
  return { durationSec: Number.isFinite(d) ? d : null, width, height, tags: [...tags].sort() }
}

function freeName(folder: string, filename: string): string {
  const ext = extname(filename)
  const stem = basename(filename, ext)
  let candidate = join(folder, filename)
  for (let n = 2; existsSync(candidate); n++) candidate = join(folder, `${stem} (${n})${ext}`)
  return candidate
}

export interface CleanResult extends Probe {
  cleanPath: string
  removedTags: string[]
  leftoverTags: string[]
}

/**
 * Copies the video without re-encoding and drops every piece of metadata:
 * GPS, device make and model, creation time, editing software, chapters, subtitles and data tracks.
 * Then reads the copy back to prove nothing identifying is left.
 */
export async function cleanVideo(source: string, cleanFolder: string): Promise<CleanResult> {
  if (!existsSync(source)) throw new Error('The original file is gone')
  mkdirSync(cleanFolder, { recursive: true })
  const before = await probe(source)
  const out = freeName(cleanFolder, basename(source))
  const isMp4Family = ['.mp4', '.mov', '.m4v'].includes(extname(out).toLowerCase())

  const args = [
    '-y', '-v', 'error',
    '-i', source,
    '-map', '0:v:0', '-map', '0:a?',
    '-sn', '-dn',
    '-map_metadata', '-1',
    '-map_metadata:s:v', '-1',
    '-map_metadata:s:a', '-1',
    '-map_chapters', '-1',
    '-c', 'copy',
    '-fflags', '+bitexact',
    '-flags:v', '+bitexact',
    '-flags:a', '+bitexact',
    ...(isMp4Family ? ['-movflags', '+faststart'] : []),
    out
  ]
  try {
    await run('ffmpeg', args)
    const after = await probe(out)
    return {
      cleanPath: out,
      durationSec: after.durationSec,
      width: after.width,
      height: after.height,
      tags: after.tags,
      removedTags: before.tags.filter((t) => !after.tags.includes(t)),
      leftoverTags: after.tags
    }
  } catch (e) {
    try {
      if (existsSync(out)) unlinkSync(out)
    } catch {
      /* nothing to clean up */
    }
    throw e
  }
}
