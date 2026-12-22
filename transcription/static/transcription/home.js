const uploadDialog = document.getElementById("upload-dialog");
        const microphoneDialog = document.getElementById("microphone-dialog");
        const liveMeetingForm = document.getElementById("live-meeting-form");
        const startMicrophoneButton = document.getElementById("start-microphone-button");
        const stopMicrophoneButton = document.getElementById("stop-microphone-button");
        const microphoneMessage = document.getElementById("microphone-message");
        const liveLanguage = document.getElementById("live-language");
        const liveMeetingStartUrl = liveMeetingForm.dataset.startUrl;
        let microphoneSocket = null;
        let microphoneRecorder = null;
        let microphoneStream = null;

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

        function resetMicrophoneControls() {
            startMicrophoneButton.disabled = false;
            stopMicrophoneButton.disabled = true;
            microphoneRecorder = null;
            stopMicrophoneTracks();
        }

        async function startMicrophone(meetingId, selectedLanguage) {
            if (!navigator.mediaDevices || !window.MediaRecorder) {
                throw new Error("This browser does not support microphone recording.");
            }

            microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true });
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
                    mime_type: microphoneRecorder.mimeType,
                    language: selectedLanguage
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

                await startMicrophone(data.meeting_id, liveLanguage.value);
            }
            catch (error) {
                microphoneMessage.textContent = "Error: " + error.message;
                microphoneMessage.className = "error-message";
                resetMicrophoneControls();
            }
        });

        function sendStopMessage() {
            stopMicrophoneTracks();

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
