import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type { VideoProbeInfo } from '../types/bharat.ts';

const execFileAsync = promisify(execFile);

const FFMPEG_BIN = '/usr/bin/ffmpeg';
const FFPROBE_BIN = '/usr/bin/ffprobe';
const MEDIA_ROOT = path.resolve(os.tmpdir(), 'bharat-ai-media');

const UUID_FILE_RE = /^[a-f0-9-]{36}\.(mp4|webm|mov|wav|mp3|ogg|jpg|srt)$/i;

function ensureMediaDir(): void {
  if (!fs.existsSync(MEDIA_ROOT)) {
    fs.mkdirSync(MEDIA_ROOT, { recursive: true });
  }
}

export function resolveSafeMediaPath(fileId: string): string {
  ensureMediaDir();
  if (!UUID_FILE_RE.test(fileId)) {
    throw new Error('Invalid media file identifier.');
  }
  const resolved = path.resolve(MEDIA_ROOT, fileId);
  if (!resolved.startsWith(MEDIA_ROOT + path.sep)) {
    throw new Error('Media path outside confined workspace.');
  }
  return resolved;
}

export async function checkFfmpegAvailable(): Promise<{ online: boolean; version: string }> {
  try {
    const { stdout } = await execFileAsync(FFMPEG_BIN, ['-version'], { timeout: 3000 });
    const firstLine = stdout.split('\n')[0]?.trim() || 'FFmpeg available';
    return { online: true, version: firstLine };
  } catch {
    return { online: false, version: 'FFmpeg binary not found' };
  }
}

export async function probeVideoFile(fileId: string, originalName: string): Promise<VideoProbeInfo> {
  const filePath = resolveSafeMediaPath(fileId);
  const stat = fs.statSync(filePath);

  const { stdout } = await execFileAsync(
    FFPROBE_BIN,
    [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath,
    ],
    { timeout: 10000 }
  );

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
    }>;
  };

  const vStream = parsed.streams?.find((s) => s.codec_type === 'video');
  const aStream = parsed.streams?.find((s) => s.codec_type === 'audio');

  let fps = 24;
  if (vStream?.r_frame_rate) {
    const [num, den] = vStream.r_frame_rate.split('/').map(Number);
    if (num && den) fps = Number((num / den).toFixed(2));
  }

  return {
    fileId,
    filename: originalName,
    durationSec: Number(Number(parsed.format?.duration ?? 0).toFixed(2)),
    width: vStream?.width ?? 0,
    height: vStream?.height ?? 0,
    fps,
    videoCodec: vStream?.codec_name ?? 'unknown',
    audioCodec: aStream?.codec_name ?? 'none',
    sizeBytes: stat.size,
    streamUrl: `/api/media/file/${fileId}`,
  };
}

/**
 * Generates a real 6-second multi-scene sample MP4 clip (3 distinct visual segments) locally via FFmpeg
 * so users can immediately test trimming, scene detection, scene splitting, transitions, enhancement, and keyframes.
 */
export async function generateSampleClip(): Promise<VideoProbeInfo> {
  ensureMediaDir();
  const fileId = `${crypto.randomUUID()}.mp4`;
  const outPath = resolveSafeMediaPath(fileId);

  await execFileAsync(
    FFMPEG_BIN,
    [
      '-y',
      '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=2',
      '-f', 'lavfi', '-i', 'smptebars=size=640x360:rate=24:duration=2',
      '-f', 'lavfi', '-i', 'mandelbrot=size=640x360:rate=24:end_pts=48',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=6',
      '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0,trim=duration=6,setpts=PTS-STARTPTS[v]',
      '-map', '[v]',
      '-map', '3:a',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-preset', 'ultrafast',
      '-c:a', 'aac',
      '-b:a', '96k',
      '-shortest',
      '-movflags', '+faststart',
      outPath,
    ],
    { timeout: 25000 }
  );

  return probeVideoFile(fileId, 'bharat-multi-scene-sample.mp4');
}

