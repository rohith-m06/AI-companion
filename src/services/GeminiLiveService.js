// Using Gemini native audio preview model
const URL = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";

class GeminiLiveService {
    constructor(apiKey, model = "gemini-2.5-flash-native-audio-preview-12-2025") {
        this.apiKey = apiKey;
        this.model = model;
        this.ws = null;
        this.audioContext = null;
        this.processor = null;
        this.workletNode = null;
        this.onAudioData = null; // Callback for received audio
        this.onTextData = null;  // Callback for received text
        this.onStatus = null;    // Callback for status changes
        this.onToolCall = null;  // Callback for tool/function calls
        this.isConnected = false;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.shouldReconnect = false;
        
        // Screen sharing state
        this.screenStream = null;
        this.screenCaptureInterval = null;
        this.isScreenSharing = false;
        this.onScreenShareEnd = null; // Callback when screen share ends
    }

    // Define tools for the AI to use
    getToolsDefinition() {
        return {
            functionDeclarations: [
                {
                    name: "open_application",
                    description: "Open a Windows application like WhatsApp, Chrome, Notepad, Calculator, VS Code, File Explorer, etc.",
                    parameters: {
                        type: "OBJECT",
                        properties: {
                            app_name: {
                                type: "STRING",
                                description: "The name of the application to open (e.g., 'WhatsApp', 'Chrome', 'Notepad', 'Calculator', 'VS Code')"
                            }
                        },
                        required: ["app_name"]
                    }
                },
                {
                    name: "search_browser",
                    description: "Open Chrome browser and search for something on the internet",
                    parameters: {
                        type: "OBJECT",
                        properties: {
                            query: {
                                type: "STRING",
                                description: "The search query to look up"
                            }
                        },
                        required: ["query"]
                    }
                },
                {
                    name: "open_website",
                    description: "Open a specific website URL in the browser",
                    parameters: {
                        type: "OBJECT",
                        properties: {
                            url: {
                                type: "STRING",
                                description: "The website URL to open (e.g., 'youtube.com', 'google.com')"
                            }
                        },
                        required: ["url"]
                    }
                },
                {
                    name: "type_text",
                    description: "Type text on the keyboard",
                    parameters: {
                        type: "OBJECT",
                        properties: {
                            text: {
                                type: "STRING",
                                description: "The text to type"
                            }
                        },
                        required: ["text"]
                    }
                },
                {
                    name: "press_key",
                    description: "Press a keyboard key like Enter, Escape, Tab, etc.",
                    parameters: {
                        type: "OBJECT",
                        properties: {
                            key: {
                                type: "STRING",
                                description: "The key to press (e.g., 'enter', 'escape', 'tab', 'space')"
                            }
                        },
                        required: ["key"]
                    }
                },
                {
                    name: "run_command",
                    description: "Run a shell/terminal command",
                    parameters: {
                        type: "OBJECT",
                        properties: {
                            command: {
                                type: "STRING",
                                description: "The command to execute"
                            }
                        },
                        required: ["command"]
                    }
                }
            ]
        };
    }

