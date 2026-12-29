const uploadDialog = document.getElementById("upload-dialog");
        const microphoneDialog = document.getElementById("microphone-dialog");
        const liveMeetingForm = document.getElementById("live-meeting-form");
        const startMicrophoneButton = document.getElementById("start-microphone-button");
        const stopMicrophoneButton = document.getElementById("stop-microphone-button");
        const microphoneMessage = document.getElementById("microphone-message");
        const waveformCanvas = document.getElementById("microphone-waveform");
        const partialTranscript = document.getElementById("partial-transcript");
        const liveMeetingStartUrl = liveMeetingForm.dataset.startUrl;
        let microphoneSocket = null;
        let microphoneRecorder = null;
        let microphoneStream = null;
        let audioContext = null;
        let analyser = null;
        let waveformAnimation = null;
        let partialText = "";
        let liveStartInProgress = false;

        document.getElementById("open-upload-dialog").addEventListener("click", () => {
            uploadDialog.hidden = false;
        });

        document.getElementById("open-microphone-dialog").addEventListener("click", () => {
            microphoneDialog.hidden = false;
        });

        document.querySelectorAll("[data-close-dialog]").forEach(button => {
            button.addEventListener("click", () => {
                document.getElementById(button.dataset.closeDialog).hidden = true;
            });
        });

        document.querySelectorAll(".modal").forEach(dialog => {
            dialog.addEventListener("click", event => {
                if (event.target === dialog) {
                    dialog.hidden = true;
                }
            });
        });

        function stopMicrophoneTracks() {
            if (microphoneStream) {
                microphoneStream.getTracks().forEach(track => track.stop());
                microphoneStream = null;
            }
        }

        function startWaveform() {
            audioContext = new AudioContext();
            analyser = audioContext.createAnalyser();
            analyser.fftSize = 256;
            const source = audioContext.createMediaStreamSource(microphoneStream);
            source.connect(analyser);

            const canvasContext = waveformCanvas.getContext("2d");
            const data = new Uint8Array(analyser.frequencyBinCount);

            function drawWaveform() {
                waveformAnimation = window.requestAnimationFrame(drawWaveform);
                analyser.getByteTimeDomainData(data);
                canvasContext.fillStyle = "#0f172a";
                canvasContext.fillRect(0, 0, waveformCanvas.width, waveformCanvas.height);
                canvasContext.lineWidth = 2;
                canvasContext.strokeStyle = "#60a5fa";
                canvasContext.beginPath();

                const sliceWidth = waveformCanvas.width / data.length;
                let x = 0;

                data.forEach((value, index) => {
                    const y = (value / 128.0) * waveformCanvas.height / 2;
                    if (index === 0) {
                        canvasContext.moveTo(x, y);
                    }
                    else {
                        canvasContext.lineTo(x, y);
                    }
                    x += sliceWidth;
                });

                canvasContext.lineTo(waveformCanvas.width, waveformCanvas.height / 2);
                canvasContext.stroke();
            }

            drawWaveform();
        }

        function stopWaveform() {
            if (waveformAnimation) {
                window.cancelAnimationFrame(waveformAnimation);
                waveformAnimation = null;
            }
            if (audioContext) {
                audioContext.close();
                audioContext = null;
            }
        }

        function resetMicrophoneControls() {
            startMicrophoneButton.disabled = false;
            stopMicrophoneButton.disabled = true;
            liveStartInProgress = false;
            microphoneRecorder = null;
            stopMicrophoneTracks();
            stopWaveform();
        }

        async function startMicrophone(meetingId) {
            if (!navigator.mediaDevices || !window.MediaRecorder) {
                throw new Error("This browser does not support microphone recording.");
            }

            microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            startWaveform();
            partialText = "";
            partialTranscript.textContent = "Listening for partial transcription...";
            const supportedTypes = [
                "audio/webm;codecs=opus",
                "audio/webm",
                "audio/ogg;codecs=opus"
            ];
            const mimeType = supportedTypes.find(type => MediaRecorder.isTypeSupported(type));
            microphoneRecorder = mimeType
                ? new MediaRecorder(microphoneStream, { mimeType })
                : new MediaRecorder(microphoneStream);

            const protocol = window.location.protocol === "https:" ? "wss" : "ws";
            microphoneSocket = new WebSocket(
                `${protocol}://${window.location.host}/ws/meetings/${meetingId}/microphone/`
            );

            microphoneSocket.onopen = () => {
                microphoneSocket.send(JSON.stringify({
                    type: "start",
                    mime_type: microphoneRecorder.mimeType
                }));
                microphoneRecorder.start(5000);
                startMicrophoneButton.disabled = true;
                stopMicrophoneButton.disabled = false;
                microphoneMessage.textContent = "Recording; sending five-second chunks...";
                microphoneMessage.className = "processing-message";
            };

            microphoneSocket.onmessage = event => {
                const data = JSON.parse(event.data);
                if (data.type === "chunk_ack") {
                    microphoneMessage.textContent =
                        `Chunk ${data.chunk_number} sent (${data.bytes} bytes).`;
                }
                if (data.type === "partial_transcript") {
                    partialText += (partialText ? " " : "") + data.text;
                    partialTranscript.textContent = partialText;
                }
                if (data.type === "partial_transcript_error") {
                    microphoneMessage.textContent =
                        "Partial transcription unavailable for chunk " + data.chunk_number;
                }
                if (data.type === "recording_stopped") {
                    microphoneMessage.textContent =
                        data.queued
                            ? "Recording queued for transcription. Returning to dashboard..."
                            : "No audio chunks were received.";
                    microphoneMessage.className = "success-message";
                    if (data.queued) {
                        window.setTimeout(() => {
                            window.location.href = "/";
                        }, 500);
                    }
                }
            };

            microphoneSocket.onerror = () => {
                microphoneMessage.textContent = "Microphone WebSocket connection failed.";
                microphoneMessage.className = "error-message";
                resetMicrophoneControls();
            };

            microphoneSocket.onclose = () => {
                if (microphoneRecorder && microphoneRecorder.state !== "inactive") {
                    microphoneRecorder.stop();
                }
                resetMicrophoneControls();
            };

            microphoneRecorder.ondataavailable = event => {
                if (event.data.size > 0 && microphoneSocket.readyState === WebSocket.OPEN) {
                    microphoneSocket.send(event.data);
                }
            };
        }

        liveMeetingForm.addEventListener("submit", async event => {
            event.preventDefault();
            if (liveStartInProgress) {
                return;
            }

            liveStartInProgress = true;
            startMicrophoneButton.disabled = true;
            microphoneMessage.textContent = "Creating live meeting...";

            try {
                const formData = new FormData(liveMeetingForm);
                const response = await fetch(liveMeetingStartUrl, {
                    method: "POST",
                    body: formData,
                    headers: {
                        "X-CSRFToken": formData.get("csrfmiddlewaretoken")
                    },
                    credentials: "same-origin"
                });
                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.message || "Could not create live meeting.");
                }

                await startMicrophone(data.meeting_id);
            }
            catch (error) {
                microphoneMessage.textContent = "Error: " + error.message;
                microphoneMessage.className = "error-message";
                resetMicrophoneControls();
            }
        });

        function sendStopMessage() {
            stopMicrophoneTracks();
            stopWaveform();

            if (microphoneSocket && microphoneSocket.readyState === WebSocket.OPEN) {
                microphoneSocket.send(JSON.stringify({ type: "stop" }));
                window.setTimeout(() => microphoneSocket.close(), 500);
            }
        }

        stopMicrophoneButton.addEventListener("click", () => {
            if (microphoneRecorder && microphoneRecorder.state !== "inactive") {
                microphoneRecorder.addEventListener("stop", sendStopMessage, { once: true });
                microphoneRecorder.stop();
                return;
            }
            sendStopMessage();
        });

        async function refreshMeetingStatuses() {
            const cards = document.querySelectorAll("[data-status-url]");
            let activeMeeting = false;

            await Promise.all(Array.from(cards).map(async card => {
                const statusElement = card.querySelector("[data-meeting-status]");

                if (!statusElement) {
                    return;
                }

                try {
                    const response = await fetch(card.dataset.statusUrl, {
                        credentials: "same-origin",
                        cache: "no-store"
                    });

                    if (!response.ok) {
                        return;
                    }

                    const data = await response.json();
                    statusElement.textContent = data.status;

                    if (data.status === "Queued" || data.status === "Processing") {
                        activeMeeting = true;
                    }
                }
                catch (error) {
                    console.warn("Could not refresh meeting status.", error);
                }
            }));

            return activeMeeting;
        }

        async function pollActiveMeetingStatuses() {
            const activeMeeting = await refreshMeetingStatuses();

            if (activeMeeting) {
                window.setTimeout(pollActiveMeetingStatuses, 5000);
            }
        }

        pollActiveMeetingStatuses();
