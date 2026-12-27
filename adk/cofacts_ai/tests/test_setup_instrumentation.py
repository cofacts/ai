"""`setup_instrumentation()` runs while `main.py` is imported, so nothing Langfuse
does may raise out of it: the backend must start without its telemetry."""

from unittest.mock import MagicMock, patch

import httpx
import pytest
from langfuse.api.core.api_error import ApiError

import instrumentation


def _setup(monkeypatch: pytest.MonkeyPatch, auth_check: MagicMock) -> bool:
    """Runs the setup; returns whether ADK got instrumented."""
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "pk-test")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "sk-test")
    # Set by the function under test; registered here so it is undone.
    monkeypatch.setenv("ANTHROPIC_OPEN_TELEMETRY", "false")
    client = MagicMock(auth_check=auth_check)
    with (
        patch.object(instrumentation, "get_client", return_value=client),
        patch.object(instrumentation, "GoogleADKInstrumentor") as instrumentor,
        patch.object(instrumentation.otel_trace, "get_tracer_provider"),
    ):
        instrumentation.setup_instrumentation()
    return instrumentor.return_value.instrument.called


@pytest.mark.parametrize(
    "error",
    [
        httpx.ConnectError("refused"),
        httpx.ReadTimeout("slow"),
        ApiError(status_code=503),
    ],
)
def test_langfuse_outage_still_starts_and_traces(monkeypatch, error):
    assert _setup(monkeypatch, MagicMock(side_effect=error))


@pytest.mark.parametrize("status", [401, 403])
def test_rejected_keys_skip_tracing_without_raising(monkeypatch, status):
    error = ApiError(status_code=status)
    assert not _setup(monkeypatch, MagicMock(side_effect=error))


@pytest.mark.parametrize("ok", [True, False])
def test_auth_check_answer_decides(monkeypatch, ok):
    assert _setup(monkeypatch, MagicMock(return_value=ok)) is ok
