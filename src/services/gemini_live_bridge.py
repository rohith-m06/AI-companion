"""
Gemini Live Audio Bridge - Python implementation for robust audio streaming
Based on temp.py, adapted for integration with Electron app via IPC

Usage: This can be spawned as a subprocess from Node.js for native audio handling
"""
import asyncio
import os
import sys
import json
import base64
from google import genai
import pyaudio

# Audio configuration (matching temp.py)
FORMAT = pyaudio.paInt16
CHANNELS = 1
SEND_SAMPLE_RATE = 16000
RECEIVE_SAMPLE_RATE = 24000
CHUNK_SIZE = 1024

class GeminiLiveBridge:
    def __init__(self, api_key, model="gemini-2.5-flash-native-audio-preview-12-2025"):
        self.api_key = api_key
        self.model = model
        self.pya = pyaudio.PyAudio()
        self.audio_out_queue = asyncio.Queue()
        self.running = False
        self.session = None
        
        # Set API key
        os.environ["GOOGLE_API_KEY"] = api_key
        self.client = genai.Client(http_options={'api_version': 'v1beta'})
    
    def log(self, message, level="info"):
        """Send log message to Node.js via stdout"""
        output = json.dumps({"type": "log", "level": level, "message": message})
        print(output, flush=True)
    
    def send_status(self, status):
        """Send status update to Node.js"""
        output = json.dumps({"type": "status", "status": status})
        print(output, flush=True)
    
    def send_audio_output(self, audio_data):
        """Send audio data to Node.js as base64"""
        b64_data = base64.b64encode(audio_data).decode('utf-8')
        output = json.dumps({"type": "audio", "data": b64_data})
        print(output, flush=True)

    async def send_audio(self, session, input_stream):
        """Continuously send ALL audio to Gemini to keep connection alive."""
        self.log("🎤 Listening...")
        while self.running:
            try:
                data = await asyncio.to_thread(
                    input_stream.read, CHUNK_SIZE, exception_on_overflow=False
                )
                await session.send_realtime_input(
                    audio={"data": data, "mime_type": "audio/pcm"}
                )
            except Exception as e:
                self.log(f"Send error: {e}", "error")
                break

    async def receive_audio(self, session):
        """Receive and queue Gemini's responses."""
        while self.running:
            try:
                turn = session.receive()
                async for response in turn:
                    if response.server_content and response.server_content.model_turn:
                        for part in response.server_content.model_turn.parts:
                            if part.inline_data and isinstance(part.inline_data.data, bytes):
                                await self.audio_out_queue.put(part.inline_data.data)
                                # Also send to Node.js
                                self.send_audio_output(part.inline_data.data)
            except Exception as e:
                self.log(f"Receive error: {e}", "error")
                break

    async def play_audio(self, output_stream):
        """Play Gemini's audio responses."""
        while self.running:
            try:
                audio_data = await self.audio_out_queue.get()
                await asyncio.to_thread(output_stream.write, audio_data)
            except Exception as e:
                self.log(f"Play error: {e}", "error")
                break

    async def run(self, system_instruction=None):
        """Main run loop with auto-reconnect"""
        config = {
            "response_modalities": ["AUDIO"],
            "system_instruction": system_instruction or "You are a friendly conversational AI. Have natural, engaging conversations. Listen carefully and respond naturally like a real person would.",
        }
        
        # Initialize audio
        mic_info = self.pya.get_default_input_device_info()
        self.log(f"🎙️ Using microphone: {mic_info['name']}")
        
        input_stream = self.pya.open(
            format=FORMAT,
            channels=CHANNELS,
            rate=SEND_SAMPLE_RATE,
            input=True,
            input_device_index=mic_info["index"],
            frames_per_buffer=CHUNK_SIZE,
        )
        
        output_stream = self.pya.open(
            format=FORMAT,
            channels=CHANNELS,
            rate=RECEIVE_SAMPLE_RATE,
            output=True,
            frames_per_buffer=CHUNK_SIZE,
        )
        
        self.running = True
        self.send_status("starting")
        
        try:
            while self.running:
                try:
                    async with self.client.aio.live.connect(
                        model=self.model, config=config
                    ) as session:
                        self.session = session
                        self.send_status("connected")
                        self.log("✅ Connected! Start talking naturally...")
                        
                        async with asyncio.TaskGroup() as tg:
                            tg.create_task(self.send_audio(session, input_stream))
                            tg.create_task(self.receive_audio(session))
                            tg.create_task(self.play_audio(output_stream))
                            
                except Exception as e:
                    self.log(f"⚠️ Connection lost: {e}", "warning")
                    self.send_status("reconnecting")
                    await asyncio.sleep(2)
                    continue
                    
        except asyncio.CancelledError:
            pass
        finally:
            self.running = False
            input_stream.close()
            output_stream.close()
            self.pya.terminate()
            self.send_status("stopped")
            self.log("👋 Conversation ended!")

    def stop(self):
        """Stop the bridge"""
        self.running = False


async def main():
    """Main entry point - reads API key from env or stdin"""
    # Get API key from environment or wait for command
    api_key = os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY")
    
    if not api_key:
        # Wait for init command from Node.js
        line = sys.stdin.readline()
        if line:
            try:
                cmd = json.loads(line)
                if cmd.get("type") == "init":
                    api_key = cmd.get("apiKey")
            except json.JSONDecodeError:
                pass
    
    if not api_key:
        print(json.dumps({"type": "error", "message": "No API key provided"}), flush=True)
        sys.exit(1)
    
    bridge = GeminiLiveBridge(api_key)
    
    # Handle stdin commands in background
    async def handle_stdin():
        while True:
            try:
                line = await asyncio.to_thread(sys.stdin.readline)
                if not line:
                    break
                cmd = json.loads(line)
                if cmd.get("type") == "stop":
                    bridge.stop()
                    break
            except:
                pass
    
    asyncio.create_task(handle_stdin())
    await bridge.run()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print(json.dumps({"type": "status", "status": "stopped"}), flush=True)