export async function saveUploadedVideo(
  base64Data: string,
  originalName: string
): Promise<VideoProbeInfo> {
  ensureMediaDir();
  const extMatch = originalName.toLowerCase().match(/\.(mp4|webm|mov)$/);
  const ext = extMatch ? extMatch[1] : 'mp4';
  const fileId = `${crypto.randomUUID()}.${ext}`;
  const filePath = resolveSafeMediaPath(fileId);

  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.length < 100 || buffer.length > 24 * 1024 * 1024) {
    throw new Error('Video upload must be between 100 bytes and 24 MB.');
  }

  fs.writeFileSync(filePath, buffer);
  return probeVideoFile(fileId, originalName.slice(0, 120));
}

export interface VideoEditRequest {
  fileId: string;
  startSec: number;
  endSec: number;
  filter:
    | 'none'
    | 'grayscale'
    | 'sepia'
    | 'high-contrast'
    | 'mirror'
    | 'enhance'
    | 'chroma-bg-remove';
  resolution: 'original' | '1080p' | '720p' | '480p' | 'square' | 'vertical';
  speed: 0.5 | 1 | 1.5 | 2;
  interpolateFps?: boolean;
}

export async function editVideoWithFfmpeg(req: VideoEditRequest): Promise<VideoProbeInfo> {
  const inputPath = resolveSafeMediaPath(req.fileId);
  if (!fs.existsSync(inputPath)) {
    throw new Error('Source video file not found.');
  }

  const start = Math.max(0, Number(req.startSec) || 0);
  const end = Math.max(start + 0.5, Number(req.endSec) || start + 3);
  const duration = Math.min(120, Number((end - start).toFixed(2)));
  const speed = [0.5, 1, 1.5, 2].includes(Number(req.speed)) ? Number(req.speed) : 1;

  const vfParts: string[] = [];

  if (req.filter === 'grayscale') {
    vfParts.push('format=gray');
  } else if (req.filter === 'sepia') {
    vfParts.push('colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131');
  } else if (req.filter === 'high-contrast') {
    vfParts.push('eq=contrast=1.35:saturation=1.2');
  } else if (req.filter === 'mirror') {
    vfParts.push('hflip');
  } else if (req.filter === 'enhance') {
    vfParts.push('hqdn3d=1.5:1.5:6:6', 'unsharp=5:5:0.8:3:3:0.4', 'eq=contrast=1.08:saturation=1.12');
  } else if (req.filter === 'chroma-bg-remove') {
    // Chroma key neutral matte replacement against deep studio slate
    vfParts.push('colorkey=0x00ff00:0.32:0.15');
  }

  if (req.resolution === '1080p') {
    vfParts.push('scale=-2:1080');
  } else if (req.resolution === '720p') {
    vfParts.push('scale=-2:720');
  } else if (req.resolution === '480p') {
    vfParts.push('scale=-2:480');
  } else if (req.resolution === 'square') {
    vfParts.push('scale=640:640:force_original_aspect_ratio=decrease,pad=640:640:(ow-iw)/2:(oh-ih)/2');
  } else if (req.resolution === 'vertical') {
    vfParts.push('scale=540:960:force_original_aspect_ratio=decrease,pad=540:960:(ow-iw)/2:(oh-ih)/2');
  }

  if (speed !== 1) {
    vfParts.push(`setpts=${(1 / speed).toFixed(3)}*PTS`);
  }

  if (req.interpolateFps) {
    // Blend frame interpolation to smooth 48fps quickly on CPU
    vfParts.push('minterpolate=fps=48:mi_mode=blend');
  }

  const outFileId = `${crypto.randomUUID()}.mp4`;
  const outPath = resolveSafeMediaPath(outFileId);

  const args: string[] = [
    '-y',
    '-ss', String(start),
    '-i', inputPath,
    '-t', String(duration),
  ];

  if (vfParts.length > 0) {
    args.push('-vf', vfParts.join(','));
  }

  if (speed !== 1) {
    args.push('-af', `atempo=${speed}`);
  }

  args.push(
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-preset', 'ultrafast',
    '-c:a', 'aac',
    '-movflags', '+faststart',
    outPath
  );

  await execFileAsync(FFMPEG_BIN, args, { timeout: 45000 });
  return probeVideoFile(
    outFileId,
    `edited-${req.filter}-${req.resolution}${req.interpolateFps ? '-interp' : ''}.mp4`
  );
}

/**
 * Real FFmpeg scene change detector using select='gt(scene,threshold)' + showinfo.
 */
