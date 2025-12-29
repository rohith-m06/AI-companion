const { ipcRenderer } = require('electron');
const GeminiLiveService = require('./services/GeminiLiveService');

let isGameMode = false;
const btnGameMode = document.getElementById('btn-game-mode');

if (btnGameMode) {
    btnGameMode.addEventListener('click', async () => {
        isGameMode = !isGameMode;
        if (isGameMode) {
            btnGameMode.style.background = '#4ade80'; // Green
            const msg = await ipcRenderer.invoke('start-game-agent', "Play the game on screen.");
            console.log(msg);
        } else {
            btnGameMode.style.background = '#cd5c5c'; // Red
            const msg = await ipcRenderer.invoke('stop-game-agent');
        }
    });

    // Fix: Ensure the button captures mouse events so it can be clicked
    btnGameMode.addEventListener('mouseenter', () => {
        ipcRenderer.send('set-ignore-mouse-events', false);
    });
    btnGameMode.addEventListener('mouseleave', () => {
        ipcRenderer.send('set-ignore-mouse-events', true, { forward: true });
    });
}

// ========== SCREEN SHARE BUTTON HANDLER ==========
const btnScreenShare = document.getElementById('btn-screen-share');
let isScreenSharing = false;

/**
 * Create a screen/window picker overlay
 */