    async connect() {
        if (this.ws) return;
        
        this.shouldReconnect = true;
        this.playbackContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
        this.nextPlaybackTime = 0;

        const url = `${URL}?key=${this.apiKey}`;
        console.log("🔗 Connecting to Gemini Live...");
        this.ws = new WebSocket(url);
        this.ws.binaryType = 'arraybuffer'; // Handle as ArrayBuffer

        this.ws.onopen = () => {
            console.log("🟢 Gemini Live WebSocket Opened");
            this.reconnectAttempts = 0; // Reset on successful connection
            if (this.onStatus) this.onStatus("connected");

            // Setup message with tools for automation
            const setupMessage = {
                setup: {
                    model: `models/${this.model}`,
                    generationConfig: {
                        responseModalities: ["AUDIO"]
                    },
                    systemInstruction: {
                        parts: [{
                            text: `You are an AI desktop assistant that can control the user's Windows computer.

IMPORTANT: You MUST use the provided functions to perform actions. Do NOT just say you will do something - actually call the function!

Available functions:
- open_application: Opens apps (WhatsApp, Chrome, Notepad, Calculator, VS Code, etc.)
- search_browser: Searches the web using Chrome  
- open_website: Opens a URL in the browser
- type_text: Types text on the keyboard
- press_key: Presses a key (enter, escape, tab, etc.)
- run_command: Runs a shell command

RULES:
1. When user says "open [app]", ALWAYS call open_application function with app_name parameter
2. When user says "search for [query]", ALWAYS call search_browser function
3. When user says "go to [website]", ALWAYS call open_website function
4. NEVER just talk about doing something - USE THE FUNCTION!

Examples:
- "Open notepad" → Call open_application(app_name="Notepad")
- "Open WhatsApp" → Call open_application(app_name="WhatsApp")  
- "Search for cats" → Call search_browser(query="cats")
- "Go to youtube" → Call open_website(url="youtube.com")`
                        }]
                    },
                    tools: [this.getToolsDefinition()]
                }
            };
            console.log("📤 Sending Setup Message with Tools:", JSON.stringify(setupMessage, null, 2));
            this.ws.send(JSON.stringify(setupMessage));
        };

        this.ws.onmessage = async (event) => {
            let response;
            try {
                if (event.data instanceof ArrayBuffer) {
                    const text = new TextDecoder().decode(event.data);
                    response = JSON.parse(text);
                } else if (event.data instanceof Blob) {
                    const text = await event.data.text();
                    response = JSON.parse(text);
                } else {
                    response = JSON.parse(event.data);
                }
            } catch (err) {
                console.error("❌ Failed to parse message:", err);
                return;
            }

            // Log all responses for debugging
            console.log("📨 Gemini Response:", JSON.stringify(response, (key, value) => {
                // Truncate audio data for logging
                if (key === 'data' && typeof value === 'string' && value.length > 100) {
                    return value.substring(0, 100) + '...[truncated]';
                }
                return value;
            }, 2));

            if (response.setupComplete) {
                console.log("✅ Gemini Live Setup Complete");
                this.isConnected = true;
                if (this.onStatus) this.onStatus("ready");
            }

            if (response.serverContent) {
                const modelTurn = response.serverContent.modelTurn;
                if (modelTurn) {
                    for (const part of modelTurn.parts) {
                        // Handle audio data - check for various PCM formats
                        if (part.inlineData && part.inlineData.data) {
                            const mimeType = part.inlineData.mimeType || "";
                            if (mimeType.includes("audio/pcm") || mimeType.includes("audio/raw")) {
                                const pcmData = this.base64ToUint8Array(part.inlineData.data);
                                this.playPCM(pcmData);
                                if (this.onAudioData) this.onAudioData(pcmData);
                            }
                        }
                        if (part.text) {
                            console.log("📝 Text part:", part.text);
                            if (this.onTextData) this.onTextData(part.text);
                        }
                        // Check for functionCall in parts
                        if (part.functionCall) {
                            console.log("🛠️ Function Call in part:", part.functionCall);
                            if (this.onToolCall) {
                                this.onToolCall(part.functionCall);
                            }
                        }
                    }
                }
            }

            if (response.toolCall) {
                console.log("🛠️ Tool Call Received (top-level):", response.toolCall);
                // Handle the tool call and send result back
                if (this.onToolCall) {
                    this.onToolCall(response.toolCall);
                }
            }

            if (response.error) {
                console.error("❌ Gemini Live Server Error:", response.error);
                if (this.onStatus) this.onStatus(`error: ${response.error.message}`);
            }
        };

        this.ws.onclose = (event) => {
            console.log("🔴 Gemini Live Disconnected", "Code:", event.code, "Reason:", event.reason);
            this.ws = null;
            this.isConnected = false;
            if (this.onStatus) this.onStatus(`disconnected (Code: ${event.code})`);
            
            // Auto-reconnect logic (like temp.py)
            if (this.shouldReconnect && this.reconnectAttempts < this.maxReconnectAttempts) {
                this.reconnectAttempts++;
                console.log(`⚠️ Connection lost. Reconnecting in 2 seconds... (Attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
                if (this.onStatus) this.onStatus(`reconnecting (${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
                setTimeout(() => {
                    if (this.shouldReconnect) {
                        this.connect().then(() => {
                            if (this.isConnected) {
                                this.startAudioCapture();
                            }
                        });
                    }
                }, 2000);
            }
        };

        this.ws.onerror = (error) => {
            console.error("❌ Gemini Live WebSocket Error:", error);
            if (this.onStatus) this.onStatus("error");
        };
    }

    disconnect() {
        this.shouldReconnect = false; // Stop auto-reconnect
        this.reconnectAttempts = 0;
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
        this.stopAudioCapture();
    }

    // Send function/tool response back to the AI
    sendFunctionResponse(functionName, result) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        const message = {
            toolResponse: {
                functionResponses: [{
                    name: functionName,
                    response: {
                        result: result
                    }
                }]
            }
        };
        console.log("📤 Sending Function Response:", functionName, result);
        this.ws.send(JSON.stringify(message));
    }

    sendAudio(base64Audio) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        // Updated to match temp.py format: audio/pcm without rate in mime
        const message = {
            realtimeInput: {
                mediaChunks: [{
                    mimeType: "audio/pcm",
                    data: base64Audio
                }]
            }
        };
        this.ws.send(JSON.stringify(message));
    }

    sendText(text) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        const message = {
            realtimeInput: {
                text: text
            }
        };
        this.ws.send(JSON.stringify(message));
    }

