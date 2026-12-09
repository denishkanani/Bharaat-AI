import { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  Download,
  Eye,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Merge,
  Mic,
  Music,
  Scissors,
  SendHorizontal,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type { EngineHealthItem, MessageAttachment, VideoProbeInfo } from '../types/bharat';
import {
  denoiseAudioTrack,
  detectScenes,
  dispatchComfyGeneration,
  editVideoClip,
  extractVideoAudio,
  extractVideoKeyframes,
  generateSampleVideoClip,
  mergeVideoClips,
  muxVideoSubtitles,
  replaceVideoAudio,
  splitScenes,
  synthesizeSpeech,
  transcribeAudioBlob,
  uploadVideoClip,
} from '../services/api';
import { formatBytes } from '../utils/aiLogic';
import { buildSrtContent } from '../utils/modelOrchestrator';

interface MediaStudioViewProps {
  engines: EngineHealthItem[];
  initialTab?: MediaTab;
  onAnalyzeFramesInChat: (frames: MessageAttachment[], prompt: string) => void;
}

export type MediaTab = 'video-editor' | 'vision' | 'comfy-gen' | 'audio-voice';

type ComfyMode =
  | 'text-to-image'
  | 'image-to-image'
  | 'inpainting'
  | 'outpainting'
  | 'bg-remove'
  | 'enhance'
  | 'upscale'
  | 'text-to-video'
  | 'image-to-video';

type VisionTask =
  | 'understand'
  | 'objects'
  | 'ocr'
  | 'classify'
  | 'caption'
  | 'vqa'
  | 'compare';

interface StagedVisionImage {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  width: number;
  height: number;
  base64: string;
  dataUrl: string;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      resolve(s.slice(s.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = dataUrl;
  });
}

const VISION_PROMPTS: Record<VisionTask, string> = {
  understand: 'Analyze these image(s) thoroughly: summarize subjects, layout, key visual details, and context.',
  objects: 'Perform object recognition: list all detected objects, their approximate positions, counts, and relationships.',
  ocr: 'Perform high-accuracy OCR: transcribe all visible text faithfully while preserving headings, tables, and structure.',
  classify: 'Classify the image(s) into primary category, secondary tags, scene setting, and visual style with confidence rationale.',
  caption: 'Write a concise alt-text caption and a detailed editorial description for each image.',
  vqa: 'Answer the following visual question carefully using only visible evidence in the image(s):',
  compare: 'Compare all attached images side-by-side: identify similarities, structural/visual differences, and anomalies.',
};

const COMFY_MODE_META: Array<{ id: ComfyMode; label: string; defaultCkpt: string; needsRef?: boolean }> = [
  { id: 'text-to-image', label: 'Text-to-Image', defaultCkpt: 'flux1-schnell-fp8.safetensors' },
  { id: 'image-to-image', label: 'Image-to-Image', defaultCkpt: 'flux1-dev-fp8.safetensors', needsRef: true },
  { id: 'inpainting', label: 'Inpainting', defaultCkpt: 'sd_xl_base_1.0_inpainting.safetensors', needsRef: true },
  { id: 'outpainting', label: 'Outpainting', defaultCkpt: 'sd_xl_base_1.0_inpainting.safetensors', needsRef: true },
  { id: 'bg-remove', label: 'Background Removal', defaultCkpt: 'BiRefNet-general', needsRef: true },
  { id: 'enhance', label: 'Image Enhancement', defaultCkpt: 'flux1-dev-fp8.safetensors', needsRef: true },
  { id: 'upscale', label: '4x Upscaling', defaultCkpt: '4x-UltraSharp.pth', needsRef: true },
  { id: 'text-to-video', label: 'Text-to-Video', defaultCkpt: 'wan2.1_t2v_1.3B_bf16.safetensors' },
  { id: 'image-to-video', label: 'Image-to-Video', defaultCkpt: 'wan2.1_i2v_480p_14B_fp8.safetensors', needsRef: true },
];

export function MediaStudioView({
  engines,
  initialTab = 'video-editor',
  onAnalyzeFramesInChat,
}: MediaStudioViewProps) {
  const [tab, setTab] = useState<MediaTab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const replaceAudioInputRef = useRef<HTMLInputElement>(null);
  const visionInputRef = useRef<HTMLInputElement>(null);
  const audioUploadRef = useRef<HTMLInputElement>(null);

  // TAB 1: Local FFmpeg Video Studio state
  const [sourceVideo, setSourceVideo] = useState<VideoProbeInfo | null>(null);
  const [editedVideo, setEditedVideo] = useState<VideoProbeInfo | null>(null);
  const [extractedAudio, setExtractedAudio] = useState<{
    streamUrl: string;
    sizeBytes: number;
  } | null>(null);
  const [keyframes, setKeyframes] = useState<
    Array<{ timestampSec: number; dataUrl: string; base64: string }>
  >([]);
  const [sceneSegments, setSceneSegments] = useState<
    Array<{ index: number; startSec: number; endSec: number }>
  >([]);
  const [sceneClips, setSceneClips] = useState<VideoProbeInfo[]>([]);
  const [transitionType, setTransitionType] = useState<
    'fade' | 'wipeleft' | 'slideright' | 'dissolve' | 'circleopen'
  >('fade');
  const [srtText, setSrtText] = useState(() =>
    buildSrtContent([
      { startSec: 0, endSec: 2, text: 'Scene 1 — Bharat AI Local FFmpeg Pipeline' },
      { startSec: 2, endSec: 4, text: 'Scene 2 — Automated Scene Detection & Splitting' },
      { startSec: 4, endSec: 6, text: 'Scene 3 — Sovereign Open-Weight Video Studio' },
    ])
  );
  const [srtDownloadUrl, setSrtDownloadUrl] = useState<string | null>(null);
  const [videoVlmTask, setVideoVlmTask] = useState<
    'summarize' | 'qa' | 'tracking' | 'caption'
  >('summarize');
  const [videoBusy, setVideoBusy] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);

  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(4);
  const [filter, setFilter] = useState<
    'none' | 'grayscale' | 'sepia' | 'high-contrast' | 'mirror' | 'enhance' | 'chroma-bg-remove'
  >('enhance');
  const [resolution, setResolution] = useState<
    'original' | '1080p' | '720p' | '480p' | 'square' | 'vertical'
  >('original');
  const [speed, setSpeed] = useState<0.5 | 1 | 1.5 | 2>(1);
  const [interpolateFps, setInterpolateFps] = useState(false);

  // TAB 2: Vision Engine state
  const [visionImages, setVisionImages] = useState<StagedVisionImage[]>([]);
  const [visionTask, setVisionTask] = useState<VisionTask>('understand');
  const [visionQuestion, setVisionQuestion] = useState('');

  // TAB 3: ComfyUI Image & Video Generation state
  const [genMode, setGenMode] = useState<ComfyMode>('text-to-image');
  const [genStyle, setGenStyle] = useState<string>('architectural');
  const [genPrompt, setGenPrompt] = useState(
    'Architectural photograph of a sunlit modern terracotta and timber research laboratory in Bengaluru'
  );
  const [genNegPrompt, setGenNegPrompt] = useState('blurry, watermark, low resolution, artifacts');
  const [genWidth, setGenWidth] = useState(1024);
  const [genHeight, setGenHeight] = useState(768);
  const [genSteps, setGenSteps] = useState(8);
  const [genCfg, setGenCfg] = useState(3.5);
  const [genDenoise, setGenDenoise] = useState(0.72);
  const [genCheckpoint, setGenCheckpoint] = useState('flux1-schnell-fp8.safetensors');
  const [genRefFile, setGenRefFile] = useState('source_image.png');
  const [genMaskFile, setGenMaskFile] = useState('inpaint_mask.png');
  const [genBusy, setGenBusy] = useState(false);
  const [genResult, setGenResult] = useState<{
    queued: boolean;
    message?: string;
    error?: string;
    workflow: Record<string, unknown>;
  } | null>(null);

  // TAB 4: Audio & Voice Engine state
  const [denoiseBusy, setDenoiseBusy] = useState(false);
  const [denoiseResult, setDenoiseResult] = useState<{
    originalUrl: string;
    cleanedUrl: string;
    originalBytes: number;
    cleanedBytes: number;
    filterChain: string;
  } | null>(null);
  const [sttTask, setSttTask] = useState<'transcribe' | 'translate'>('transcribe');
  const [sttResult, setSttResult] = useState<{
    text: string;
    language: string;
    segments: Array<{ start: number; end: number; text: string }>;
  } | null>(null);
  const [sttBusy, setSttBusy] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const [ttsText, setTtsText] = useState(
    'Namaste! Bharat AI processes speech, video, vision, and reasoning locally using open-weight models.'
  );
  const [ttsVoice, setTtsVoice] = useState('af_bella');
  const [ttsBusy, setTtsBusy] = useState(false);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);

  const ffmpegEngine = engines.find((e) => e.id === 'ffmpeg');
  const comfyEngine = engines.find((e) => e.id === 'comfyui');
  const whisperEngine = engines.find((e) => e.id === 'whisper');
  const ttsEngine = engines.find((e) => e.id === 'tts');

  const handleGenerateSample = async () => {
    setVideoError(null);
    setVideoBusy('Generating multi-scene 6-second sample clip via local FFmpeg...');
    try {
      const info = await generateSampleVideoClip();
      setSourceVideo(info);
      setEditedVideo(null);
      setExtractedAudio(null);
      setKeyframes([]);
      setSceneSegments([]);
      setSceneClips([]);
      setSrtDownloadUrl(null);
      setStartSec(0);
      setEndSec(Math.min(4, info.durationSec));
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Failed to generate sample video.');
    } finally {
      setVideoBusy(null);
    }
  };

  const handleVideoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 24 * 1024 * 1024) {
      setVideoError('Video file exceeds 24 MB upload limit.');
      return;
    }
    setVideoError(null);
    setVideoBusy(`Uploading & probing "${file.name}" with FFprobe...`);
    try {
      const base64 = await readFileAsBase64(file);
      const info = await uploadVideoClip(file.name, base64);
      setSourceVideo(info);
      setEditedVideo(null);
      setExtractedAudio(null);
      setKeyframes([]);
      setSceneSegments([]);
      setSceneClips([]);
      setStartSec(0);
      setEndSec(Math.min(10, info.durationSec));
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Video upload failed.');
    } finally {
      setVideoBusy(null);
    }
  };

  const handleApplyVideoEdit = async () => {
    if (!sourceVideo) return;
    setVideoError(null);
    setVideoBusy('Processing video edit with local FFmpeg...');
    try {
      const result = await editVideoClip({
        fileId: sourceVideo.fileId,
        startSec,
        endSec,
        filter,
        resolution,
        speed,
        interpolateFps,
      });
      setEditedVideo(result);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'FFmpeg video edit failed.');
    } finally {
      setVideoBusy(null);
    }
  };

  const handleDetectAndSplitScenes = async () => {
    if (!sourceVideo) return;
    setVideoError(null);
    setVideoBusy('Detecting scene transitions with FFmpeg scene detector...');
    try {
      const detected = await detectScenes(sourceVideo.fileId, 0.28);
      setSceneSegments(detected.segments);
      if (detected.segments.length >= 2) {
        setVideoBusy(`Splitting into ${detected.segments.length} scene clips with FFmpeg...`);
        const clips = await splitScenes(sourceVideo.fileId, detected.segments);
        setSceneClips(clips);
      } else {
        setSceneClips([]);
      }
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Scene detection failed.');
    } finally {
      setVideoBusy(null);
    }
  };

  const handleMergeScenesWithTransition = async () => {
    const clipA = sceneClips[0] ?? sourceVideo;
    const clipB = sceneClips[1] ?? editedVideo ?? sourceVideo;
    if (!clipA || !clipB) return;
    setVideoError(null);
    setVideoBusy(`Merging clips with FFmpeg ${transitionType} transition...`);
    try {
      const merged = await mergeVideoClips(clipA.fileId, clipB.fileId, transitionType);
      setEditedVideo(merged);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Video merge failed.');
    } finally {
      setVideoBusy(null);
    }
  };

  const handleMuxSubtitles = async () => {
    const target = editedVideo ?? sourceVideo;
    if (!target || !srtText.trim()) return;
    setVideoError(null);
    setVideoBusy('Muxing SRT subtitles into MP4 container via FFmpeg...');
    try {
      const res = await muxVideoSubtitles(target.fileId, srtText);
      setEditedVideo(res.video);
      setSrtDownloadUrl(res.srtDownloadUrl);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Subtitle muxing failed.');
    } finally {
      setVideoBusy(null);
    }
  };

  const handleReplaceAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = editedVideo ?? sourceVideo;
    if (!file || !target) return;
    setVideoError(null);
    setVideoBusy(`Replacing audio track with "${file.name}" via FFmpeg...`);
    try {
      const base64 = await readFileAsBase64(file);
      const updated = await replaceVideoAudio(target.fileId, file.name, base64);
      setEditedVideo(updated);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Audio replacement failed.');
    } finally {
      setVideoBusy(null);
    }
  };

  const handleExtractAudio = async () => {
    const target = editedVideo ?? sourceVideo;
    if (!target) return;
    setVideoError(null);
    setVideoBusy('Extracting 16kHz mono WAV track via FFmpeg...');
    try {
      const res = await extractVideoAudio(target.fileId);
      setExtractedAudio({ streamUrl: res.streamUrl, sizeBytes: res.sizeBytes });
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Audio extraction failed.');
    } finally {
      setVideoBusy(null);
    }
  };

  const handleExtractKeyframes = async () => {
    const target = editedVideo ?? sourceVideo;
    if (!target) return;
    setVideoError(null);
    setVideoBusy('Sampling representative video keyframes via FFmpeg...');
    try {
      const frames = await extractVideoKeyframes(target.fileId, 4);
      setKeyframes(frames);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Keyframe extraction failed.');
    } finally {
      setVideoBusy(null);
    }
  };

  const handleSendFramesToVlm = () => {
    if (keyframes.length === 0) return;
    const attachments: MessageAttachment[] = keyframes.map((f, idx) => ({
      id: `frame-${Date.now()}-${idx}`,
      name: `video-frame-${idx + 1}-${f.timestampSec}s.jpg`,
      mimeType: 'image/jpeg',
      size: Math.round((f.base64.length * 3) / 4),
      kind: 'image',
      data: f.base64,
      previewUrl: f.dataUrl,
    }));

    const taskInstruction =
      videoVlmTask === 'summarize'
        ? 'Summarize this video chronologically across the sampled frames, noting scene shifts and visual structure.'
        : videoVlmTask === 'tracking'
        ? 'Track persistent objects and visual elements across these sequential frames, describing movement and changes.'
        : videoVlmTask === 'caption'
        ? 'Generate timestamped descriptive captions and accessibility alt-text for each video frame.'
        : 'Answer visual questions about the contents, colors, overlays, and scene transitions in these video frames.';

    onAnalyzeFramesInChat(
      attachments,
      `Analyze these ${keyframes.length} video keyframes sampled from "${sourceVideo?.filename ?? 'video'}". ${taskInstruction}`
    );
  };

  const handleAddVisionImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []).slice(0, 4);
    e.target.value = '';
    if (picked.length === 0) return;

    const added: StagedVisionImage[] = [];
    for (const file of picked) {
      if (!file.type.startsWith('image/') || file.size > 8 * 1024 * 1024) continue;
      const base64 = await readFileAsBase64(file);
      const dataUrl = `data:${file.type};base64,${base64}`;
      const dims = await getImageDimensions(dataUrl);
      added.push({
        id: `vis-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        mimeType: file.type,
        size: file.size,
        width: dims.width,
        height: dims.height,
        base64,
        dataUrl,
      });
    }
    setVisionImages((prev) => [...prev, ...added].slice(0, 6));
  };

  const handleRunVisionTask = () => {
    if (visionImages.length === 0) return;
    const attachments: MessageAttachment[] = visionImages.map((img) => ({
      id: img.id,
      name: img.name,
      mimeType: img.mimeType,
      size: img.size,
      kind: 'image',
      data: img.base64,
      previewUrl: img.dataUrl,
    }));
    const basePrompt = VISION_PROMPTS[visionTask];
    const finalPrompt = visionQuestion.trim()
      ? `${basePrompt}\n\nUser Question: ${visionQuestion.trim()}`
      : basePrompt;
    onAnalyzeFramesInChat(attachments, finalPrompt);
  };

  const handleSelectComfyMode = (mode: ComfyMode) => {
    setGenMode(mode);
    const meta = COMFY_MODE_META.find((m) => m.id === mode);
    if (meta) setGenCheckpoint(meta.defaultCkpt);
    const isVid = mode === 'text-to-video' || mode === 'image-to-video';
    setGenWidth(isVid ? 512 : 1024);
    setGenHeight(isVid ? 320 : 768);
    setGenSteps(isVid ? 20 : 8);
  };

  const handleDispatchComfy = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenBusy(true);
    setGenResult(null);
    try {
      const res = await dispatchComfyGeneration({
        mode: genMode,
        prompt: genPrompt,
        negativePrompt: genNegPrompt,
        width: genWidth,
        height: genHeight,
        steps: genSteps,
        cfgScale: genCfg,
        seed: Math.floor(Math.random() * 1e9),
        checkpoint: genCheckpoint,
        denoiseStrength: genDenoise,
        stylePreset: genStyle,
        referenceFilename: genRefFile,
        maskFilename: genMaskFile,
      });
      setGenResult(res);
    } finally {
      setGenBusy(false);
    }
  };

  const handleDownloadWorkflow = () => {
    if (!genResult?.workflow) return;
    const blob = new Blob([JSON.stringify(genResult.workflow, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bharat-ai-comfyui-${genMode}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunAudioDenoise = async (file?: File) => {
    setAudioError(null);
    setDenoiseBusy(true);
    try {
      if (file) {
        const base64 = await readFileAsBase64(file);
        const res = await denoiseAudioTrack({ data: base64, filename: file.name });
        setDenoiseResult(res);
      } else {
        const res = await denoiseAudioTrack();
        setDenoiseResult(res);
      }
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Audio noise reduction failed.');
    } finally {
      setDenoiseBusy(false);
    }
  };

  const handleUploadAudioForStt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAudioError(null);
    setSttBusy(true);
    try {
      const base64 = await readFileAsBase64(file);
      const res = await transcribeAudioBlob(file.type || 'audio/wav', base64, sttTask);
      setSttResult(res);
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Audio transcription failed.');
    } finally {
      setSttBusy(false);
    }
  };

  const handleRunLocalTts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ttsText.trim()) return;
    setTtsBusy(true);
    setTtsNotice(null);
    setTtsAudioUrl(null);
    try {
      const res = await synthesizeSpeech(ttsText, ttsVoice);
      setTtsAudioUrl(`data:${res.mimeType};base64,${res.data}`);
    } catch {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(ttsText);
        window.speechSynthesis.speak(utter);
        setTtsNotice(
          'Local Kokoro TTS server is offline; played speech locally using your browser’s built-in offline SpeechSynthesis engine.'
        );
      } else {
        setTtsNotice('Local TTS server is offline and browser SpeechSynthesis is unavailable.');
      }
    } finally {
      setTtsBusy(false);
    }
  };

  const activeComfyMeta = COMFY_MODE_META.find((m) => m.id === genMode);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
            Multimodal Media Studio
          </h1>
          <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            Local FFmpeg video editing &amp; scenes, Vision VLM engine, ComfyUI image/video generation, and FFT audio processing.
          </p>
        </div>

        {/* Clean Segmented Mode Tabs */}
        <div
          role="tablist"
          aria-label="Media Studio modules"
          className="flex flex-wrap items-center gap-1 self-start rounded-lg bg-[#EFECE5] p-1 dark:bg-[#171B24]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'video-editor'}
            onClick={() => setTab('video-editor')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'video-editor'
                ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:text-white'
            }`}
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>Video &amp; Scenes</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'vision'}
            onClick={() => setTab('vision')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'vision'
                ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:text-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Vision Engine</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'comfy-gen'}
            onClick={() => setTab('comfy-gen')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'comfy-gen'
                ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:text-white'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Image &amp; Video Gen</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'audio-voice'}
            onClick={() => setTab('audio-voice')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'audio-voice'
                ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:text-white'
            }`}
          >
            <Mic className="h-3.5 w-3.5" />
            <span>Audio Engine</span>
          </button>
        </div>
      </div>

      {/* TAB 1: REAL LOCAL FFMPEG VIDEO EDITING, SCENE SPLITTING, TRANSITIONS, SUBTITLES & VLM */}
      {tab === 'video-editor' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="text-xs text-[#5F5D57] dark:text-[#98A0B0]">
              Engine: <strong className="text-[#141413] dark:text-[#F4F5F7]">Local FFmpeg</strong> ·{' '}
              <span className={ffmpegEngine?.online ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700'}>
                {ffmpegEngine?.online ? 'Online & Ready' : 'Checking runtime'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={handleVideoFileUpload}
                className="hidden"
              />
              <input
                ref={replaceAudioInputRef}
                type="file"
                accept="audio/wav,audio/mpeg,audio/ogg"
                onChange={handleReplaceAudio}
                className="hidden"
              />
              <button
                type="button"
                disabled={Boolean(videoBusy)}
                onClick={() => videoInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 py-1.5 text-xs font-medium text-[#3A3936] hover:bg-[#F3F1EC] disabled:opacity-50 dark:border-[#272D3A] dark:text-[#D5DAE5] dark:hover:bg-[#1E232E] whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Video</span>
              </button>
              <button
                type="button"
                disabled={Boolean(videoBusy)}
                onClick={handleGenerateSample}
                className="flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
              >
                <Film className="h-3.5 w-3.5" />
                <span>Generate Multi-Scene Clip (FFmpeg)</span>
              </button>
            </div>
          </div>

          {videoBusy && (
            <div role="status" className="flex items-center gap-2 rounded-lg border border-[#DDD9CE] bg-[#F3F1EC] px-4 py-3 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#191D26] dark:text-[#F4F5F7]">
              <Loader2 className="h-4 w-4 animate-spin text-[#2D4FE0] dark:text-[#7B97FF]" />
              <span>{videoBusy}</span>
            </div>
          )}

          {videoError && (
            <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300">
              {videoError}
            </div>
          )}

          {!sourceVideo ? (
            <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-12 text-center dark:border-[#232730] dark:bg-[#15181E]">
              <Film className="mx-auto h-8 w-8 text-[#84817A]" />
              <h2 className="mt-3 font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Load or generate a video clip to launch the FFmpeg Video Engine
              </h2>
              <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-[#6B6962] dark:text-[#8E96A8]">
                Trim, enhance, interpolate to 48fps, detect &amp; split scenes, merge with transitions, mux SRT subtitles, replace audio tracks, and sample frames for local VLM understanding.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Left Column: Source Video + Edit / Scene / Subtitle Controls */}
              <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                    Source Clip: {sourceVideo.filename}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#6B6962] dark:text-[#8E96A8] tabular-nums">
                    <span>{sourceVideo.width}×{sourceVideo.height}</span>
                    <span aria-hidden="true">·</span>
                    <span>{sourceVideo.fps} fps</span>
                    <span aria-hidden="true">·</span>
                    <span>{sourceVideo.durationSec}s</span>
                    <span aria-hidden="true">·</span>
                    <span>{sourceVideo.videoCodec}/{sourceVideo.audioCodec}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(sourceVideo.sizeBytes)}</span>
                  </div>
                </div>

                <video
                  key={sourceVideo.streamUrl}
                  src={sourceVideo.streamUrl}
                  controls
                  className="aspect-video w-full rounded-lg border border-[#E6E3DA] bg-black dark:border-[#272D3A]"
                />

                {/* Core FFmpeg Edit Controls */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">
                      Trim Start (sec)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, sourceVideo.durationSec - 0.5)}
                      step={0.5}
                      value={startSec}
                      onChange={(e) => setStartSec(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">
                      Trim End (sec)
                    </label>
                    <input
                      type="number"
                      min={0.5}
                      max={sourceVideo.durationSec}
                      step={0.5}
                      value={endSec}
                      onChange={(e) => setEndSec(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">
                      Enhancement / Filter
                    </label>
                    <select
                      value={filter}
                      onChange={(e) => setFilter(e.target.value as typeof filter)}
                      className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                    >
                      <option value="enhance">Denoise + Sharpen Enhance</option>
                      <option value="high-contrast">High Contrast</option>
                      <option value="grayscale">Grayscale</option>
                      <option value="sepia">Sepia Tone</option>
                      <option value="mirror">Horizontal Mirror</option>
                      <option value="chroma-bg-remove">Chroma Key Background Removal</option>
                      <option value="none">Original</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">
                      Speed &amp; Resolution
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        aria-label="Playback speed"
                        value={speed}
                        onChange={(e) => setSpeed(Number(e.target.value) as typeof speed)}
                        className="w-1/2 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2 py-1.5 text-xs font-mono text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                      >
                        <option value={0.5}>0.5x</option>
                        <option value={1}>1.0x</option>
                        <option value={1.5}>1.5x</option>
                        <option value={2}>2.0x</option>
                      </select>
                      <select
                        aria-label="Output resolution"
                        value={resolution}
                        onChange={(e) => setResolution(e.target.value as typeof resolution)}
                        className="w-1/2 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2 py-1.5 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                      >
                        <option value="original">Native</option>
                        <option value="1080p">1080p</option>
                        <option value="720p">720p</option>
                        <option value="480p">480p</option>
                        <option value="square">1:1 Square</option>
                        <option value="vertical">9:16 Vertical</option>
                      </select>
                    </div>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-[#4B4A46] dark:text-[#B1B7C4]">
                  <input
                    type="checkbox"
                    checked={interpolateFps}
                    onChange={(e) => setInterpolateFps(e.target.checked)}
                    className="rounded border-[#DDD9CE]"
                  />
                  <span>Enable 48fps Frame Interpolation (FFmpeg minterpolate)</span>
                </label>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={Boolean(videoBusy)}
                    onClick={handleApplyVideoEdit}
                    className="flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
                  >
                    <Scissors className="h-3.5 w-3.5" />
                    <span>Render Edited Video</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(videoBusy)}
                    onClick={handleDetectAndSplitScenes}
                    className="flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs font-medium text-[#3A3936] hover:bg-[#F3F1EC] disabled:opacity-50 dark:border-[#272D3A] dark:text-[#D5DAE5] dark:hover:bg-[#1E232E] whitespace-nowrap"
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>Detect &amp; Split Scenes</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(videoBusy)}
                    onClick={handleExtractAudio}
                    className="flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs font-medium text-[#3A3936] hover:bg-[#F3F1EC] disabled:opacity-50 dark:border-[#272D3A] dark:text-[#D5DAE5] dark:hover:bg-[#1E232E] whitespace-nowrap"
                  >
                    <Music className="h-3.5 w-3.5" />
                    <span>Extract Audio WAV</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(videoBusy)}
                    onClick={() => replaceAudioInputRef.current?.click()}
                    className="flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs font-medium text-[#3A3936] hover:bg-[#F3F1EC] disabled:opacity-50 dark:border-[#272D3A] dark:text-[#D5DAE5] dark:hover:bg-[#1E232E] whitespace-nowrap"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Replace Audio</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(videoBusy)}
                    onClick={handleExtractKeyframes}
                    className="flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs font-medium text-[#3A3936] hover:bg-[#F3F1EC] disabled:opacity-50 dark:border-[#272D3A] dark:text-[#D5DAE5] dark:hover:bg-[#1E232E] whitespace-nowrap"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Sample Keyframes</span>
                  </button>
                </div>

                {/* SRT Subtitle Editor & Muxing */}
                <div className="space-y-2 border-t border-[#ECE9E0] pt-3 dark:border-[#232730]">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                      <Subtitles className="h-3.5 w-3.5 text-[#2D4FE0] dark:text-[#7B97FF]" />
                      <span>SRT Subtitle Track</span>
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(videoBusy)}
                      onClick={handleMuxSubtitles}
                      className="rounded-md border border-[#DDD9CE] px-2.5 py-1 text-xs font-medium text-[#141413] hover:bg-[#F3F1EC] dark:border-[#272D3A] dark:text-[#F4F5F7]"
                    >
                      Mux Subtitles into MP4
                    </button>
                  </div>
                  <textarea
                    aria-label="SRT subtitle cues"
                    rows={4}
                    value={srtText}
                    onChange={(e) => setSrtText(e.target.value)}
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-2.5 font-mono text-[11px] text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#EAECEF]"
                  />
                </div>
              </div>

              {/* Right Column: Edited Output, Scenes, Merge Transition & Keyframe VLM */}
              <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
                <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  Edited Render, Scenes &amp; VLM Understanding
                </h2>

                {editedVideo ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6962] dark:text-[#8E96A8] tabular-nums">
                      <span>
                        {editedVideo.width}×{editedVideo.height} · {editedVideo.fps}fps · {editedVideo.durationSec}s · {formatBytes(editedVideo.sizeBytes)}
                      </span>
                      <div className="flex items-center gap-3">
                        {srtDownloadUrl && (
                          <a
                            href={srtDownloadUrl}
                            download="subtitles.srt"
                            className="font-medium text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
                          >
                            Download SRT
                          </a>
                        )}
                        <a
                          href={editedVideo.streamUrl}
                          download={editedVideo.filename}
                          className="inline-flex items-center gap-1 font-medium text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download MP4</span>
                        </a>
                      </div>
                    </div>
                    <video
                      key={editedVideo.streamUrl}
                      src={editedVideo.streamUrl}
                      controls
                      className="aspect-video w-full rounded-lg border border-[#E6E3DA] bg-black dark:border-[#272D3A]"
                    />
                  </div>
                ) : (
                  <p className="rounded-lg border border-[#ECE9E0] bg-[#FAF9F6] p-4 text-xs text-[#6B6962] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#8E96A8]">
                    Click <strong>Render Edited Video</strong>, <strong>Detect &amp; Split Scenes</strong>, or <strong>Mux Subtitles</strong> to preview the local FFmpeg render here.
                  </p>
                )}

                {/* Detected Scenes + Merge with Transition */}
                {sceneSegments.length > 0 && (
                  <div className="space-y-2.5 border-t border-[#ECE9E0] pt-3 dark:border-[#232730]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                        Detected Scenes ({sceneSegments.length} segments)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label="Video transition style"
                          value={transitionType}
                          onChange={(e) => setTransitionType(e.target.value as typeof transitionType)}
                          className="rounded-md border border-[#DDD9CE] bg-[#FAF9F6] px-2 py-1 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                        >
                          <option value="fade">Crossfade</option>
                          <option value="wipeleft">Wipe Left</option>
                          <option value="slideright">Slide Right</option>
                          <option value="dissolve">Dissolve</option>
                          <option value="circleopen">Circle Open</option>
                        </select>
                        <button
                          type="button"
                          disabled={Boolean(videoBusy)}
                          onClick={handleMergeScenesWithTransition}
                          className="inline-flex items-center gap-1 rounded-md bg-[#141413] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#2B2B28] dark:bg-[#F4F5F7] dark:text-[#0D0F12]"
                        >
                          <Merge className="h-3 w-3" />
                          <span>Merge Transition</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {sceneSegments.map((seg, i) => (
                        <div
                          key={seg.index}
                          className="rounded-lg border border-[#ECE9E0] bg-[#FAF9F6] p-2 text-[11px] dark:border-[#232730] dark:bg-[#0D0F12]"
                        >
                          <div className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                            Scene {seg.index}
                          </div>
                          <div className="font-mono tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                            {seg.startSec}s – {seg.endSec}s
                          </div>
                          {sceneClips[i] && (
                            <a
                              href={sceneClips[i].streamUrl}
                              download={sceneClips[i].filename}
                              className="mt-1 inline-block text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
                            >
                              Download clip
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {extractedAudio && (
                  <div className="space-y-2 border-t border-[#ECE9E0] pt-3 dark:border-[#232730]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                        Extracted 16kHz Mono WAV ({formatBytes(extractedAudio.sizeBytes)})
                      </span>
                      <a
                        href={extractedAudio.streamUrl}
                        download="extracted-audio.wav"
                        className="text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
                      >
                        Download WAV
                      </a>
                    </div>
                    <audio src={extractedAudio.streamUrl} controls className="w-full" />
                  </div>
                )}

                {keyframes.length > 0 && (
                  <div className="space-y-3 border-t border-[#ECE9E0] pt-3 dark:border-[#232730]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                        Extracted Keyframes ({keyframes.length})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label="Video understanding task"
                          value={videoVlmTask}
                          onChange={(e) => setVideoVlmTask(e.target.value as typeof videoVlmTask)}
                          className="rounded-md border border-[#DDD9CE] bg-[#FAF9F6] px-2 py-1 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                        >
                          <option value="summarize">Video Summarization</option>
                          <option value="qa">Video QA</option>
                          <option value="tracking">Object Tracking</option>
                          <option value="caption">Video Captioning</option>
                        </select>
                        <button
                          type="button"
                          onClick={handleSendFramesToVlm}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2B2B28] dark:bg-[#F4F5F7] dark:text-[#0D0F12] whitespace-nowrap"
                        >
                          <SendHorizontal className="h-3.5 w-3.5" />
                          <span>Analyze in Chat (VLM)</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {keyframes.map((f, idx) => (
                        <figure key={idx} className="overflow-hidden rounded-lg border border-[#E6E3DA] dark:border-[#272D3A]">
                          <img
                            src={f.dataUrl}
                            alt={`Frame at ${f.timestampSec}s`}
                            className="aspect-video w-full object-cover"
                          />
                          <figcaption className="bg-[#FAF9F6] px-2 py-1 font-mono text-[10px] tabular-nums text-[#6B6962] dark:bg-[#0D0F12] dark:text-[#8E96A8]">
                            t = {f.timestampSec}s
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: VISION ENGINE (OCR, OBJECT RECOGNITION, CLASSIFICATION, VQA, MULTI-IMAGE COMPARISON) */}
      {tab === 'vision' && (
        <div className="space-y-5 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-6 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Local Vision-Language Engine (Qwen2.5-VL · Llama 3.2 Vision · Gemma 3)
              </h2>
              <p className="mt-0.5 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                Upload 1 to 6 images for OCR, object recognition, classification, captioning, visual QA, or side-by-side comparison.
              </p>
            </div>
            <div>
              <input
                ref={visionInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleAddVisionImages}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => visionInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2340BE] dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Image(s)</span>
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="vision-task-select" className="mb-1 block text-xs font-medium text-[#5F5D57] dark:text-[#98A0B0]">
                Vision Analysis Mode
              </label>
              <select
                id="vision-task-select"
                value={visionTask}
                onChange={(e) => setVisionTask(e.target.value as VisionTask)}
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              >
                <option value="understand">Image Understanding</option>
                <option value="objects">Object Recognition</option>
                <option value="ocr">OCR Document &amp; Text Extraction</option>
                <option value="classify">Image Classification</option>
                <option value="caption">Image Captioning</option>
                <option value="vqa">Visual Question Answering (VQA)</option>
                <option value="compare">Multiple Image Comparison</option>
              </select>
            </div>
            <div>
              <label htmlFor="vision-question" className="mb-1 block text-xs font-medium text-[#5F5D57] dark:text-[#98A0B0]">
                Optional Question or Focus Prompt
              </label>
              <input
                id="vision-question"
                type="text"
                value={visionQuestion}
                onChange={(e) => setVisionQuestion(e.target.value)}
                placeholder="e.g. Extract all invoice line items or compare left vs right diagram..."
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              />
            </div>
          </div>

          {visionImages.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#D8D4C8] bg-[#FAF9F6] p-10 text-center dark:border-[#2C3240] dark:bg-[#0D0F12]">
              <Eye className="mx-auto h-7 w-7 text-[#84817A]" />
              <p className="mt-2 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                Upload one or multiple images to inspect dimensions locally and dispatch directly to your self-hosted Vision-Language Model.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visionImages.map((img) => (
                  <div
                    key={img.id}
                    className="overflow-hidden rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  >
                    <img
                      src={img.dataUrl}
                      alt={img.name}
                      className="aspect-video w-full object-cover"
                    />
                    <div className="flex items-center justify-between gap-2 p-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[#141413] dark:text-[#F4F5F7]">
                          {img.name}
                        </div>
                        <div className="font-mono text-[10px] tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                          {img.width}×{img.height} · {formatBytes(img.size)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setVisionImages((prev) => prev.filter((x) => x.id !== img.id))}
                        aria-label={`Remove ${img.name}`}
                        className="rounded p-1 text-[#7A7871] hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleRunVisionTask}
                className="inline-flex items-center gap-2 rounded-lg bg-[#141413] px-4 py-2 text-xs font-medium text-white hover:bg-[#2B2B28] dark:bg-[#F4F5F7] dark:text-[#0D0F12]"
              >
                <SendHorizontal className="h-3.5 w-3.5" />
                <span>Run {visionTask.toUpperCase()} on {visionImages.length} Image(s) in Chat</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SELF-HOSTED COMFYUI MULTI-MODE IMAGE & VIDEO GENERATION */}
      {tab === 'comfy-gen' && (
        <div className="grid gap-6 lg:grid-cols-5">
          <form
            onSubmit={handleDispatchComfy}
            className="lg:col-span-3 space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Self-Hosted ComfyUI Generator
              </h2>
              <span className={`text-xs ${comfyEngine?.online ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#6B6962] dark:text-[#8E96A8]'}`}>
                {comfyEngine?.online ? 'ComfyUI Online' : 'ComfyUI Offline (Exports Workflow JSON)'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="comfy-mode-select" className="mb-1 block text-xs font-medium text-[#5F5D57] dark:text-[#98A0B0]">
                  Generation / Editing Pipeline
                </label>
                <select
                  id="comfy-mode-select"
                  value={genMode}
                  onChange={(e) => handleSelectComfyMode(e.target.value as ComfyMode)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                >
                  {COMFY_MODE_META.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="comfy-style-select" className="mb-1 block text-xs font-medium text-[#5F5D57] dark:text-[#98A0B0]">
                  Style Preset
                </label>
                <select
                  id="comfy-style-select"
                  value={genStyle}
                  onChange={(e) => setGenStyle(e.target.value)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                >
                  <option value="none">None (Raw Prompt)</option>
                  <option value="photorealistic">Photorealistic 35mm</option>
                  <option value="architectural">Architectural</option>
                  <option value="editorial">Editorial Illustration</option>
                  <option value="technical">Technical Diagram</option>
                  <option value="cinematic">Cinematic Film Still</option>
                  <option value="product">Studio Product</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="comfy-prompt" className="mb-1 block text-xs font-medium text-[#5F5D57] dark:text-[#98A0B0]">
                Prompt
              </label>
              <textarea
                id="comfy-prompt"
                rows={3}
                value={genPrompt}
                onChange={(e) => setGenPrompt(e.target.value)}
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-3 text-sm text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              />
            </div>

            {activeComfyMeta?.needsRef && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">
                    Reference Input Image (ComfyUI input/)
                  </label>
                  <input
                    type="text"
                    value={genRefFile}
                    onChange={(e) => setGenRefFile(e.target.value)}
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                  />
                </div>
                {genMode === 'inpainting' ? (
                  <div>
                    <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">
                      Inpaint Mask Filename
                    </label>
                    <input
                      type="text"
                      value={genMaskFile}
                      onChange={(e) => setGenMaskFile(e.target.value)}
                      className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">
                      Denoise Strength ({genDenoise})
                    </label>
                    <input
                      type="number"
                      min={0.15}
                      max={1}
                      step={0.05}
                      value={genDenoise}
                      onChange={(e) => setGenDenoise(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">Width</label>
                <input
                  type="number"
                  value={genWidth}
                  onChange={(e) => setGenWidth(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">Height</label>
                <input
                  type="number"
                  value={genHeight}
                  onChange={(e) => setGenHeight(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">Steps</label>
                <input
                  type="number"
                  value={genSteps}
                  onChange={(e) => setGenSteps(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">CFG</label>
                <input
                  type="number"
                  step={0.5}
                  value={genCfg}
                  onChange={(e) => setGenCfg(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#6B6962] dark:text-[#8E96A8]">
                Local Checkpoint / Model Weight
              </label>
              <input
                type="text"
                value={genCheckpoint}
                onChange={(e) => setGenCheckpoint(e.target.value)}
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              />
            </div>

            <button
              type="submit"
              disabled={genBusy}
              className="flex items-center gap-2 rounded-lg bg-[#2D4FE0] px-4 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
            >
              {genBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              <span>Dispatch {activeComfyMeta?.label} to Local ComfyUI</span>
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                ComfyUI Workflow Graph
              </h2>
              {genResult?.workflow && (
                <button
                  type="button"
                  onClick={handleDownloadWorkflow}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export JSON</span>
                </button>
              )}
            </div>

            {genResult ? (
              <div className="space-y-3">
                <div
                  className={`rounded-lg border p-3 text-xs ${
                    genResult.queued
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
                      : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200'
                  }`}
                >
                  {genResult.message || genResult.error}
                </div>
                <pre className="max-h-80 overflow-auto rounded-lg border border-[#ECE9E0] bg-[#FAF9F6] p-3 font-mono text-[11px] text-[#141413] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#D5DAE5]">
                  {JSON.stringify(genResult.workflow, null, 2)}
                </pre>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-[#6B6962] dark:text-[#8E96A8]">
                Select any image or video pipeline (Text-to-Image, Image-to-Image, Inpainting, Outpainting, Background Removal, 4x Upscaling, Text-to-Video, Image-to-Video) and click dispatch to send directly to ComfyUI or download the exact node graph JSON.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: AUDIO ENGINE (FFMPEG FFT NOISE REDUCTION, WHISPER STT/TRANSLATION/LANG-DETECT, KOKORO TTS) */}
      {tab === 'audio-voice' && (
        <div className="space-y-6">
          {audioError && (
            <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200">
              {audioError}
            </div>
          )}

          {/* Real FFmpeg Audio Noise Reduction */}
          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 space-y-4 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-1.5 font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  <AudioWaveform className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
                  <span>Local FFmpeg FFT Noise Reduction &amp; Voice Cleanup</span>
                </h2>
                <p className="mt-0.5 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                  Runs real spectral FFT noise reduction (afftdn), voice band-pass filtering, and EBU R128 loudness normalization locally.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={denoiseBusy}
                  onClick={() => handleRunAudioDenoise()}
                  className="flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
                >
                  {denoiseBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AudioWaveform className="h-3.5 w-3.5" />}
                  <span>Run FFT Denoise Demo</span>
                </button>
              </div>
            </div>

            {denoiseResult && (
              <div className="grid gap-4 sm:grid-cols-2 border-t border-[#ECE9E0] pt-4 dark:border-[#232730]">
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-[#5F5D57] dark:text-[#98A0B0]">
                    Before (Noisy Source · {formatBytes(denoiseResult.originalBytes)})
                  </div>
                  <audio src={denoiseResult.originalUrl} controls className="w-full" />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      After FFT Denoise ({formatBytes(denoiseResult.cleanedBytes)})
                    </span>
                    <a
                      href={denoiseResult.cleanedUrl}
                      download="bharat-ai-denoised.wav"
                      className="text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
                    >
                      Download WAV
                    </a>
                  </div>
                  <audio src={denoiseResult.cleanedUrl} controls className="w-full" />
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Faster-Whisper STT, Language Detection, Audio Translation & Summarization */}
            <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  Transcription, Language Detection &amp; Translation
                </h2>
                <span className="text-xs text-[#6B6962] dark:text-[#8E96A8]">
                  {whisperEngine?.online ? 'Whisper Online' : 'Whisper Offline'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Audio task mode"
                  value={sttTask}
                  onChange={(e) => setSttTask(e.target.value as 'transcribe' | 'translate')}
                  className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                >
                  <option value="transcribe">Transcribe + Auto-Detect Language</option>
                  <option value="translate">Translate Audio to English</option>
                </select>
                <input
                  ref={audioUploadRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleUploadAudioForStt}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={sttBusy}
                  onClick={() => audioUploadRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 py-2 text-xs font-medium text-[#141413] hover:bg-[#F3F1EC] dark:border-[#272D3A] dark:text-[#F4F5F7]"
                >
                  {sttBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  <span>Upload Audio File</span>
                </button>
              </div>

              {sttResult ? (
                <div className="space-y-3 rounded-lg border border-[#ECE9E0] bg-[#FAF9F6] p-3 text-xs dark:border-[#232730] dark:bg-[#0D0F12]">
                  <div className="flex items-center justify-between font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                    <span>Detected language: {sttResult.language}</span>
                    <span>{sttResult.segments.length} segments</span>
                  </div>
                  <p className="text-[#141413] dark:text-[#EAECEF]">{sttResult.text}</p>
                  <button
                    type="button"
                    onClick={() =>
                      onAnalyzeFramesInChat(
                        [],
                        `Summarize this audio transcript (detected language: ${sttResult.language}) into key takeaways and action items:\n\n${sttResult.text}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#141413] px-3 py-1.5 text-xs font-medium text-white dark:bg-[#F4F5F7] dark:text-[#0D0F12]"
                  >
                    <SendHorizontal className="h-3 w-3" />
                    <span>Summarize Audio in Chat</span>
                  </button>
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-[#6B6962] dark:text-[#8E96A8]">
                  Upload WAV/MP3/WebM audio to run private Faster-Whisper transcription, automatic language detection, English audio translation, and one-click LLM audio summarization.
                </p>
              )}
            </div>

            {/* Local Kokoro-82M / Piper TTS & Voice Playback */}
            <form
              onSubmit={handleRunLocalTts}
              className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  Local Speech Synthesis (Kokoro-82M / Piper)
                </h2>
                <span className="text-xs text-[#6B6962] dark:text-[#8E96A8]">
                  {ttsEngine?.online ? 'Kokoro Online' : 'Browser Fallback Ready'}
                </span>
              </div>

              <textarea
                rows={4}
                value={ttsText}
                onChange={(e) => setTtsText(e.target.value)}
                aria-label="Text to synthesize"
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-3 text-sm text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              />

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Voice preset"
                  value={ttsVoice}
                  onChange={(e) => setTtsVoice(e.target.value)}
                  className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                >
                  <option value="af_bella">af_bella (Neutral Female)</option>
                  <option value="am_adam">am_adam (Neutral Male)</option>
                  <option value="bf_emma">bf_emma (British Female)</option>
                  <option value="hf_alpha">hf_alpha (Hindi Voice)</option>
                </select>
                <button
                  type="submit"
                  disabled={ttsBusy}
                  className="flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-4 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
                >
                  {ttsBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Volume2 className="h-3.5 w-3.5" />}
                  <span>Synthesize Speech Locally</span>
                </button>
              </div>

              {ttsNotice && (
                <p className="rounded-lg border border-[#ECE9E0] bg-[#FAF9F6] p-3 text-xs text-[#5F5D57] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#98A0B0]">
                  {ttsNotice}
                </p>
              )}

              {ttsAudioUrl && <audio src={ttsAudioUrl} controls className="w-full" />}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