async function showScreenPicker() {
    // Get available screen sources from main process
    const sources = await ipcRenderer.invoke('get-screen-sources');
    
    if (!sources || sources.length === 0) {
        showBubble("❌ No screens available to share");
        return null;
    }

    return new Promise((resolve) => {
        // Create overlay
        const overlay = document.createElement('div');
        overlay.id = 'screen-picker-overlay';
        overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.9);
            z-index: 100000;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            pointer-events: auto;
        `;

        // Enable mouse events on overlay
        overlay.addEventListener('mouseenter', () => {
            ipcRenderer.send('set-ignore-mouse-events', false);
        });

        // Title
        const title = document.createElement('h2');
        title.textContent = '📺 Select Screen or Window to Share';
        title.style.cssText = 'color: white; margin-bottom: 20px; font-family: sans-serif;';
        overlay.appendChild(title);

        // Subtitle
        const subtitle = document.createElement('p');
        subtitle.textContent = 'The AI will analyze this screen and answer your questions about it';
        subtitle.style.cssText = 'color: #9ca3af; margin-bottom: 30px; font-family: sans-serif;';
        overlay.appendChild(subtitle);

        // Sources container
        const container = document.createElement('div');
        container.style.cssText = `
            display: flex;
            flex-wrap: wrap;
            gap: 20px;
            max-width: 900px;
            max-height: 500px;
            overflow-y: auto;
            padding: 20px;
            justify-content: center;
        `;

        // Add source cards
        sources.forEach(source => {
            const card = document.createElement('div');
            card.style.cssText = `
                background: #1f2937;
                border: 3px solid #374151;
                border-radius: 12px;
                padding: 15px;
                cursor: pointer;
                transition: all 0.2s;
                text-align: center;
                width: 200px;
            `;
            card.onmouseenter = () => {
                card.style.borderColor = '#6366f1';
                card.style.transform = 'scale(1.02)';
            };
            card.onmouseleave = () => {
                card.style.borderColor = '#374151';
                card.style.transform = 'scale(1)';
            };

            const img = document.createElement('img');
            img.src = source.thumbnail;
            img.style.cssText = 'width: 180px; height: 100px; object-fit: contain; border-radius: 8px; background: #000;';

            const name = document.createElement('div');
            name.textContent = source.name.length > 25 ? source.name.substring(0, 25) + '...' : source.name;
            name.style.cssText = 'color: white; margin-top: 10px; font-size: 13px; font-family: sans-serif;';

            card.appendChild(img);
            card.appendChild(name);

            card.onclick = () => {
                document.body.removeChild(overlay);
                ipcRenderer.send('set-ignore-mouse-events', true, { forward: true });
                resolve(source);
            };

            container.appendChild(card);
        });

        overlay.appendChild(container);

        // Cancel button
        const cancelBtn = document.createElement('button');
        cancelBtn.textContent = '✖ Cancel';
        cancelBtn.style.cssText = `
            margin-top: 25px;
            padding: 12px 40px;
            background: #ef4444;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 15px;
            font-weight: bold;
        `;
        cancelBtn.onmouseenter = () => cancelBtn.style.background = '#dc2626';
        cancelBtn.onmouseleave = () => cancelBtn.style.background = '#ef4444';
        cancelBtn.onclick = () => {
            document.body.removeChild(overlay);
            ipcRenderer.send('set-ignore-mouse-events', true, { forward: true });
            resolve(null);
        };
        overlay.appendChild(cancelBtn);

        document.body.appendChild(overlay);
    });
}

if (btnScreenShare) {
    btnScreenShare.addEventListener('click', async () => {
        if (!liveService) {
            showBubble("❌ AI service not ready. Please wait...");
            return;
        }

        if (!isScreenSharing) {
            // Show screen picker
            const selectedSource = await showScreenPicker();
            
            if (!selectedSource) {
                return; // User cancelled
            }

            // Start screen sharing
            const success = await liveService.startScreenShare(selectedSource.id);
            
            if (success) {
                isScreenSharing = true;
                btnScreenShare.style.background = '#22c55e'; // Green when active
                btnScreenShare.innerHTML = '<i class="fas fa-stop"></i>';
                btnScreenShare.title = "Stop Screen Share";
                showBubble(`📺 Sharing: ${selectedSource.name}`);
                logToScreen(`📺 Screen sharing started: ${selectedSource.name}`);

                // Handle when screen share ends (e.g., user closed shared window)
                liveService.onScreenShareEnd = () => {
                    isScreenSharing = false;
                    btnScreenShare.style.background = '#6366f1';
                    btnScreenShare.innerHTML = '<i class="fas fa-desktop"></i>';
                    btnScreenShare.title = "Share Screen with AI";
                    showBubble("📺 Screen sharing ended");
                    logToScreen("📺 Screen sharing ended");
                };
            } else {
                showBubble("❌ Failed to start screen sharing");
                logToScreen("❌ Screen share failed");
            }
        } else {
            // Stop screen sharing
            liveService.stopScreenShare();
            isScreenSharing = false;
            btnScreenShare.style.background = '#6366f1';
            btnScreenShare.innerHTML = '<i class="fas fa-desktop"></i>';
            btnScreenShare.title = "Share Screen with AI";
            showBubble("📺 Screen sharing stopped");
            logToScreen("📺 Screen sharing stopped");
        }
    });

    // Mouse hover handling for the button
    btnScreenShare.addEventListener('mouseenter', () => {
        ipcRenderer.send('set-ignore-mouse-events', false);
    });
    btnScreenShare.addEventListener('mouseleave', () => {
        ipcRenderer.send('set-ignore-mouse-events', true, { forward: true });
    });
}

const { GoogleGenerativeAI } = require('@google/generative-ai');

// --- Configuration ---
const GEMINI_MODEL = "gemini-2.5-flash";
const ELEVEN_MODEL = "eleven_turbo_v2_5";
const MEOW_SOUNDS = ["meow1.mp3", "meow2.mp3", "meow3.mp3"];

// --- State ---
let isListening = false;
let mediaRecorder = null;
let audioChunks = [];
let voiceId = null;
let geminiKey = null;
let elevenKey = null;
let roamMode = 'FULL'; // FULL, BOTTOM, NONE
let isLiveMode = true; // Default to Live Mode
let liveService = null;
let speechRecognition = null;

// ========== USER SPEECH RECOGNITION FOR COMMANDS ==========
// Known apps mapping
const knownApps = {
    'notepad': 'notepad', 'calculator': 'calc', 'calc': 'calc',
    'whatsapp': 'whatsapp', 'chrome': 'chrome', 'google chrome': 'chrome',
    'firefox': 'firefox', 'edge': 'edge', 'microsoft edge': 'edge',
    'vscode': 'vscode', 'vs code': 'vscode', 'visual studio code': 'vscode',
    'code': 'vscode', 'terminal': 'terminal', 'cmd': 'terminal',
    'command prompt': 'terminal', 'powershell': 'powershell',
    'explorer': 'explorer', 'file explorer': 'explorer', 'files': 'explorer',
    'spotify': 'spotify', 'discord': 'discord', 'slack': 'slack',
    'teams': 'teams', 'outlook': 'outlook', 'word': 'word',
    'excel': 'excel', 'powerpoint': 'powerpoint', 'paint': 'paint',
    'settings': 'settings', 'task manager': 'taskmgr'
};

// Known websites
const knownWebsites = {
    'youtube': 'https://youtube.com', 'google': 'https://google.com',
    'facebook': 'https://facebook.com', 'twitter': 'https://twitter.com',
    'x': 'https://x.com', 'instagram': 'https://instagram.com',
    'reddit': 'https://reddit.com', 'github': 'https://github.com',
    'linkedin': 'https://linkedin.com', 'amazon': 'https://amazon.com',
    'netflix': 'https://netflix.com', 'twitch': 'https://twitch.tv',
    'wikipedia': 'https://wikipedia.org', 'chatgpt': 'https://chat.openai.com',
    'gmail': 'https://mail.google.com', 'drive': 'https://drive.google.com'
};

let lastCommandTime = 0;

function startUserSpeechRecognition() {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
        console.log("⚠️ Speech Recognition not supported");
        return;
    }
    
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    speechRecognition = new SpeechRecognition();
    speechRecognition.continuous = true;
    speechRecognition.interimResults = false;
    speechRecognition.lang = 'en-US';
    
    speechRecognition.onresult = (event) => {
        const last = event.results.length - 1;
        const transcript = event.results[last][0].transcript.toLowerCase().trim();
        console.log("🎤 User said:", transcript);
        
        // Debounce - prevent duplicate commands
        const now = Date.now();
        if (now - lastCommandTime < 2000) return;
        
        processUserCommand(transcript);
    };
    
    speechRecognition.onerror = (event) => {
        console.log("Speech recognition error:", event.error);
        // Restart on error (except for 'aborted')
        if (event.error !== 'aborted' && isListening) {
            setTimeout(() => {
                if (isListening && speechRecognition) {
                    try { speechRecognition.start(); } catch(e) {}
                }
            }, 1000);
        }
    };
    
    speechRecognition.onend = () => {
        // Restart if still listening
        if (isListening) {
            setTimeout(() => {
                if (isListening && speechRecognition) {
                    try { speechRecognition.start(); } catch(e) {}
                }
            }, 500);
        }
    };
    
    try {
        speechRecognition.start();
        console.log("🎤 User speech recognition started");
    } catch(e) {
        console.error("Failed to start speech recognition:", e);
    }
}

function stopUserSpeechRecognition() {
    if (speechRecognition) {
        try { speechRecognition.stop(); } catch(e) {}
        speechRecognition = null;
        console.log("🎤 User speech recognition stopped");
    }
}

async function processUserCommand(text) {
    const lowerText = text.toLowerCase();
    
    // --- CHECK FOR "OPEN" COMMANDS ---
    const openMatch = lowerText.match(/(?:open|launch|start)\s+(.+)/i);
    if (openMatch) {
        const target = openMatch[1].trim()
            .replace(/\s*(app|application|program|please|for me|now)$/gi, '')
            .trim();
        
        console.log("🎯 Open command detected, target:", target);
        
        // Check if it's a known website
        for (const [siteName, siteUrl] of Object.entries(knownWebsites)) {
            if (target.includes(siteName)) {
                console.log(`🌐 Opening website: ${siteName}`);
                logToScreen(`🌐 Opening: ${siteName}`);
                lastCommandTime = Date.now();
                try {
                    await ipcRenderer.invoke('perform-action', { type: 'open', url: siteUrl });
                } catch (err) { console.error("Failed:", err); }
                return;
            }
        }
        
        // Check if it's a known app
        for (const [appName, appCmd] of Object.entries(knownApps)) {
            if (target.includes(appName)) {
                console.log(`📱 Opening app: ${appName}`);
                logToScreen(`📱 Opening: ${appName}`);
                lastCommandTime = Date.now();
                try {
                    await ipcRenderer.invoke('perform-action', { type: 'app', app: appCmd });
                } catch (err) { console.error("Failed:", err); }
                return;
            }
        }
        
        // Try opening as generic app
        if (target.length > 1 && target.length < 30) {
            console.log(`🚀 Opening generic: ${target}`);
            logToScreen(`📱 Opening: ${target}`);
            lastCommandTime = Date.now();
            try {
                await ipcRenderer.invoke('perform-action', { type: 'app', app: target });
            } catch (err) { console.error("Failed:", err); }
            return;
        }
    }
    
    // --- CHECK FOR "SEARCH" COMMANDS ---
    const searchMatch = lowerText.match(/(?:search|search for|google|look up)\s+(.+)/i);
    if (searchMatch) {
        const query = searchMatch[1].trim()
            .replace(/\s*(please|for me|now|on google|on the internet)$/gi, '')
            .trim();
        
        if (query.length > 1) {
            console.log(`🔍 Searching: ${query}`);
            logToScreen(`🔍 Searching: ${query}`);
            lastCommandTime = Date.now();
            try {
                await ipcRenderer.invoke('perform-action', { type: 'search', query: query });
            } catch (err) { console.error("Failed:", err); }
            return;
        }
    }
    
    // --- CHECK FOR "GO TO" WEBSITE COMMANDS ---
    const gotoMatch = lowerText.match(/(?:go to|navigate to|visit)\s+(.+)/i);
    if (gotoMatch) {
        let site = gotoMatch[1].trim().replace(/\s*(please|now)$/gi, '').trim();
        
        // Check known websites
        for (const [siteName, siteUrl] of Object.entries(knownWebsites)) {
            if (site.includes(siteName)) {
                console.log(`🌐 Going to: ${siteName}`);
                logToScreen(`🌐 Opening: ${siteName}`);
                lastCommandTime = Date.now();
                try {
                    await ipcRenderer.invoke('perform-action', { type: 'open', url: siteUrl });
                } catch (err) { console.error("Failed:", err); }
                return;
            }
        }
        
        // Try as URL
        if (!site.includes(' ') || site.includes('.')) {
            if (!site.startsWith('http')) site = 'https://' + site;
            if (!site.includes('.')) site += '.com';
            console.log(`🌐 Opening URL: ${site}`);
            logToScreen(`🌐 Opening: ${site}`);
            lastCommandTime = Date.now();
            try {
                await ipcRenderer.invoke('perform-action', { type: 'open', url: site });
            } catch (err) { console.error("Failed:", err); }
        }
    }
}

// Helper to log to screen
function logToScreen(msg) {
    console.log(msg);
    const overlay = document.getElementById('debug-overlay');
    if (overlay) {
        overlay.style.display = 'block';
        const div = document.createElement('div');
        div.textContent = `> ${msg}`;
        div.style.background = "rgba(0,0,0,0.7)";
        div.style.marginBottom = "2px";
        div.style.padding = "2px 5px";
        div.style.borderRadius = "4px";
        overlay.prepend(div);

        // Auto-cleanup logging
        if (overlay.children.length > 10) overlay.lastElementChild.remove();
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    logToScreen('✨ Phase 3: Desktop Overlay Active');

    const micBtn = document.getElementById('btn-mic');
    const header = document.querySelector('header');

    // 1. Initialize Pixi Application
    try { initPixi(); } catch (e) { logToScreen("❌ Pixi Failed: " + e.message); }

    // 2. Load Keys
    try {
        geminiKey = await ipcRenderer.invoke('get-env', 'GEMINI_API_KEY');
        elevenKey = await ipcRenderer.invoke('get-env', 'ELEVENLABS_API_KEY');
        voiceId = await ipcRenderer.invoke('get-env', 'ELEVENLABS_VOICE_ID');
        logToScreen(`✅ Keys Loaded.`);

        // Initialize Live Service
        liveService = new GeminiLiveService(geminiKey);
        
        liveService.onAudioData = (pcm) => {
            if (actors.human) {
                actors.human.isTalking = true;
                actors.human.state = 'TALK';
                // Reset talking state after a brief delay if no more audio
                clearTimeout(window.talkTimeout);
                window.talkTimeout = setTimeout(() => {
                    actors.human.isTalking = false;
                    actors.human.state = 'IDLE';
                }, 500);
            }
        };
        
        // Don't show AI's internal thinking/instructions - native audio model 
        // returns thinking process, not actual speech text. Hide the bubble.
        liveService.onTextData = (text) => {
            // Just log for debugging, don't show in bubble
            console.log('AI (hidden):', text);
            
            // Detect action commands in AI's response and execute them
            detectAndExecuteAction(text);
        };
        
        liveService.onStatus = (status) => {
            logToScreen(`🌐 Live Status: ${status}`);
            // Show brief status in bubble
            if (status === "connected") {
                showBubble("🔗 Connected!");
                setTimeout(() => showBubble("🎤 Listening..."), 1000);
            } else if (status === "ready") {
                showBubble("🎤 Listening...");
            }
        };
        
        // Known apps mapping - clean names to actual commands
        const knownApps = {
            'notepad': 'notepad',
            'calculator': 'calc',
            'calc': 'calc',
            'whatsapp': 'whatsapp',
            'chrome': 'chrome',
            'google chrome': 'chrome',
            'firefox': 'firefox',
            'edge': 'edge',
            'microsoft edge': 'edge',
            'vscode': 'vscode',
            'vs code': 'vscode',
            'visual studio code': 'vscode',
            'code': 'vscode',
            'terminal': 'terminal',
            'cmd': 'terminal',
            'command prompt': 'terminal',
            'powershell': 'powershell',
            'explorer': 'explorer',
            'file explorer': 'explorer',
            'files': 'explorer',
            'spotify': 'spotify',
            'discord': 'discord',
            'slack': 'slack',
            'teams': 'teams',
            'outlook': 'outlook',
            'word': 'word',
            'excel': 'excel',
            'powerpoint': 'powerpoint',
            'paint': 'paint',
            'settings': 'settings',
            'task manager': 'taskmgr',
            'snipping tool': 'snippingtool'
        };
        
        // Known websites - direct URL mapping
        const knownWebsites = {
            'youtube': 'https://youtube.com',
            'google': 'https://google.com',
            'facebook': 'https://facebook.com',
            'twitter': 'https://twitter.com',
            'x': 'https://x.com',
            'instagram': 'https://instagram.com',
            'reddit': 'https://reddit.com',
            'github': 'https://github.com',
            'linkedin': 'https://linkedin.com',
            'amazon': 'https://amazon.com',
            'netflix': 'https://netflix.com',
            'spotify': 'https://open.spotify.com',
            'twitch': 'https://twitch.tv',
            'wikipedia': 'https://wikipedia.org',
            'stackoverflow': 'https://stackoverflow.com',
            'chatgpt': 'https://chat.openai.com',
            'gmail': 'https://mail.google.com',
            'drive': 'https://drive.google.com',
            'maps': 'https://maps.google.com'
        };
        
        // Track if action was already executed to prevent duplicates
        let lastActionTime = 0;
        let lastActionText = '';
        
        // Detect action keywords in AI's speech and execute them
        async function detectAndExecuteAction(text) {
            if (!text) return;
            
            // Debounce - prevent duplicate actions within 3 seconds
            const now = Date.now();
            if (now - lastActionTime < 3000 && text.includes(lastActionText)) {
                console.log("⏳ Skipping duplicate action");
                return;
            }
            
            const lowerText = text.toLowerCase();
            console.log("🔍 Checking for actions in:", lowerText);
            
            // Words to remove from app/site names
            const suffixWords = ['application', 'app', 'program', 'software', 'website', 'site', 'page', 'for you', 'now', 'right now'];
            
            // Clean extracted name by removing suffix words
            function cleanName(name) {
                let cleaned = name.toLowerCase().trim();
                for (const suffix of suffixWords) {
                    cleaned = cleaned.replace(new RegExp('\\s+' + suffix + '$', 'i'), '');
                    cleaned = cleaned.replace(new RegExp('^' + suffix + '\\s+', 'i'), '');
                }
                return cleaned.trim();
            }
            
            // --- CHECK FOR WEBSITES FIRST (YouTube, Google, etc.) ---
            for (const [siteName, siteUrl] of Object.entries(knownWebsites)) {
                // Check if the text mentions this website
                const sitePatterns = [
                    new RegExp(`(?:open|opening|go to|going to|navigate|navigating)\\s+(?:the\\s+)?${siteName}`, 'i'),
                    new RegExp(`${siteName}\\s+(?:website|site|page)?`, 'i'),
                    new RegExp(`(?:here'?s?|launching)\\s+${siteName}`, 'i')
                ];
                
                for (const pattern of sitePatterns) {
                    if (pattern.test(lowerText)) {
                        console.log(`🌐 Detected website: ${siteName} → ${siteUrl}`);
                        logToScreen(`🌐 Opening: ${siteName}`);
                        showBubble(`Opening ${siteName}...`);
                        
                        lastActionTime = now;
                        lastActionText = siteName;
                        
                        try {
                            await ipcRenderer.invoke('perform-action', { 
                                type: 'open', 
                                url: siteUrl 
                            });
                        } catch (err) {
                            console.error("Failed to open website:", err);
                        }
                        return;
                    }
                }
            }
            
            // --- CHECK FOR KNOWN APPS ---
            for (const [appName, appCmd] of Object.entries(knownApps)) {
                // Check if the text mentions this app
                const appPatterns = [
                    new RegExp(`(?:open|opening|launch|launching|start|starting)\\s+(?:the\\s+)?${appName}(?:\\s+(?:app|application))?`, 'i'),
                    new RegExp(`(?:here'?s?|launching)\\s+${appName}`, 'i'),
                    new RegExp(`${appName}\\s+(?:is\\s+)?(?:open|launch|start)`, 'i')
                ];
                
                for (const pattern of appPatterns) {
                    if (pattern.test(lowerText)) {
                        console.log(`📱 Detected app: ${appName} → ${appCmd}`);
                        logToScreen(`📱 Opening: ${appName}`);
                        showBubble(`Opening ${appName}...`);
                        
                        lastActionTime = now;
                        lastActionText = appName;
                        
                        try {
                            await ipcRenderer.invoke('perform-action', { 
                                type: 'app', 
                                app: appCmd 
                            });
                        } catch (err) {
                            console.error("Failed to open app:", err);
                        }
                        return;
                    }
                }
            }
            
            // --- GENERIC APP DETECTION (fallback) ---
            const openPatterns = [
                /(?:opening|open|launch|launching|starting|start)\s+(?:the\s+)?([a-zA-Z]+)/i,
                /(?:i'll|i will|let me)\s+open\s+(?:the\s+)?([a-zA-Z]+)/i
            ];
            
            for (const pattern of openPatterns) {
                const match = lowerText.match(pattern);
                if (match) {
                    let appName = cleanName(match[1]);
                    
                    // Skip common non-app words
                    const skipWords = ['it', 'that', 'this', 'up', 'the', 'a', 'an', 'now', 'for', 'you', 'your', 'my', 'some', 'one'];
                    if (skipWords.includes(appName) || appName.length < 2) continue;
                    
                    console.log(`🚀 Generic app detected: ${appName}`);
                    logToScreen(`📱 Opening: ${appName}`);
                    showBubble(`Opening ${appName}...`);
                    
                    lastActionTime = now;
                    lastActionText = appName;
                    
                    try {
                        await ipcRenderer.invoke('perform-action', { 
                            type: 'app', 
                            app: appName 
                        });
                    } catch (err) {
                        console.error("Failed to open app:", err);
                    }
                    return;
                }
            }
            
            // --- WEB SEARCH DETECTION ---
            const searchPatterns = [
                /(?:searching|search|looking up|googling|let me search)\s+(?:for\s+)?["']?(.+?)["']?(?:\s+for you|\s+now|\s+on|\.|$)/i,
                /(?:i'll|let me)\s+(?:google|search|look up)\s+["']?(.+?)["']?/i,
                /(?:here are|showing)\s+(?:the\s+)?(?:results|search)\s+(?:for\s+)?["']?(.+?)["']?/i
            ];
            
            for (const pattern of searchPatterns) {
                const match = lowerText.match(pattern);
                if (match) {
                    let query = match[1].trim();
                    // Clean up the query
                    query = query.replace(/\s+(for you|now|please|right now)$/i, '').trim();
                    
                    if (query.length > 2 && query.length < 100) {
                        console.log(`🔍 Detected search: ${query}`);
                        logToScreen(`🔍 Searching: ${query}`);
                        showBubble(`Searching: ${query}`);
                        
                        lastActionTime = now;
                        lastActionText = query;
                        
                        try {
                            await ipcRenderer.invoke('perform-action', { 
                                type: 'search', 
                                query: query 
                            });
                        } catch (err) {
                            console.error("Failed to search:", err);
                        }
                        return;
                    }
                }
            }
        }

        // Handle tool/function calls from Gemini Live (kept for compatibility)
        liveService.onToolCall = async (toolCall) => {
            console.log("🔧 Raw toolCall received:", JSON.stringify(toolCall, null, 2));
            
            if (!toolCall) {
                console.error("❌ toolCall is undefined or null");
                return;
            }
            
            const functionName = toolCall.name;
            const args = toolCall.args || {};
            
            if (!functionName) {
                console.error("❌ Function name is undefined. ToolCall:", toolCall);
                logToScreen(`❌ Tool: undefined`);
                return;
            }
            
            logToScreen(`🛠️ Tool: ${functionName}`);
            console.log("Tool Call Args:", args);
            
            let result = "Done";
            
            try {
                switch (functionName) {
                    case "open_application":
                        const appName = args.app_name || args.appName || args.application;
                        if (!appName) {
                            console.error("❌ App name not found in args:", args);
                            result = "Error: No app name provided";
                            break;
                        }
                        logToScreen(`📱 Opening: ${appName}`);
                        showBubble(`Opening ${appName}...`);
                        result = await ipcRenderer.invoke('perform-action', { 
                            type: 'app', 
                            app: appName 
                        });
                        break;
                        
                    case "search_browser":
                        const query = args.query;
                        logToScreen(`🔍 Searching: ${query}`);
                        showBubble(`Searching: ${query}`);
                        result = await ipcRenderer.invoke('perform-action', { 
                            type: 'search', 
                            query: query 
                        });
                        break;
                        
                    case "open_website":
                        let url = args.url;
                        // Add https if not present
                        if (!url.startsWith('http')) {
                            url = 'https://' + url;
                        }
                        logToScreen(`🌐 Opening: ${url}`);
                        showBubble(`Opening ${url}`);
                        result = await ipcRenderer.invoke('perform-action', { 
                            type: 'open', 
                            url: url 
                        });
                        break;
                        
                    case "type_text":
                        const text = args.text;
                        logToScreen(`⌨️ Typing: ${text}`);
                        result = await ipcRenderer.invoke('perform-action', { 
                            type: 'type', 
                            text: text 
                        });
                        break;
                        
                    case "press_key":
                        const key = args.key;
                        logToScreen(`🔘 Pressing: ${key}`);
                        result = await ipcRenderer.invoke('perform-action', { 
                            type: 'pressKey', 
                            key: key 
                        });
                        break;
                        
                    case "run_command":
                        const command = args.command;
                        logToScreen(`💻 Running: ${command}`);
                        result = await ipcRenderer.invoke('perform-action', { 
                            type: 'shell', 
                            command: command 
                        });
                        break;
                        
                    default:
                        result = `Unknown function: ${functionName}`;
                        logToScreen(`❓ Unknown: ${functionName}`);
                }
            } catch (error) {
                result = `Error: ${error.message}`;
                logToScreen(`❌ Error: ${error.message}`);
            }
            
            // Send result back to AI
            liveService.sendFunctionResponse(functionName, result);
        };

    } catch (e) {
        logToScreen("❌ Key Load Failed: " + e.message);
    }

    // 3. Setup Voice
    await setupAudioRecording();

    // 4. Setup Controls & Interactivity
    if (micBtn) {
        micBtn.addEventListener('click', () => toggleListening());
        // Hover: Capture Mouse
        micBtn.addEventListener('mouseenter', () => setIgnoreMouseEvents(false));
        micBtn.addEventListener('mouseleave', () => setIgnoreMouseEvents(true));

        // Add LIVE/CLASSIC Toggle Button
        const liveToggleBtn = document.createElement('button');
        liveToggleBtn.textContent = "LIVE: ON";
        liveToggleBtn.style.padding = "5px 10px";
        liveToggleBtn.style.marginLeft = "10px";
        liveToggleBtn.style.fontSize = "12px";
        liveToggleBtn.style.cursor = "pointer";
        liveToggleBtn.style.background = "rgba(74, 222, 128, 0.5)"; // Greenish for Live
        liveToggleBtn.style.color = "white";
        liveToggleBtn.style.border = "1px solid #4ade80";
        liveToggleBtn.style.borderRadius = "5px";

        liveToggleBtn.addEventListener('click', () => {
            isLiveMode = !isLiveMode;
            if (isLiveMode) {
                liveToggleBtn.textContent = "LIVE: ON";
                liveToggleBtn.style.background = "rgba(74, 222, 128, 0.5)";
                liveToggleBtn.style.border = "1px solid #4ade80";
                showBubble("Switched to Live Mode 🌐");
            } else {
                liveToggleBtn.textContent = "LIVE: OFF";
                liveToggleBtn.style.background = "rgba(0,0,0,0.5)";
                liveToggleBtn.style.border = "1px solid #666";
                showBubble("Switched to Classic Mode 🎙️");
            }
        });

        liveToggleBtn.addEventListener('mouseenter', () => setIgnoreMouseEvents(false));
        liveToggleBtn.addEventListener('mouseleave', () => setIgnoreMouseEvents(true));
        // Add ROAM MODE Button
        const roamBtn = document.createElement('button');
        roamBtn.textContent = "MODE: FULL";
        roamBtn.style.padding = "5px 10px";
        roamBtn.style.marginLeft = "10px";
        roamBtn.style.fontSize = "12px";
        roamBtn.style.cursor = "pointer";
        roamBtn.style.background = "rgba(0,0,0,0.5)";
        roamBtn.style.color = "white";
        roamBtn.style.border = "1px solid rgba(255,255,255,0.3)";
        roamBtn.style.borderRadius = "5px";
        roamBtn.addEventListener('click', () => {
            cycleRoamMode(roamBtn);
        });
        roamBtn.addEventListener('mouseenter', () => setIgnoreMouseEvents(false));
        roamBtn.addEventListener('mouseleave', () => setIgnoreMouseEvents(true));
        micBtn.parentNode.appendChild(liveToggleBtn);
        micBtn.parentNode.appendChild(roamBtn);
    }
    micBtn.parentNode.appendChild(roamBtn);

    if (header) {
        header.addEventListener('mouseenter', () => setIgnoreMouseEvents(false));
        header.addEventListener('mouseleave', () => setIgnoreMouseEvents(true));
        // Add Context Menu for Roam Mode (Right Click Header)
        header.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            cycleRoamMode();
        });
    }

    // Default: Ignore mouse (Pass-through)
    setIgnoreMouseEvents(true);

    // [NEW] Listen for Agent Logs
    ipcRenderer.on('agent-log', (event, msg) => {
        logToScreen("🤖 " + msg);
    });
});

