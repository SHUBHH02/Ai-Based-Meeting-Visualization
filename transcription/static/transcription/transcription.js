const form = document.getElementById("transcription-form");
    const output = document.getElementById("transcription-output");
    const statusText = document.getElementById("meeting-status");
    const streamMessage = document.getElementById("stream-message");
    const submitButton = document.getElementById("submit-button");
    const defaultButtonText = submitButton.textContent;
    const diarizationStatus = document.getElementById("diarization-status");
    const transcriptToggle = document.getElementById("transcript-toggle");
    const statusUrl = form.dataset.statusUrl;
    const meetingId = statusUrl.match(/(\d+)(?:\/)?$/)[1];
    let transcriptionSocket = null;
    let streamedSegments = [];
    let pollingPromise = null;
    let lastRenderedTranscript = null;

    function updateTranscriptPreview(preserveExpanded = false) {
        const wasExpanded = output.classList.contains("expanded");
        if (preserveExpanded && wasExpanded) {
            transcriptToggle.hidden = false;
            transcriptToggle.textContent = "Show Less";
            return;
        }

        output.classList.remove("expanded");
        const shouldCollapse = output.scrollHeight > output.clientHeight + 2;
        transcriptToggle.hidden = !shouldCollapse;

        if (!shouldCollapse) {
            output.classList.add("expanded");
        }
        transcriptToggle.textContent = "Show More";
    }

    transcriptToggle.addEventListener("click", () => {
        const expanded = output.classList.toggle("expanded");
        transcriptToggle.textContent = expanded ? "Show Less" : "Show More";
    });
    function sleep(milliseconds) {
        return new Promise(resolve => setTimeout(resolve, milliseconds));
    }

    function renderTranscript(data) {
        let transcriptText = "";

        if (data.diarization_status === "Completed" && data.speaker_segments?.length) {
            transcriptText = data.speaker_segments.map(segment =>
                `[${segment.speaker}] ${segment.text}`
            ).join("\n");
        }
        else if (data.transcription) {
            transcriptText = data.transcription;
        }

        if (transcriptText && transcriptText !== lastRenderedTranscript) {
            const preserveExpanded = output.classList.contains("expanded");
            output.textContent = transcriptText;
            lastRenderedTranscript = transcriptText;
            updateTranscriptPreview(preserveExpanded);
        }
    }

    function appendStreamedSegment(segment) {
        const preserveExpanded = output.classList.contains("expanded");
        streamedSegments.push(segment);
        output.textContent = streamedSegments.map(item => item.text).join(" ").trim();
        lastRenderedTranscript = output.textContent;
        updateTranscriptPreview(preserveExpanded);
    }

    function connectTranscriptionSocket() {
        const protocol = window.location.protocol === "https:" ? "wss" : "ws";
        transcriptionSocket = new WebSocket(
            `${protocol}://${window.location.host}/ws/meetings/${meetingId}/transcription/`
        );

        transcriptionSocket.onmessage = event => {
            const data = JSON.parse(event.data);
            if (data.type === "transcription_segment") {
                appendStreamedSegment(data.segment);
                streamMessage.textContent = "Transcription is streaming...";
                streamMessage.className = "processing-message";
            }
            if (data.type === "transcription_completed") {
                streamMessage.textContent = "Transcription completed; diarization is processing...";
                streamMessage.className = "success-message";
            }
            if (data.type === "transcription_error") {
                streamMessage.textContent = "Transcription failed: " + data.message;
                streamMessage.className = "error-message";
            }
        };

        transcriptionSocket.onerror = () => {
            // Status polling remains the fallback if the stream is unavailable.
        };
    }

    async function waitForTranscription(previousTranscription) {
        while (true) {
            const response = await fetch(statusUrl, {
                credentials: "same-origin",
                cache: "no-store"
            });

            if (!response.ok) {
                throw new Error("Status request failed: " + response.status);
            }

            const data = await response.json();
            statusText.textContent = data.status;
            diarizationStatus.textContent = data.diarization_status || "Not started";

            if (data.status === "Completed") {
                renderTranscript(data);
                if (["Completed", "Failed"].includes(data.diarization_status)) {
                    streamMessage.textContent = data.diarization_status === "Completed"
                        ? "Transcription and diarization completed successfully."
                        : "Transcription completed; diarization failed.";
                    streamMessage.className = data.diarization_status === "Completed"
                        ? "success-message"
                        : "error-message";
                    return;
                }

                if (!["Queued", "Processing"].includes(data.diarization_status)) {
                    streamMessage.textContent = "Transcription completed.";
                    streamMessage.className = "success-message";
                    return;
                }

                streamMessage.textContent = "Transcription completed; diarization is processing...";
                streamMessage.className = "success-message";
                await sleep(5000);
                continue;
            }

            if (data.status === "Failed") {
                output.textContent = previousTranscription;
                lastRenderedTranscript = previousTranscription;
                throw new Error(data.error || "Transcription failed.");
            }

            await sleep(5000);
        }
    }

    form.addEventListener("submit", async function(event) {
        event.preventDefault();

        const previousTranscription = output.textContent;
        streamedSegments = [];
        lastRenderedTranscript = "";
        submitButton.disabled = true;
        submitButton.textContent = "Queued...";
        output.textContent = "";
        output.classList.remove("expanded");
        transcriptToggle.hidden = true;
        statusText.textContent = "Queued";
        streamMessage.textContent = "Transcription has been queued.";
        streamMessage.className = "processing-message";

        try {
            const formData = new FormData(form);
            const response = await fetch(form.action || window.location.href, {
                method: "POST",
                body: formData,
                headers: {
                    "X-CSRFToken": formData.get("csrfmiddlewaretoken")
                },
                credentials: "same-origin"
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Unable to queue transcription.");
            }

            await startStatusPolling(previousTranscription);
        }
        catch (error) {
            output.textContent = previousTranscription;
            statusText.textContent = "Failed";
            streamMessage.textContent = "Error: " + error.message;
            streamMessage.className = "error-message";
        }
        finally {
            submitButton.disabled = false;
            submitButton.textContent = defaultButtonText;
        }
    });

    function startStatusPolling(previousTranscription) {
        if (!pollingPromise) {
            pollingPromise = waitForTranscription(previousTranscription)
                .finally(() => {
                    pollingPromise = null;
                });
        }
        return pollingPromise;
    }

    connectTranscriptionSocket();
    startStatusPolling(output.textContent).catch(error => {
        streamMessage.textContent = "Status refresh error: " + error.message;
        streamMessage.className = "error-message";
    });