export async function detectVideoScenes(
  fileId: string,
  threshold = 0.28
): Promise<{
  durationSec: number;
  cutsSec: number[];
  segments: Array<{ index: number; startSec: number; endSec: number }>;
}> {
  const probe = await probeVideoFile(fileId, 'video.mp4');
  const inputPath = resolveSafeMediaPath(fileId);
  const safeThreshold = Math.min(0.8, Math.max(0.1, Number(threshold) || 0.28));

  const { stderr } = await execFileAsync(
    FFMPEG_BIN,
    [
      '-i', inputPath,
      '-vf', `select='gt(scene,${safeThreshold})',showinfo`,
      '-f', 'null',
      '-',
    ],
    { timeout: 25000, maxBuffer: 2 * 1024 * 1024 }
  );

  const cuts: number[] = [];
  const ptsRe = /pts_time:([0-9]+(?:\.[0-9]+)?)/g;
  let match: RegExpExecArray | null;
  while ((match = ptsRe.exec(stderr)) !== null) {
    const t = Number(Number(match[1]).toFixed(2));
    if (t > 0.25 && t < probe.durationSec - 0.25) {
      if (cuts.length === 0 || t - cuts[cuts.length - 1] >= 0.4) {
        cuts.push(t);
      }
    }
  }

  const boundaries = [0, ...cuts, probe.durationSec];
  const segments: Array<{ index: number; startSec: number; endSec: number }> = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const s = boundaries[i];
    const e = boundaries[i + 1];
    if (e - s >= 0.25) {
      segments.push({ index: segments.length + 1, startSec: s, endSec: e });
    }
  }

  return { durationSec: probe.durationSec, cutsSec: cuts, segments };
}

/**
 * Splits a video into individual playable MP4 scene clips using FFmpeg.
 */
export async function splitVideoIntoScenes(
  fileId: string,
  segments: Array<{ startSec: number; endSec: number }>
): Promise<VideoProbeInfo[]> {
  const inputPath = resolveSafeMediaPath(fileId);
  if (!fs.existsSync(inputPath)) {
    throw new Error('Source video file not found.');
  }

  const results: VideoProbeInfo[] = [];
  const bounded = segments.slice(0, 6);

  for (let i = 0; i < bounded.length; i++) {
    const seg = bounded[i];
    const start = Math.max(0, Number(seg.startSec) || 0);
    const dur = Math.max(0.3, Math.min(60, Number(seg.endSec) - start));
    const outFileId = `${crypto.randomUUID()}.mp4`;
    const outPath = resolveSafeMediaPath(outFileId);

    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y',
        '-ss', String(start),
        '-i', inputPath,
        '-t', String(dur),
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-preset', 'ultrafast',
        '-c:a', 'aac',
        '-movflags', '+faststart',
        outPath,
      ],
      { timeout: 30000 }
    );

    results.push(await probeVideoFile(outFileId, `scene-${i + 1}.mp4`));
  }

  return results;
}

export type VideoTransitionType = 'fade' | 'wipeleft' | 'slideright' | 'dissolve' | 'circleopen';

/**
 * Merges two videos with an FFmpeg xfade transition (real frame-level crossfade/wipe).
 */
export async function mergeVideosWithTransition(
  fileIdA: string,
  fileIdB: string,
  transition: VideoTransitionType = 'fade',
  transitionDurationSec = 0.6
): Promise<VideoProbeInfo> {
  const pathA = resolveSafeMediaPath(fileIdA);
  const pathB = resolveSafeMediaPath(fileIdB);
  const probeA = await probeVideoFile(fileIdA, 'clipA.mp4');

  const allowedTransitions: VideoTransitionType[] = [
    'fade',
    'wipeleft',
    'slideright',
    'dissolve',
    'circleopen',
  ];
  const safeTransition = allowedTransitions.includes(transition) ? transition : 'fade';
  const dur = Math.min(1.5, Math.max(0.25, Number(transitionDurationSec) || 0.6));
  const offset = Math.max(0.2, Number((probeA.durationSec - dur).toFixed(2)));

  const outFileId = `${crypto.randomUUID()}.mp4`;
  const outPath = resolveSafeMediaPath(outFileId);

  const filterComplex = [
    '[0:v]scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2,fps=24,format=yuv420p[v0]',
    '[1:v]scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2,fps=24,format=yuv420p[v1]',
    `[v0][v1]xfade=transition=${safeTransition}:duration=${dur}:offset=${offset}[vout]`,
  ].join(';');

  await execFileAsync(
    FFMPEG_BIN,
    [
      '-y',
      '-i', pathA,
      '-i', pathB,
      '-filter_complex', filterComplex,
      '-map', '[vout]',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-preset', 'ultrafast',
      '-an',
      '-movflags', '+faststart',
      outPath,
    ],
    { timeout: 45000 }
  );

  return probeVideoFile(outFileId, `merged-${safeTransition}.mp4`);
}