function cycleRoamMode(btn = null) {
    if (roamMode === 'FULL') { roamMode = 'BOTTOM'; showBubble("Mode: Bottom Only ⬇️"); if (btn) btn.textContent = "MODE: BTM"; }
    else if (roamMode === 'BOTTOM') { roamMode = 'NONE'; showBubble("Mode: Hidden 👻"); if (btn) btn.textContent = "MODE: OFF"; }
    else { roamMode = 'FULL'; showBubble("Mode: Full Screen 🌍"); if (btn) btn.textContent = "MODE: FULL"; }

    // Apply immediate visibility fix
    const catEl = document.getElementById('character');
    const humEl = document.getElementById('human-actor');

    // Teleport to valid positions to prevent 'getting stuck'
    if (roamMode === 'BOTTOM') {
        const floor = window.innerHeight - 50;
        if (actors.cat) actors.cat.y = floor;
        if (actors.human) actors.human.y = floor;
    }

    if (roamMode === 'NONE') {
        if (catEl) catEl.style.display = 'none';
        if (humEl) humEl.style.display = 'none';
    } else {
        if (catEl) catEl.style.display = 'block';
        if (humEl) humEl.style.display = 'block';
    }
}

// --- Window Transparency Logic ---
function setIgnoreMouseEvents(ignore) {
    if (ignore) {
        ipcRenderer.send('set-ignore-mouse-events', true, { forward: true });
    } else {
        ipcRenderer.send('set-ignore-mouse-events', false);
    }
}

