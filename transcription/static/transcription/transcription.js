const form = document.getElementById("transcription-form");
    const output = document.getElementById("transcription-output");
    const statusText = document.getElementById("meeting-status");
    const streamMessage = document.getElementById("stream-message");
    const submitButton = document.getElementById("submit-button");
    const defaultButtonText = submitButton.textContent;
    const languageText = document.getElementById("meeting-language");
    const languageConfidence = document.getElementById(
        "meeting-language-confidence"
    );
    const statusUrl = form.dataset.statusUrl;
    const languageNames = {
        en: "English",
        hi: "Hindi",
        mr: "Marathi"
    };

    function sleep(milliseconds) {
        return new Promise(resolve => setTimeout(resolve, milliseconds));
    }

    function showLanguage(data) {
        languageText.textContent =
            languageNames[data.detected_language] || data.detected_language || "Pending";

        languageConfidence.textContent = data.language_probability !== null
            ? " (confidence: " +
              Math.round(data.language_probability * 100) +
              "%)"
            : "";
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
            showLanguage(data);

            if (data.status === "Completed") {
                output.textContent = data.transcription || "No transcription generated.";
                streamMessage.textContent = "Transcription completed successfully.";
                streamMessage.className = "success-message";
                return;
            }

            if (data.status === "Failed") {
                output.textContent = previousTranscription;
                throw new Error(data.error || "Transcription failed.");
            }

            await sleep(5000);
        }
    }

    form.addEventListener("submit", async function(event) {
        event.preventDefault();

        const previousTranscription = output.textContent;
        submitButton.disabled = true;
        submitButton.textContent = "Queued...";
        output.textContent = "";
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

            await waitForTranscription(previousTranscription);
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
