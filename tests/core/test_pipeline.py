from typing import cast
from unittest.mock import Mock

import pytest

from whisper_street.core.pipeline import Pipeline, default_pipeline
from whisper_street.core.stages import Ingester, Isolator, Segmenter, Transcriber
from whisper_street.core.types import (
    AudioBuffer,
    IsolationResult,
    PipelineConfig,
    Segment,
    SourceMetadata,
    SpeechSpan,
)
from whisper_street.stages.emit import DefaultEmitter


def test_default_pipeline_run_raises_on_ingest_stub() -> None:
    pipeline = default_pipeline()
    with pytest.raises(NotImplementedError, match="ingest"):
        pipeline.run("does-not-matter.wav", PipelineConfig())


@pytest.mark.parametrize("isolation_enabled", [True, False])
def test_pipeline_routes_audio_according_to_isolation_config(
    isolation_enabled: bool,
) -> None:
    config = PipelineConfig(isolation_enabled=isolation_enabled, language="en")
    source = b"synthetic input"
    original = AudioBuffer(samples=b"original", sample_rate_hz=16_000, channels=1)
    isolated = AudioBuffer(samples=b"isolated", sample_rate_hz=16_000, channels=1)
    metadata = SourceMetadata(
        original_duration_seconds=12.5,
        original_codec="pcm_s16le",
        original_channels=1,
        original_sample_rate_hz=16_000,
    )
    spans = (SpeechSpan(start_seconds=2.0, end_seconds=3.0, speaker="spk_0"),)
    segments = (
        Segment(
            id="s0",
            start_seconds=2.0,
            end_seconds=3.0,
            text="synthetic",
            speaker="spk_0",
        ),
    )

    ingester = Mock(spec=Ingester)
    ingester.ingest.return_value = (original, metadata)
    isolator = Mock(spec=Isolator)
    isolator.isolate.return_value = IsolationResult(audio=isolated, removed=None)
    if not isolation_enabled:
        isolator.isolate.side_effect = AssertionError("disabled isolation was called")
    segmenter = Mock(spec=Segmenter)
    segmenter.segment.return_value = spans
    transcriber = Mock(spec=Transcriber)
    transcriber.transcribe.return_value = segments
    pipeline = Pipeline(
        ingester=cast(Ingester, ingester),
        isolator=cast(Isolator, isolator),
        segmenter=cast(Segmenter, segmenter),
        transcriber=cast(Transcriber, transcriber),
        emitter=DefaultEmitter(),
    )

    result = pipeline.run(source, config)

    ingester.ingest.assert_called_once_with(source)
    if isolation_enabled:
        isolator.isolate.assert_called_once_with(original, config)
    else:
        isolator.isolate.assert_not_called()
    selected = isolated if isolation_enabled else original
    segmenter.segment.assert_called_once_with(selected, config)
    transcriber.transcribe.assert_called_once_with(selected, spans, config)
    assert result.source_duration_seconds == 12.5
    assert result.config == config
    assert result.language == "en"
    assert result.segments == segments
    assert pipeline.emit(result, "text") == "synthetic"
    assert "00:00:02,000 --> 00:00:03,000" in pipeline.emit(result, "srt")