// --- Character Engine (Human & Cat) ---

let charContainer;
let charCanvas;
let charCtx;
let lastTime = 0;
let catSpriteSheet;
let humanSpriteSheet;

// Actors State
let actors = {
    cat: {
        x: window.innerWidth / 2 + 50,
        y: window.innerHeight / 2,
        vx: 0, vy: 0,
        targetX: window.innerWidth / 2,
        targetY: window.innerHeight / 2,
        state: 'IDLE',
        frame: 0, timer: 0, facingRight: true, idleTime: 0, scale: 1.5,
        sleepTime: 0, sleepDuration: 10000,
        decisionTimer: 0 // [NEW] Stability Timer
    },
    human: {
        x: window.innerWidth / 2 - 50,
        y: window.innerHeight / 2,
        vx: 0, vy: 0,
        targetX: window.innerWidth / 2,
        targetY: window.innerHeight / 2,
        state: 'IDLE',
        frame: 0, timer: 0, facingRight: true,
        scale: 2.5, isTalking: false,
        lastFaceChange: 0,
        decisionTimer: 0 // [NEW] Stability Timer
    }
};

// Global Timers
let thoughtTimer = 0;
let nextThoughtTime = 2000;
let meowTimer = 0;
let nextMeowTime = 5000;
let humanTextTimer = 0;
let activeHumanThought = null;
let floatingEmojis = []; // Track active emojis for following

function initPixi() {
    charContainer = document.getElementById('character');
    charCanvas = document.getElementById('sprite-canvas');
    if (!charContainer || !charCanvas) return;

    charCtx = charCanvas.getContext('2d');
    generatePixelSprites();
    setupInteraction();

    lastTime = performance.now();
    requestAnimationFrame(gameLoop);
    logToScreen("🧑‍🤝‍🐈 Duo Loaded: Kitty & Owner");
}

function setupInteraction() {
    let isDragging = false;
    let dragOffsetX = 0, dragOffsetY = 0, lastDragSound = 0;

    charContainer.addEventListener('mousedown', (e) => {
        const dx = e.clientX - actors.cat.x;
        const dy = e.clientY - actors.cat.y;
        if (Math.abs(dx) < 60 && Math.abs(dy) < 60) {
            isDragging = true;
            dragOffsetX = e.clientX - actors.cat.x;
            dragOffsetY = e.clientY - actors.cat.y;
            actors.cat.state = 'DRAGGED';
            playDragSound();
        }
    });

    window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        actors.cat.x = e.clientX - dragOffsetX;
        actors.cat.y = e.clientY - dragOffsetY;
        if (Date.now() - lastDragSound > 600) { playDragSound(); lastDragSound = Date.now(); }
    });

    window.addEventListener('mouseup', () => {
        if (isDragging) { isDragging = false; actors.cat.state = 'IDLE'; actors.cat.vy = 5; }
    });

    charContainer.addEventListener('mouseenter', () => setIgnoreMouseEvents(false));
    charContainer.addEventListener('mouseleave', () => { if (!isDragging) setIgnoreMouseEvents(true); });
}