/**
 * Muxes SubRip (.srt) subtitles into an MP4 container as an ISO/MPEG-4 mov_text subtitle track.
 */
export async function muxSubtitlesIntoVideo(
  fileId: string,
  srtContent: string
): Promise<{ video: VideoProbeInfo; srtFileId: string; srtDownloadUrl: string }> {
  const inputPath = resolveSafeMediaPath(fileId);
  if (!fs.existsSync(inputPath)) {
    throw new Error('Source video file not found.');
  }

  const srtFileId = `${crypto.randomUUID()}.srt`;
  const srtPath = resolveSafeMediaPath(srtFileId);
  fs.writeFileSync(srtPath, srtContent.slice(0, 64000), 'utf8');

  const outFileId = `${crypto.randomUUID()}.mp4`;
  const outPath = resolveSafeMediaPath(outFileId);

  await execFileAsync(
    FFMPEG_BIN,
    [
      '-y',
      '-i', inputPath,
      '-i', srtPath,
      '-c:v', 'copy',
      '-c:a', 'copy',
      '-c:s', 'mov_text',
      '-movflags', '+faststart',
      outPath,
    ],
    { timeout: 30000 }
  );

  const video = await probeVideoFile(outFileId, 'subtitled-video.mp4');
  return {
    video,
    srtFileId,
    srtDownloadUrl: `/api/media/file/${srtFileId}`,
  };
}

/**
 * Replaces the audio track of a video clip with an uploaded audio file.
 */
export async function replaceVideoAudioTrack(
  videoFileId: string,
  audioBase64: string,
  audioFilename: string
): Promise<VideoProbeInfo> {
  const videoPath = resolveSafeMediaPath(videoFileId);
  const extMatch = audioFilename.toLowerCase().match(/\.(wav|mp3|ogg)$/);
  const ext = extMatch ? extMatch[1] : 'wav';
  const audioId = `${crypto.randomUUID()}.${ext}`;
  const audioPath = resolveSafeMediaPath(audioId);

  const buf = Buffer.from(audioBase64, 'base64');
  if (buf.length < 100 || buf.length > 16 * 1024 * 1024) {
    throw new Error('Audio track must be between 100 bytes and 16 MB.');
  }
  fs.writeFileSync(audioPath, buf);

  const outFileId = `${crypto.randomUUID()}.mp4`;
  const outPath = resolveSafeMediaPath(outFileId);

  try {
    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y',
        '-i', videoPath,
        '-i', audioPath,
        '-map', '0:v:0',
        '-map', '1:a:0',
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-shortest',
        '-movflags', '+faststart',
        outPath,
      ],
      { timeout: 30000 }
    );
  } finally {
    try {
      fs.unlinkSync(audioPath);
    } catch {
      // ignore
    }
  }

  return probeVideoFile(outFileId, 'audio-replaced.mp4');
}

export async function extractAudioTrack(
  fileId: string
): Promise<{ audioFileId: string; streamUrl: string; sizeBytes: number }> {
  const inputPath = resolveSafeMediaPath(fileId);
  if (!fs.existsSync(inputPath)) {
    throw new Error('Source video file not found.');
  }

  const audioFileId = `${crypto.randomUUID()}.wav`;
  const outPath = resolveSafeMediaPath(audioFileId);

  await execFileAsync(
    FFMPEG_BIN,
    [
      '-y',
      '-i', inputPath,
      '-vn',
      '-acodec', 'pcm_s16le',
      '-ar', '16000',
      '-ac', '1',
      outPath,
    ],
    { timeout: 30000 }
  );

  const stat = fs.statSync(outPath);
  return {
    audioFileId,
    streamUrl: `/api/media/file/${audioFileId}`,
    sizeBytes: stat.size,
  };
}

