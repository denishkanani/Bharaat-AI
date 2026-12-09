from __future__ import annotations


def describe_audio_pipeline() -> dict[str, object]:
    return {
        "stt_engine": "faster-whisper-medium",
        "tts_engine": "kokoro-82m / piper",
        "capabilities": [
            "speech_to_text",
            "text_to_speech",
            "language_detection",
            "audio_translation",
            "noise_reduction_ffmpeg",
        ],
    }