function generatePixelSprites() {
    const rect = (ctx, x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };

    // CAT
    const cs = document.createElement('canvas'); cs.width = 128; cs.height = 160;
    const ctxC = cs.getContext('2d');
    // Row 0: IDLE
    for (let f = 0; f < 4; f++) {
        let ox = f * 32; rect(ctxC, ox + 10, 14, 12, 12, '#ecf0f1'); rect(ctxC, ox + 9, 8, 14, 10, '#ecf0f1'); rect(ctxC, ox + 9, 5, 3, 3, '#bdc3c7'); rect(ctxC, ox + 19, 5, 3, 3, '#bdc3c7');
        if (f !== 3) { rect(ctxC, ox + 11, 11, 2, 2, '#2c3e50'); rect(ctxC, ox + 18, 11, 2, 2, '#2c3e50'); } else { rect(ctxC, ox + 11, 12, 2, 1, '#2c3e50'); rect(ctxC, ox + 18, 12, 2, 1, '#2c3e50'); }
        let tx = (f % 2) * 2; rect(ctxC, ox + 22, 20, 2 + tx, 3, '#95a5a6');
    }
    // Row 1: WALK
    for (let f = 0; f < 4; f++) {
        let ox = f * 32; let oy = 32; let bob = (f % 2 === 0) ? -1 : 0; rect(ctxC, ox + 8, oy + 16 + bob, 16, 9, '#ecf0f1'); rect(ctxC, ox + 20, oy + 10 + bob, 10, 8, '#ecf0f1');
        rect(ctxC, ox + 21, oy + 7 + bob, 2, 3, '#bdc3c7'); rect(ctxC, ox + 27, oy + 7 + bob, 2, 3, '#bdc3c7'); let l1 = (f === 0 || f === 3) ? 3 : 0; rect(ctxC, ox + 10 + l1, oy + 25 + bob, 3, 4, '#bdc3c7'); rect(ctxC, ox + 18 - l1, oy + 25 + bob, 3, 4, '#bdc3c7');
    }
    // Row 2: SLEEP
    for (let f = 0; f < 4; f++) { let ox = f * 32; let oy = 64; rect(ctxC, ox + 8, oy + 18, 16, 10, '#ecf0f1'); rect(ctxC, ox + 10, oy + 16, 12, 4, '#bdc3c7'); if (f % 2 === 0) { ctxC.fillStyle = '#3498db'; ctxC.fillText("z", ox + 24, oy + 10); } }
    // Row 3: SURPRISE
    for (let f = 0; f < 4; f++) { let ox = f * 32; let oy = 96; rect(ctxC, ox + 10, oy + 10, 12, 18, '#ecf0f1'); rect(ctxC, ox + 11, oy + 12, 3, 3, '#2c3e50'); rect(ctxC, ox + 17, oy + 12, 3, 3, '#2c3e50'); rect(ctxC, ox + 14, oy + 6, 2, 4, '#bdc3c7'); }
    // Row 4: DRAGGED
    for (let f = 0; f < 4; f++) {
        let ox = f * 32; let oy = 128; rect(ctxC, ox + 10, oy + 10, 12, 16, '#ecf0f1'); rect(ctxC, ox + 9, oy + 4, 14, 10, '#ecf0f1'); rect(ctxC, ox + 11, oy + 7, 2, 2, '#2c3e50'); rect(ctxC, ox + 18, oy + 7, 2, 2, '#2c3e50');
        rect(ctxC, ox + 6, oy + 12, 4, 8, '#bdc3c7'); rect(ctxC, ox + 22, oy + 12, 4, 8, '#bdc3c7'); let k = (f % 2 === 0) ? -2 : 2; rect(ctxC, ox + 10, oy + 26 + k, 3, 5, '#bdc3c7'); rect(ctxC, ox + 19, oy + 26 - k, 3, 5, '#bdc3c7');
    }
    catSpriteSheet = cs;

    // HUMAN
    const hs = document.createElement('canvas'); hs.width = 128; hs.height = 128;
    const ctxH = hs.getContext('2d');
    // Row 0: IDLE
    for (let f = 0; f < 4; f++) {
        let ox = f * 32; rect(ctxH, ox + 12, 6, 8, 8, '#ffccaa'); rect(ctxH, ox + 12, 4, 8, 3, '#6d4c41'); if (f !== 3) { rect(ctxH, ox + 14, 9, 1, 1, '#000'); rect(ctxH, ox + 17, 9, 1, 1, '#000'); }
        rect(ctxH, ox + 11, 14, 10, 10, '#3498db'); rect(ctxH, ox + 9, 14, 2, 8, '#ffccaa'); rect(ctxH, ox + 21, 14, 2, 8, '#ffccaa'); rect(ctxH, ox + 11, 24, 4, 8, '#2c3e50'); rect(ctxH, ox + 17, 24, 4, 8, '#2c3e50');
    }
    // Row 1: WALK/RUN (SIDE)
    for (let f = 0; f < 4; f++) {
        let ox = f * 32; let oy = 32; let bob = (f % 2 !== 0) ? -2 : 0;
        rect(ctxH, ox + 12, oy + 6 + bob, 8, 8, '#ffccaa'); rect(ctxH, ox + 12, oy + 4 + bob, 8, 3, '#6d4c41');
        rect(ctxH, ox + 18, oy + 8 + bob, 2, 2, '#000'); rect(ctxH, ox + 13, oy + 14 + bob, 6, 10, '#3498db');
        if (f === 1) { rect(ctxH, ox + 16, oy + 16 + bob, 4, 3, '#ffccaa'); }
        else if (f === 3) { rect(ctxH, ox + 10, oy + 16 + bob, 4, 3, '#ffccaa'); }
        else { rect(ctxH, ox + 15, oy + 14 + bob, 2, 8, '#ffccaa'); }
        if (f === 0 || f === 2) { rect(ctxH, ox + 14, oy + 24 + bob, 4, 8, '#2c3e50'); }
        else if (f === 1) { rect(ctxH, ox + 10, oy + 24 + bob, 3, 6, '#2c3e50'); rect(ctxH, ox + 19, oy + 24 + bob, 3, 6, '#2c3e50'); }
        else if (f === 3) { rect(ctxH, ox + 12, oy + 24 + bob, 3, 6, '#2c3e50'); rect(ctxH, ox + 17, oy + 24 + bob, 3, 6, '#2c3e50'); }
    }
    // Row 2: TALK
    for (let f = 0; f < 4; f++) {
        let ox = f * 32; let oy = 64; rect(ctxH, ox + 12, oy + 6, 8, 8, '#ffccaa'); rect(ctxH, ox + 12, oy + 4, 8, 3, '#6d4c41'); rect(ctxH, ox + 11, oy + 14, 10, 10, '#3498db'); rect(ctxH, ox + 11, oy + 24, 4, 8, '#2c3e50'); rect(ctxH, ox + 17, oy + 24, 4, 8, '#2c3e50');
        if (f % 2 === 0) rect(ctxH, ox + 15, oy + 12, 2, 1, '#d35400'); else rect(ctxH, ox + 15, oy + 11, 2, 3, '#a04000'); if (f === 1 || f === 2) rect(ctxH, ox + 21, oy + 10, 4, 4, '#ffccaa');
    }
    humanSpriteSheet = hs;
}

function gameLoop(timestamp) {
    const dt = timestamp - lastTime;
    lastTime = timestamp;
    if (roamMode !== 'NONE') {
        updateCat(dt);
        updateHuman(dt);
        // Clean and update emojis
        updateFloatingEmojis(dt);

        charCtx.clearRect(0, 0, 128, 128);
        drawActorOnCtx(charCtx, actors.cat, catSpriteSheet);
        const catEl = document.getElementById('character');
        if (catEl) { catEl.style.left = actors.cat.x + 'px'; catEl.style.top = actors.cat.y + 'px'; }
        updateBubblePosition();
    }
    requestAnimationFrame(gameLoop);
}