/**
 * Applies real FFmpeg FFT spectral noise reduction (afftdn) + voice band-pass + loudness normalization.
 * If no audioBase64 is passed, synthesizes a real noisy voice-band test tone first so users can hear before/after.
 */
export async function denoiseAudioWithFfmpeg(
  audioBase64?: string,
  filename?: string
): Promise<{
  originalUrl: string;
  cleanedUrl: string;
  originalBytes: number;
  cleanedBytes: number;
  filterChain: string;
}> {
  ensureMediaDir();
  const origId = `${crypto.randomUUID()}.wav`;
  const origPath = resolveSafeMediaPath(origId);

  if (audioBase64 && audioBase64.length > 100) {
    const extMatch = (filename || '').toLowerCase().match(/\.(wav|mp3|ogg)$/);
    const ext = extMatch ? extMatch[1] : 'wav';
    const rawId = `${crypto.randomUUID()}.${ext}`;
    const rawPath = resolveSafeMediaPath(rawId);
    const buf = Buffer.from(audioBase64, 'base64');
    if (buf.length > 16 * 1024 * 1024) {
      throw new Error('Audio file must be under 16 MB.');
    }
    fs.writeFileSync(rawPath, buf);
    await execFileAsync(
      FFMPEG_BIN,
      ['-y', '-i', rawPath, '-acodec', 'pcm_s16le', '-ar', '16000', '-ac', '1', origPath],
      { timeout: 25000 }
    );
    fs.unlinkSync(rawPath);
  } else {
    // Generate a 4s voice-band tone mixed with white background hiss for real before/after comparison
    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y',
        '-f', 'lavfi', '-i', 'sine=frequency=520:sample_rate=16000:duration=4',
        '-f', 'lavfi', '-i', 'anoisesrc=color=white:amplitude=0.18:sample_rate=16000:duration=4',
        '-filter_complex', '[0:a][1:a]amix=inputs=2:weights=0.8 0.4',
        '-acodec', 'pcm_s16le',
        origPath,
      ],
      { timeout: 20000 }
    );
  }

  const cleanId = `${crypto.randomUUID()}.wav`;
  const cleanPath = resolveSafeMediaPath(cleanId);
  const filterChain = 'highpass=f=85,lowpass=f=7600,afftdn=nf=-25:tn=1,loudnorm=I=-16:TP=-1.5';

  await execFileAsync(
    FFMPEG_BIN,
    [
      '-y',
      '-i', origPath,
      '-af', filterChain,
      '-acodec', 'pcm_s16le',
      '-ar', '16000',
      '-ac', '1',
      cleanPath,
    ],
    { timeout: 25000 }
  );

  return {
    originalUrl: `/api/media/file/${origId}`,
    cleanedUrl: `/api/media/file/${cleanId}`,
    originalBytes: fs.statSync(origPath).size,
    cleanedBytes: fs.statSync(cleanPath).size,
    filterChain,
  };
}

export async function extractKeyframes(
  fileId: string,
  count = 4
): Promise<Array<{ timestampSec: number; dataUrl: string; base64: string }>> {
  const probe = await probeVideoFile(fileId, 'video.mp4');
  const inputPath = resolveSafeMediaPath(fileId);
  const frameCount = Math.max(1, Math.min(6, Math.floor(count)));
  const duration = Math.max(1, probe.durationSec);
  const frames: Array<{ timestampSec: number; dataUrl: string; base64: string }> = [];

  for (let i = 0; i < frameCount; i++) {
    const ts = Number((((i + 0.5) / frameCount) * duration).toFixed(2));
    const frameId = `${crypto.randomUUID()}.jpg`;
    const outPath = resolveSafeMediaPath(frameId);

    try {
      await execFileAsync(
        FFMPEG_BIN,
        [
          '-y',
          '-ss', String(ts),
          '-i', inputPath,
          '-vframes', '1',
          '-vf', 'scale=480:-2',
          '-q:v', '4',
          outPath,
        ],
        { timeout: 15000 }
      );
      if (fs.existsSync(outPath)) {
        const buf = fs.readFileSync(outPath);
        const base64 = buf.toString('base64');
        frames.push({
          timestampSec: ts,
          base64,
          dataUrl: `data:image/jpeg;base64,${base64}`,
        });
        fs.unlinkSync(outPath);
      }
    } catch {
      // Skip frame if timestamp beyond end
    }
  }

  return frames;
}
