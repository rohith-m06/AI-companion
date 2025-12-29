/**
 * GeminiLivePythonBridge - Controller for the Python-based Gemini Live audio bridge
 * Use this for more robust native audio handling via PyAudio
 * 
 * This spawns gemini_live_bridge.py as a subprocess and communicates via JSON over stdin/stdout
 */

const { spawn } = require('child_process');
const path = require('path');
const EventEmitter = require('events');

class GeminiLivePythonBridge extends EventEmitter {
    constructor(apiKey) {
        super();
        this.apiKey = apiKey;
        this.pythonProcess = null;
        this.isRunning = false;
    }

    /**
     * Start the Python bridge
     */
    start() {
        if (this.pythonProcess) {
            console.log('Python bridge already running');
            return;
        }

        const scriptPath = path.join(__dirname, 'gemini_live_bridge.py');
        
        // Try venv first, then fall back to system Python
        const venvPython = process.platform === 'win32'
            ? path.join(__dirname, '../../.venv/Scripts/python.exe')
            : path.join(__dirname, '../../.venv/bin/python');
        
        // Check if venv exists, otherwise use system Python
        const fs = require('fs');
        const pythonExe = fs.existsSync(venvPython) ? venvPython : 'python';

        console.log(`🐍 Starting Python Gemini Live bridge: ${pythonExe}`);
        
        this.pythonProcess = spawn(pythonExe, [scriptPath], {
            stdio: ['pipe', 'pipe', 'pipe'],
            env: {
                ...process.env,
                GEMINI_API_KEY: this.apiKey,
                GOOGLE_API_KEY: this.apiKey
            }
        });

        this.isRunning = true;

        // Handle stdout (JSON messages from Python)
        this.pythonProcess.stdout.on('data', (data) => {
            const lines = data.toString().split('\n').filter(l => l.trim());
            for (const line of lines) {
                try {
                    const msg = JSON.parse(line);
                    this.handleMessage(msg);
                } catch (e) {
                    // Not JSON, just log it
                    console.log('Python:', line);
                }
            }
        });

        // Handle stderr
        this.pythonProcess.stderr.on('data', (data) => {
            console.error('Python Error:', data.toString());
            this.emit('error', data.toString());
        });

        // Handle process exit
        this.pythonProcess.on('close', (code) => {
            console.log(`Python bridge exited with code ${code}`);
            this.pythonProcess = null;
            this.isRunning = false;
            this.emit('stopped', code);
        });

        this.pythonProcess.on('error', (err) => {
            console.error('Failed to start Python bridge:', err);
            this.emit('error', err.message);
        });

        // Send init command with API key (in case env didn't work)
        this.sendCommand({ type: 'init', apiKey: this.apiKey });
    }

    /**
     * Handle incoming messages from Python
     */
    handleMessage(msg) {
        switch (msg.type) {
            case 'status':
                console.log(`🌐 Gemini Live Status: ${msg.status}`);
                this.emit('status', msg.status);
                break;
            
            case 'log':
                console.log(`📝 ${msg.message}`);
                this.emit('log', msg.message, msg.level);
                break;
            
            case 'audio':
                // Audio data received from Gemini (base64 PCM)
                this.emit('audio', msg.data);
                break;
            
            case 'error':
                console.error(`❌ ${msg.message}`);
                this.emit('error', msg.message);
                break;
            
            default:
                console.log('Unknown message:', msg);
        }
    }

    /**
     * Send command to Python process
     */
    sendCommand(cmd) {
        if (this.pythonProcess && this.pythonProcess.stdin.writable) {
            this.pythonProcess.stdin.write(JSON.stringify(cmd) + '\n');
        }
    }

    /**
     * Stop the Python bridge
     */
    stop() {
        if (this.pythonProcess) {
            console.log('🛑 Stopping Python Gemini Live bridge...');
            this.sendCommand({ type: 'stop' });
            
            // Force kill after timeout
            setTimeout(() => {
                if (this.pythonProcess) {
                    this.pythonProcess.kill();
                    this.pythonProcess = null;
                }
            }, 2000);
        }
        this.isRunning = false;
    }
}

module.exports = GeminiLivePythonBridge;