function updateCat(dt) {
    let pet = actors.cat;
    // Roam Mode Constraints
    let minY = 0; let maxY = window.innerHeight;
    let fixedY = null;
    if (roamMode === 'BOTTOM') {
        fixedY = window.innerHeight - 50; // Extreme Bottom Floor (Lowered another 30px)
        minY = fixedY;
    }

    if (pet.state === 'IDLE') {
        pet.idleTime += dt;
        pet.decisionTimer += dt; // [NEW] Accumulate time

        // [FIX] Stability: Only make decisions every 2-4 seconds
        if (pet.decisionTimer > 3000) {
            pet.decisionTimer = 0; // Reset
            let r = Math.random();
            if (r < 0.3) { // 30% chance to sleep
                pet.state = 'SLEEP';
                pet.sleepTime = 0;
                pet.sleepDuration = 5000 + Math.random() * 5000;
            }
            else if (r < 0.6) startZoomies(pet, minY); // 30% Zoomies
            else pickRandomTarget(pet, minY); // 40% Walk
        }

        meowTimer += dt;
        if (meowTimer > nextMeowTime) { meowTimer = 0; nextMeowTime = 8000 + Math.random() * 10000; playRealMeow(); }
    } else if (pet.state === 'SLEEP') {
        pet.sleepTime += dt;
        if (Math.random() < 0.02) spawnFloatingEmoji("zzz", pet.x + 10, pet.y - 20, "24px", "#3498db");
        if (pet.sleepTime > pet.sleepDuration) {
            pet.state = 'SURPRISE';
            // In Bottom Mode, NO upward jump (vy) to keep linear
            if (roamMode !== 'BOTTOM') pet.vy = -3;
            playRealMeow();
            setTimeout(() => pickRandomTarget(pet, minY), 1000);
        }
    } else if (pet.state === 'WALK' || pet.state === 'RUN') {
        pet.idleTime = 0;
        const dx = pet.targetX - pet.x; const dy = pet.targetY - pet.y; const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 20) { pet.state = 'IDLE'; }
        else {
            let speed = (pet.state === 'RUN') ? 8 : 3;
            pet.vx = (dx / dist) * speed; pet.vy = (dy / dist) * speed;
            pet.x += pet.vx; pet.y += pet.vy; pet.facingRight = pet.vx > 0;
            if (pet.state === 'RUN' && Math.random() < 0.05) pickRandomTarget(pet, minY);
        }
    } else if (pet.state === 'DRAGGED') { pet.idleTime = 0; }

    // Bounds / Physics
    if (pet.state === 'SURPRISE') {
        if (roamMode !== 'BOTTOM') { pet.vy += 0.2; pet.y += pet.vy; }
    }

    // Force Floor in Bottom Mode
    if (roamMode === 'BOTTOM') {
        // Linear interpolation to floor if not there
        if (Math.abs(pet.y - fixedY) > 5) pet.y += (fixedY - pet.y) * 0.1;
        else pet.y = fixedY;
    } else {
        if (pet.y < minY) pet.y += 5; if (pet.y > maxY - 50) pet.y = maxY - 50;
    }
    if (pet.x < 0) pet.x = 0; if (pet.x > window.innerWidth - 50) pet.x = window.innerWidth - 50;

    pet.timer += dt;
    let speed = (pet.state === 'SLEEP') ? 500 : (pet.state === 'RUN' ? 30 : (pet.state === 'WALK' ? 80 : 200));
    if (pet.timer > speed) { pet.timer = 0; pet.frame = (pet.frame + 1) % 4; }

    // Thoughts
    if (pet.state !== 'SLEEP') {
        thoughtTimer += dt;
        if (thoughtTimer > nextThoughtTime) { thoughtTimer = 0; nextThoughtTime = 4000 + Math.random() * 4000; showRandomCuteThought(); }
    }
}

function updateHuman(dt) {
    let hum = actors.human;
    let cat = actors.cat;

    let floorY = null;
    if (roamMode === 'BOTTOM') floorY = window.innerHeight - 130;

    // 1. Chase logic
    let dist = Math.sqrt(Math.pow(cat.x - hum.x, 2) + Math.pow(cat.y - hum.y, 2));

    // [FIX] SYNC: If cat is running, Human should react IMMEDIATELY
    // Bypass the "decision timer" completely for Chase Logic
    if (cat.state === 'RUN') {
        hum.state = 'CHASE';
        let angle = Math.atan2(cat.y - hum.y, cat.x - hum.x);
        hum.x += Math.cos(angle) * 5;

        // Locked Y in Bottom Mode
        if (roamMode === 'BOTTOM') {
            // No vertical movement
        } else {
            hum.y += Math.sin(angle) * 5;
        }

        let cosA = Math.cos(angle);
        // STABILIZER: Strict Turn Locking
        // 1. Must be moving fast enough to justify turn
        // 2. Must exceed hysteresis timer
        // 3. Must not be "on top" of target
        if (dist > 60 && Date.now() - hum.lastFaceChange > 1500) {
            if (cosA > 0.6 && !hum.facingRight) { hum.facingRight = true; hum.lastFaceChange = Date.now(); }
            else if (cosA < -0.6 && hum.facingRight) { hum.facingRight = false; hum.lastFaceChange = Date.now(); }
        }

        humanTextTimer += dt;
        if (humanTextTimer > 3000) {
            humanTextTimer = 0;
            const shouts = ["Stop!", "Wait!", "Food!", "Hey!!", "Zoomies!"];
            showHumanThought(shouts[Math.floor(Math.random() * shouts.length)]);
        }
    } else if (dist > 200) {
        hum.state = 'WALK';
        let angle = Math.atan2(cat.y - hum.y, cat.x - hum.x);
        hum.x += Math.cos(angle) * 2;
        if (roamMode !== 'BOTTOM') hum.y += Math.sin(angle) * 2;

        let cosA = Math.cos(angle);
        if (Date.now() - hum.lastFaceChange > 1500) {
            if (cosA > 0.6 && !hum.facingRight) { hum.facingRight = true; hum.lastFaceChange = Date.now(); }
            else if (cosA < -0.6 && hum.facingRight) { hum.facingRight = false; hum.lastFaceChange = Date.now(); }
        }
    } else {
        // [FIX] Human Stability: Use decision timer
        hum.decisionTimer += dt;

        // [FIX] FREQUENCY: Decreased decision timer to 2.5s (was 4s) so he acts more often
        if (hum.decisionTimer > 2500) {
            hum.decisionTimer = 0;
            if (Math.random() < 0.4) {
                hum.state = 'WALK';
                hum.targetX = hum.x + (Math.random() * 200 - 100);
                if (roamMode === 'BOTTOM') hum.targetY = floorY;
                else hum.targetY = hum.y + (Math.random() * 100 - 50);
            } else {
                hum.state = hum.isTalking ? 'TALK' : 'IDLE';
                // [FIX] FREQUENCY: Increased chance to 40% (was 20%)
                if (Math.random() < 0.4) {
                    const musings = ["Hmm...", "Where is Kitty?", "Kitty?", "Work time."];
                    showHumanThought(musings[Math.floor(Math.random() * musings.length)]);
                }
            }
        }
    }

    // [FIX] FREQUENCY: Decoupled thought logic from state machine
    // Matches Cat logic. Runs independently of walking/idle.
    // Except when talking or chasing (distracting states)
    if (hum.state !== 'TALK' && hum.state !== 'CHASE') {
        // [FIX] Check if message bubble is visible (during talk or just after)
        // accessing DOM in loop is slightly expensive but fine for single element
        const bubble = document.getElementById('speech-bubble');
        if (bubble && bubble.style.display !== 'none') {
            // Skip thinking if message box is visible
            // Do nothing
        } else {
            // Add property if missing
            if (typeof hum.thoughtTimer === 'undefined') { hum.thoughtTimer = 0; hum.nextThoughtTime = 4000; }

            hum.thoughtTimer += dt;
            if (hum.thoughtTimer > hum.nextThoughtTime) {
                hum.thoughtTimer = 0;
                // [FIX] User requested "delay a bit a min of 4 sec gap"
                hum.nextThoughtTime = 4000 + Math.random() * 4000; // 4s - 8s gap
                if (Math.random() < 0.6) { // 60% chance to actually think
                    const musings = ["Hmm...", "Where is Kitty?", "Kitty?", "Work time.", "Need coffee.", "What was that?"];
                    showHumanThought(musings[Math.floor(Math.random() * musings.length)]);
                }
            }
        }
    }

    // Bounds / Roam
    let minY = 0; let maxY = window.innerHeight;

    if (roamMode === 'BOTTOM') {
        // Force Floor
        if (Math.abs(hum.y - floorY) > 5) hum.y += (floorY - hum.y) * 0.1;
        else hum.y = floorY;
    } else {
        if (hum.y < minY) hum.y += 5; if (hum.y > maxY - 50) hum.y = maxY - 50;
    }

    if (hum.x < 0) hum.x = 0; if (hum.x > window.innerWidth - 50) hum.x = window.innerWidth - 50;

    // DOM Update
    let el = document.getElementById('human-actor');
    if (!el) {
        el = document.createElement('div'); el.id = 'human-actor';
        el.style.position = 'absolute'; el.style.width = '128px'; el.style.height = '128px';
        el.style.pointerEvents = 'auto'; el.style.zIndex = '45';
        const c = document.createElement('canvas'); c.width = 128; c.height = 128; el.appendChild(c);
        document.body.appendChild(el);
        el.addEventListener('mouseenter', () => setIgnoreMouseEvents(false));
        el.addEventListener('mouseleave', () => setIgnoreMouseEvents(true));
        // CLICK INTERACTION
        el.addEventListener('click', () => {
            speak("Hi there! Here's my playful kitty!");
            hum.isTalking = true; setTimeout(() => hum.isTalking = false, 3000);
        });

        el.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            cycleRoamMode();
        });
    }
    el.style.left = hum.x + 'px'; el.style.top = hum.y + 'px';

    const ctx = el.querySelector('canvas').getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    drawActorOnCtx(ctx, hum, humanSpriteSheet);

    hum.timer += dt;
    let speed = (hum.state === 'CHASE') ? 60 : 150;
    if (hum.timer > speed) { hum.timer = 0; hum.frame = (hum.frame + 1) % 4; }
}