    base64ToUint8Array(base64) {
        const binaryString = atob(base64);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }
        return bytes;
    }

    // Play PCM audio data (24kHz, 16-bit, mono) - matching temp.py output format
    playPCM(pcmData) {
        if (!this.playbackContext) return;
        
        try {
            // Convert Int16 PCM to Float32 for Web Audio API
            const int16Array = new Int16Array(pcmData.buffer, pcmData.byteOffset, pcmData.length / 2);
            const float32Array = new Float32Array(int16Array.length);
            
            for (let i = 0; i < int16Array.length; i++) {
                float32Array[i] = int16Array[i] / 32768.0; // Normalize to -1.0 to 1.0
            }
            
            // Create audio buffer at 24kHz (Gemini's output rate)
            const audioBuffer = this.playbackContext.createBuffer(1, float32Array.length, 24000);
            audioBuffer.getChannelData(0).set(float32Array);
            
            // Schedule playback
            const source = this.playbackContext.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(this.playbackContext.destination);
            
            // Queue audio chunks for smooth playback
            const currentTime = this.playbackContext.currentTime;
            const startTime = Math.max(currentTime, this.nextPlaybackTime);
            source.start(startTime);
            
            // Update next playback time
            this.nextPlaybackTime = startTime + audioBuffer.duration;
        } catch (err) {
            console.error("Failed to play PCM audio:", err);
        }
    }

    async startAudioCapture() {
        try {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const source = this.audioContext.createMediaStreamSource(stream);

            // Simple ScriptProcessor for now (16kHz PCM)
            // Ideally use AudioWorklet for better performance
            this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);

            this.processor.onaudioprocess = (e) => {
                if (!this.isConnected) return;
                const inputData = e.inputBuffer.getChannelData(0);
                const pcm16 = this.floatTo16BitPCM(inputData);
                const base64 = this.uint8ArrayToBase64(new Uint8Array(pcm16.buffer));
                this.sendAudio(base64);
            };

            source.connect(this.processor);
            this.processor.connect(this.audioContext.destination);
        } catch (err) {
            console.error("Failed to start audio capture:", err);
        }
    }

    stopAudioCapture() {
        if (this.processor) {
            this.processor.disconnect();
            this.processor = null;
        }
        if (this.audioContext) {
            this.audioContext.close();
            this.audioContext = null;
        }
    }

    floatTo16BitPCM(float32Array) {
        const buffer = new Int16Array(float32Array.length);
        for (let i = 0; i < float32Array.length; i++) {
            const s = Math.max(-1, Math.min(1, float32Array[i]));
            buffer[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
        }
        return buffer;
    }

    uint8ArrayToBase64(uint8Array) {
        let binary = "";
        for (let i = 0; i < uint8Array.byteLength; i++) {
            binary += String.fromCharCode(uint8Array[i]);
        }
        return btoa(binary);
    }

    // ========== SCREEN SHARING METHODS ==========
    
    /**
     * Start screen sharing with the selected source
     * @param {string} sourceId - The desktop capturer source ID
     * @returns {Promise<boolean>} - Whether screen sharing started successfully
     */
    async startScreenShare(sourceId) {
        try {
            // Get the screen stream using Electron's desktopCapturer
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: {
                    mandatory: {
                        chromeMediaSource: 'desktop',
                        chromeMediaSourceId: sourceId,
                        maxWidth: 1920,
                        maxHeight: 1080,
                        maxFrameRate: 5 // Low frame rate to reduce bandwidth
                    }
                }
            });

            this.screenStream = stream;
            this.isScreenSharing = true;

            // Create a video element to capture frames
            const video = document.createElement('video');
            video.srcObject = stream;
            video.muted = true;
            await video.play();

            // Create canvas for capturing frames
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');

            // Capture and send frames periodically (every 2 seconds)
            this.screenCaptureInterval = setInterval(() => {
                if (!this.isScreenSharing || !this.isConnected) return;

                // Set canvas size to video size (scaled down for efficiency)
                const scale = 0.5; // 50% scale for smaller images
                canvas.width = video.videoWidth * scale;
                canvas.height = video.videoHeight * scale;

                // Draw the video frame to canvas
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

                // Convert to base64 JPEG (smaller than PNG)
                const imageData = canvas.toDataURL('image/jpeg', 0.7);
                const base64Data = imageData.replace(/^data:image\/jpeg;base64,/, '');

                // Send image to Gemini
                this.sendScreenFrame(base64Data);
            }, 2000); // Every 2 seconds

            // Handle stream ending (user stopped sharing via browser UI)
            stream.getVideoTracks()[0].onended = () => {
                console.log("📺 Screen share track ended");
                this.stopScreenShare();
            };

            console.log("📺 Screen sharing started");
            return true;
        } catch (err) {
            console.error("Failed to start screen sharing:", err);
            return false;
        }
    }

    /**
     * Send a screen frame to Gemini for analysis
     * @param {string} base64Image - Base64 encoded JPEG image
     */
    sendScreenFrame(base64Image) {
        if (!this.ws || !this.isConnected) return;

        const message = {
            realtimeInput: {
                mediaChunks: [{
                    mimeType: "image/jpeg",
                    data: base64Image
                }]
            }
        };

        try {
            this.ws.send(JSON.stringify(message));
            console.log("📸 Sent screen frame to Gemini");
        } catch (err) {
            console.error("Failed to send screen frame:", err);
        }
    }

    /**
     * Stop screen sharing
     */
    stopScreenShare() {
        if (this.screenCaptureInterval) {
            clearInterval(this.screenCaptureInterval);
            this.screenCaptureInterval = null;
        }

        if (this.screenStream) {
            this.screenStream.getTracks().forEach(track => track.stop());
            this.screenStream = null;
        }

        this.isScreenSharing = false;
        console.log("📺 Screen sharing stopped");

        // Notify callback
        if (this.onScreenShareEnd) {
            this.onScreenShareEnd();
        }
    }

    /**
     * Capture and send a single screenshot for analysis
     * @param {string} sourceId - The desktop capturer source ID
     * @returns {Promise<boolean>} - Whether the screenshot was sent successfully
     */
    async captureAndSendScreenshot(sourceId) {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: {
                    mandatory: {
                        chromeMediaSource: 'desktop',
                        chromeMediaSourceId: sourceId,
                        maxWidth: 1920,
                        maxHeight: 1080
                    }
                }
            });

            const video = document.createElement('video');
            video.srcObject = stream;
            video.muted = true;
            await video.play();

            // Wait a moment for video to be ready
            await new Promise(resolve => setTimeout(resolve, 100));

            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(video, 0, 0);

            // Stop the stream immediately after capture
            stream.getTracks().forEach(track => track.stop());

            const imageData = canvas.toDataURL('image/jpeg', 0.8);
            const base64Data = imageData.replace(/^data:image\/jpeg;base64,/, '');

            this.sendScreenFrame(base64Data);
            console.log("📸 Single screenshot captured and sent");
            return true;
        } catch (err) {
            console.error("Failed to capture screenshot:", err);
            return false;
        }
    }
}

module.exports = GeminiLiveService;