function startZoomies(p, minY = 0) {
    p.state = 'RUN';
    p.targetX = Math.random() * window.innerWidth;

    if (roamMode === 'BOTTOM') {
        p.targetY = window.innerHeight - 50; // Fixed Floor (Cat)
    } else {
        p.targetY = minY + Math.random() * (window.innerHeight - minY);
    }
}

function drawActorOnCtx(ctx, actor, sheet) {
    if (!sheet) return;
    ctx.save();
    ctx.translate(64, 64);
    // Corrected Flipping: Positive Scale = Right (Default), Negative = Left
    ctx.scale(actor.facingRight ? actor.scale : -actor.scale, actor.scale);
    let row = 0;
    if (actor.state === 'WALK' || actor.state === 'RUN' || actor.state === 'CHASE') row = 1;
    if (actor.state === 'SLEEP' || actor.state === 'TALK') row = 2;
    if (actor.state === 'SURPRISE') row = 3;
    if (actor.state === 'DRAGGED') row = 4;
    ctx.drawImage(sheet, actor.frame * 32, row * 32, 32, 32, -16, -16, 32, 32);
    ctx.restore();
}

function pickRandomTarget(p, minY = 0) {
    p.targetX = Math.random() * window.innerWidth;

    if (roamMode === 'BOTTOM') {
        p.targetY = window.innerHeight - 50;  // Fixed Floor (Cat)
    } else {
        p.targetY = minY + Math.random() * (window.innerHeight - minY);
    }

    if (p.targetX < 20) p.targetX = 20; if (p.targetX > window.innerWidth - 50) p.targetX = window.innerWidth - 50;
    if (p.targetY < 20) p.targetY = 20; if (p.targetY > window.innerHeight - 50) p.targetY = window.innerHeight - 50;
    p.state = 'WALK';
}

// Single Bubble Logic
function showHumanThought(text) {
    if (activeHumanThought) activeHumanThought.remove();
    // Offset closer to head: y - 10 (Directly above sprite top)
    // Locked tracking
    // [FIX] User requested "reduce the size of the tex tof the human's text"
    // Reducing from 14px to 12px (Aggressive Small)
    activeHumanThought = spawnFloatingEmoji(text, actors.human.x, actors.human.y, "12px", "#FFF", actors.human);
}

function spawnFloatingEmoji(text, x, y, size = "24px", color = "#FFF", attachTo = null) {
    const h = document.createElement('div');
    h.textContent = text;
    h.style.position = "absolute";
    h.style.left = x + "px";
    h.style.top = y + "px";
    h.style.fontSize = size; h.style.color = color; h.style.pointerEvents = "none";
    h.style.zIndex = "9999"; h.style.fontWeight = "bold";
    h.style.textShadow = "-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000";
    h.style.fontFamily = "Arial, sans-serif";
    h.style.transition = "opacity 0.5s"; // Only fade opacity
    document.body.appendChild(h);

    // Add to tracking array
    const bubble = {
        el: h,
        life: 2000,
        offsetY: 0,
        attachActor: attachTo,
        baseX: 0, // Relative offset if attached
        baseY: -50
    };

    if (attachTo) {
        // Calculate initial relative offset
        bubble.baseX = 20; // Slightly right of center

        // [FIX] User requested "8px" (much lower) for the cat
        // Cat is smaller object, Human is taller
        if (attachTo === actors.cat) {
            bubble.baseY = -20; // ~ 8px visual gap above small sprite
        } else {
            // [FIX] User said "too high" -> wants it "near the head"
            // Previous -20 was mathematically above the 128px box top-edge? 
            // Let's bring it DOWN significantly into the box area where the sprite head actually is.
            // +30 should be roughly forehead level of the sprite within the 128px container.
            bubble.baseY = 30;
        }
    }

    floatingEmojis.push(bubble);
    return h;
}

function updateFloatingEmojis(dt) {
    for (let i = floatingEmojis.length - 1; i >= 0; i--) {
        const b = floatingEmojis[i];
        b.life -= dt;
        // Float Upward Animation (Faster = "Grow Upwards")
        // [FIX] Restored speed as requested (was 0.01, back to 0.05)
        // Travel distance is now capped in the position logic
        b.offsetY += dt * 0.05;

        if (b.life <= 0) {
            if (b.el.parentElement) b.el.remove();
            floatingEmojis.splice(i, 1);
            continue;
        }

        if (b.attachActor) {
            // Follow behavior with vertical growth
            b.el.style.left = (b.attachActor.x + b.baseX) + "px";

            // [FIX] User Request: "Increase speed... but reduce height"
            // Restore speed to 0.05 (fast)
            // But CAP the max height (offsetY) to 30px (short travel)
            let maxTravel = 30;
            if (b.offsetY > maxTravel) b.offsetY = maxTravel;

            // Combine strict tracking position with animating vertical offset
            b.el.style.top = (b.attachActor.y + b.baseY - b.offsetY) + "px";
        } else {
            // Static float
            let currentTop = parseFloat(b.el.style.top);
            b.el.style.top = (currentTop - 1.0) + "px"; // Faster static rise
        }

        // Fade out logic matching "faded right" (fading out at end)
        if (b.life < 1000) {
            b.el.style.opacity = b.life / 1000;
        }
    }
}

function spawnHeart() { spawnFloatingEmoji("💖", actors.cat.x, actors.cat.y); }

function updateBubblePosition() {
    const bubble = document.getElementById('speech-bubble');
    if (bubble && actors.human) {
        // [FIX] Move to RIGHT of human
        // human.x is center-leftish. 
        // We want bubble to start AFTER the sprite (x + 40)
        bubble.style.left = (actors.human.x + 40) + 'px';
        bubble.style.top = (actors.human.y - 10) + 'px';


        // Ensure visibility if it has content
        if (bubble.textContent && bubble.textContent.length > 0 && bubble.style.display === 'none') {
            // If we missed a display toggle, ensure it's visible if it has text
            // But we rely on showBubble() to set display block usually
        }
    }
}

function showRandomCuteThought() {
    const thoughts = ["🐟", "🧶", "🥛", "🐭", "❤️", "🐾", "✨", "🦋"];
    spawnFloatingEmoji(thoughts[Math.floor(Math.random() * thoughts.length)], actors.cat.x, actors.cat.y, "24px", "#FFF", actors.cat);
}

// --- Audio Logic ---
let currentAudio = null;
let catSoundsEnabled = false; // Set to true to enable cat sounds

function playRealMeow() {
    if (!catSoundsEnabled) return; // Sounds disabled
    if (currentAudio) { currentAudio.pause(); currentAudio.currentTime = 0; }
    const file = MEOW_SOUNDS[Math.floor(Math.random() * MEOW_SOUNDS.length)];
    const audio = new Audio(`assets/${file}`);
    audio.playbackRate = 0.9 + Math.random() * 0.3; audio.volume = 0.5;
    audio.play().catch(e => { console.warn("Audio failed", e); playSynthMeow(0.1); });
    currentAudio = audio;
}

function playDragSound() {
    if (!catSoundsEnabled) return; // Sounds disabled
    if (currentAudio) currentAudio.pause();
    const audio = new Audio(`assets/meow1.mp3`);
    audio.playbackRate = 1.3 + Math.random() * 0.2; audio.volume = 0.4;
    audio.play().catch(e => playSynthMeow(0.15));
    currentAudio = audio;
}

function playSynthMeow(duration = 0.3) {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const os = audioCtx.createOscillator(); const g = audioCtx.createGain();
    os.connect(g); g.connect(audioCtx.destination);
    os.type = 'triangle'; os.frequency.setValueAtTime(900, audioCtx.currentTime);
    os.frequency.exponentialRampToValueAtTime(500, audioCtx.currentTime + duration);
    g.gain.setValueAtTime(0.1, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration);
    os.start(); os.stop(audioCtx.currentTime + duration);
}

async function setupAudioRecording() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.ondataavailable = (event) => { if (event.data.size > 0) audioChunks.push(event.data); };
        mediaRecorder.onstop = async () => {
            logToScreen("🎤 Sending...");
            document.getElementById('btn-mic').classList.remove('listening');
            showBubble("Thinking... 🧠");
            setIgnoreMouseEvents(true);
            const audioBlob = new Blob(audioChunks, { type: 'audio/mp3' });
            audioChunks = [];
            const base64Audio = await blobToBase64(audioBlob);
            processAudioMessage(base64Audio);
        };
        logToScreen("✅ Mic Ready");
    } catch (err) { logToScreen("❌ Mic Failure: " + err.message); }
}

function toggleListening() {
    // [INTERRUPT] Stop speaking immediately
    stopSpeaking();
    if (actors.human) {
        actors.human.isTalking = false;
        actors.human.state = 'IDLE';
    }

    const screenGlow = document.getElementById('screen-glow');

    if (isLiveMode) {
        if (!isListening) {
            logToScreen("🚀 Starting Live Session...");
            liveService.connect().then(() => {
                liveService.startAudioCapture();
                startUserSpeechRecognition(); // Start recognizing user's speech for commands
                isListening = true;
                document.getElementById('btn-mic').classList.add('listening');
                if (screenGlow) screenGlow.classList.add('active');
                showBubble("Live Mode Active 🎙️");
            });
        } else {
            logToScreen("🛑 Stopping Live Session...");
            liveService.disconnect();
            stopUserSpeechRecognition(); // Stop speech recognition
            isListening = false;
            document.getElementById('btn-mic').classList.remove('listening');
            if (screenGlow) screenGlow.classList.remove('active');
            showBubble("Live Mode Off");
        }
        return;
    }

    if (!mediaRecorder) { logToScreen("⚠️ Mic not ready"); return; }
    if (mediaRecorder.state === "inactive") {
        audioChunks = []; mediaRecorder.start();
        document.getElementById('btn-mic').classList.add('listening');
        if (screenGlow) screenGlow.classList.add('active');
        showBubble("Listening... 👂"); logToScreen("🔴 Recording...");
    } else { 
        mediaRecorder.stop(); 
        if (screenGlow) screenGlow.classList.remove('active');
        logToScreen("🛑 Processing..."); 
    }
}

function blobToBase64(blob) {
    return new Promise((resolve, _) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(blob);
    });
}

function stopSpeaking() {
    const audio = document.getElementById('audio-player');
    if (audio) { audio.pause(); audio.currentTime = 0; }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel(); // Also stop system voice
}

async function processAudioMessage(base64Audio) {
    try {
        const genAI = new GoogleGenerativeAI(geminiKey);

        // --- BEAST MODE: SYSTEM PROMPT ---
        const systemPrompt = `You are "Glitch", a High-Performance Autonomous Desktop Agent.
        
        CAPABILITIES:
        1. [FILE SYSTEM] Write/Read code, create projects.
        2. [SHELL] Run terminal commands (npm, git, code).
        3. [BROWSER] Navigate & Search.
        4. [VISION] See screen.
        
        BEHAVIOR:
        - If the user asks for a complex task (e.g., "Build a website"), start an AGENT LOOP.
        - You can Execute MULTIPLE steps by returning a JSON ARRAY of objects.
        - Output valid JSON only for actions.
        
        TOOLS (JSON FORMAT):
        - { "type": "open", "url": "..." }
        - { "type": "file", "operation": "write", "path": "...", "content": "..." }
        - { "type": "shell", "command": "...", "cwd": "..." }
        - { "type": "speak", "text": "..." }
        
        EXAMPLE "Build a React App":
        [
          { "type": "speak", "text": "Starting React project..." },
          { "type": "shell", "command": "npx create-react-app my-app", "cwd": "d:/Projects" },
          { "type": "file", "operation": "write", "path": "d:/Projects/my-app/README.md", "content": "# My App" },
          { "type": "shell", "command": "code .", "cwd": "d:/Projects/my-app" }
        ]
        `;

        const model = genAI.getGenerativeModel({ model: GEMINI_MODEL, systemInstruction: systemPrompt });

        if (!window.chatSession) {
            window.chatSession = model.startChat({
                history: [
                    { role: "user", parts: [{ text: "System Boot." }] },
                    { role: "model", parts: [{ text: "Glitch OS Online. Awaiting complex directives." }] },
                ],
            });
        }

        // [OPTIMIZATION] History Pruning
        // Keep only last 10 turns to save tokens
        if (window.chatSession.history && window.chatSession.history.length > 20) {
            // Remove oldest, keep first 2 (Context) + last 18
            const keep = window.chatSession.history.slice(window.chatSession.history.length - 18);
            const context = window.chatSession.history.slice(0, 2);
            window.chatSession.history = [...context, ...keep];
            logToScreen("🧹 History Pruned to save credits.");
        }

        const audioPart = { inlineData: { data: base64Audio, mimeType: "audio/mp3" } };
        const result = await window.chatSession.sendMessage([audioPart]);
        const responseText = result.response.text();
        logToScreen("🤖 " + responseText);

        // --- AGENT LOOP HANDLING ---
        // Enhanced parser for Arrays or Single JSON
        // Regex to find either [...] or {...}
        if (responseText.trim().includes('{') || responseText.trim().includes('[')) {
            try {
                let actions = [];
                // 1. Try to find Array First
                const arrayMatch = responseText.match(/\[([\s\S]*)\]/);
                if (arrayMatch) {
                    actions = JSON.parse(arrayMatch[0]);
                } else {
                    // 2. Try Single Object
                    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
                    if (jsonMatch) actions = [JSON.parse(jsonMatch[0])];
                }

                if (actions.length > 0) {
                    for (const action of actions) {
                        if (action.type === 'speak') {
                            showBubble(action.text);
                            speak(action.text);
                            // Do not return, continue to next action (e.g., Speak then Do)
                            continue;
                        }

                        logToScreen(`⚡ EXECUTING: ${action.type}`);
                        showBubble("Running: " + action.type);

                        // Execute Action
                        let output = "";
                        if (['open', 'search', 'app', 'type', 'file', 'shell'].includes(action.type)) {
                            output = await ipcRenderer.invoke('perform-action', action);
                        }

                        // [Beast Mode] Log output
                        if (output) logToScreen(`✅ Result: ${output.substring(0, 30)}...`);

                        // Optional: Small delay between steps
                        await new Promise(r => setTimeout(r, 1000));
                    }
                    return;
                }
            } catch (e) {
                console.error("JSON Parse Error", e);
            }
        }

        // Fallback: Just talk
        showBubble(responseText);
        speak(responseText);
    } catch (e) {
        logToScreen("❌ Error: " + e.message);
        showBubble("Error 😵");
    }
}

async function speak(text) {
    try {
        logToScreen("🗣️ " + text);
        if (!elevenKey) { logToScreen("❌ No ElevenLabs Key"); return; } // [FIX] Key check

        const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'xi-api-key': elevenKey },
            body: JSON.stringify({ text: text, model_id: ELEVEN_MODEL, voice_settings: { stability: 0.5, similarity_boost: 0.8 } })
        });

        // [FIX] Better Error Handling
        if (!response.ok) {
            const errText = await response.text();
            logToScreen(`❌ TTS API Error: ${response.status} - ${errText}`);
            logToScreen("⚠️ Switching to Fallback Voice...");
            fallbackSpeak(text); // [NEW] Failover
            return;
        }

        const blob = await response.blob();
        const audio = document.getElementById('audio-player');
        audio.src = URL.createObjectURL(blob);

        if (actors.human) {
            actors.human.isTalking = true;
            actors.human.state = 'TALK';
            audio.onended = () => { actors.human.isTalking = false; actors.human.state = 'IDLE'; };
        }
        logToScreen("🔊 Playing audio...");
        audio.play().catch(e => {
            logToScreen("❌ Play Error: " + e.message);
            fallbackSpeak(text); // [NEW] Failover on play error
        });
    } catch (e) {
        logToScreen("❌ TTS Network Error: " + e.message);
        fallbackSpeak(text); // [NEW] Failover on network error
    }
}

// [NEW] Fallback TTS
function fallbackSpeak(text) {
    try {
        if ('speechSynthesis' in window) {
            logToScreen("🤖 using System Voice");
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.rate = 1.0;
            utterance.pitch = 1.0;

            // Try to find a decent voice
            const voices = window.speechSynthesis.getVoices();
            const preferred = voices.find(v => v.name.includes('Google') || v.name.includes('David') || v.name.includes('Zira'));
            if (preferred) utterance.voice = preferred;

            if (actors.human) {
                actors.human.isTalking = true;
                actors.human.state = 'TALK';
                utterance.onend = () => { actors.human.isTalking = false; actors.human.state = 'IDLE'; };
            }

            window.speechSynthesis.speak(utterance);
        } else {
            logToScreen("❌ No System Voice Available");
        }
    } catch (e) {
        logToScreen("❌ Fallback Failed: " + e.message);
    }
}

function showBubble(text) {
    // [FIX] OVERLAP: If bubble shows, existing thoughts MUST vanish
    if (activeHumanThought) activeHumanThought.remove();

    const bubble = document.getElementById('speech-bubble');
    if (bubble) {
        bubble.textContent = text;
        bubble.style.display = 'block';
        setTimeout(() => {
            const audio = document.getElementById('audio-player');
            if (audio.paused) bubble.style.display = 'none';
        }, 5000);
    }
}