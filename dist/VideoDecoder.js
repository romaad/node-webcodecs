"use strict";
/**
 * VideoDecoder - Decodes encoded video data to VideoFrame
 * Implements the W3C WebCodecs VideoDecoder interface
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.VideoDecoder = void 0;
const VideoFrame_1 = require("./VideoFrame");
const codec_registry_1 = require("./codec-registry");
const types_1 = require("./types");
// Load native addon
const native_1 = require("./native");
class VideoDecoder {
    static async isConfigSupported(config) {
        // Basic validation first
        if (!config.codec) {
            return { supported: false, config };
        }
        // Check codec string format
        if (!(0, codec_registry_1.isVideoCodecSupported)(config.codec)) {
            return { supported: false, config };
        }
        // If native probing is available, use it to actually test codec support
        if (native_1.native?.CapabilityProbe?.probeVideoDecoder) {
            try {
                const ffmpegCodec = (0, codec_registry_1.getFFmpegVideoDecoder)(config.codec);
                const result = native_1.native.CapabilityProbe.probeVideoDecoder({
                    codec: ffmpegCodec,
                    width: config.codedWidth || 1920,
                    height: config.codedHeight || 1080,
                    hardwareAcceleration: config.hardwareAcceleration || 'no-preference',
                });
                return {
                    supported: result.supported,
                    config,
                };
            }
            catch {
                // Fall back to basic check on error
            }
        }
        // Fallback to basic string check
        return { supported: true, config };
    }
    constructor(init) {
        this._state = 'unconfigured';
        this._decodeQueueSize = 0;
        this._pendingCallbacks = 0; // Track pending setImmediate callbacks
        this._config = null;
        this._listeners = new Map();
        this._useAsync = true;
        this._nativeCreated = false;
        this._ondequeue = null;
        if (!init.output || typeof init.output !== 'function') {
            throw new TypeError('output callback is required');
        }
        if (!init.error || typeof init.error !== 'function') {
            throw new TypeError('error callback is required');
        }
        this._outputCallback = init.output;
        this._errorCallback = init.error;
        // Defer native creation to configure() so we know whether to use async or sync
    }
    get state() {
        return this._state;
    }
    get decodeQueueSize() {
        return this._decodeQueueSize;
    }
    /**
     * Event handler for dequeue events
     */
    get ondequeue() {
        return this._ondequeue;
    }
    set ondequeue(handler) {
        this._ondequeue = handler;
    }
    /**
     * Minimal EventTarget-style API for 'dequeue' events.
     * Enables compatibility with MediaBunny and browser WebCodecs code.
     */
    addEventListener(type, listener, options) {
        if (typeof listener !== 'function')
            return;
        const once = !!(options && options.once);
        const wrapper = once
            ? () => {
                this.removeEventListener(type, wrapper);
                listener();
            }
            : listener;
        let set = this._listeners.get(type);
        if (!set) {
            set = new Set();
            this._listeners.set(type, set);
        }
        set.add(wrapper);
    }
    removeEventListener(type, listener) {
        const set = this._listeners.get(type);
        if (!set)
            return;
        if (set.has(listener)) {
            set.delete(listener);
        }
        if (set.size === 0) {
            this._listeners.delete(type);
        }
    }
    _dispatchEvent(type) {
        // Call the ondequeue handler if it exists
        if (type === 'dequeue' && this._ondequeue) {
            try {
                this._ondequeue(new Event('dequeue'));
            }
            catch {
                // Swallow handler errors
            }
        }
        const set = this._listeners.get(type);
        if (!set)
            return;
        for (const listener of Array.from(set)) {
            try {
                listener();
            }
            catch {
                // Swallow listener errors
            }
        }
    }
    configure(config) {
        if (this._state === 'closed') {
            throw new types_1.DOMException('Decoder is closed', 'InvalidStateError');
        }
        if (!(0, codec_registry_1.isVideoCodecSupported)(config.codec)) {
            throw new types_1.DOMException(`Unsupported codec: ${config.codec}`, 'NotSupportedError');
        }
        if (!native_1.native) {
            throw new types_1.DOMException('Native addon not available', 'NotSupportedError');
        }
        // Determine whether to use async (non-blocking) decoder
        // Default to async unless explicitly disabled
        this._useAsync = config.useWorkerThread !== false && !!native_1.native.VideoDecoderAsync;
        // Create native decoder if not already created
        if (!this._nativeCreated) {
            if (this._useAsync) {
                this._native = new native_1.native.VideoDecoderAsync(this._onFrame.bind(this), this._onError.bind(this));
            }
            else {
                this._native = new native_1.native.VideoDecoderNative(this._onFrame.bind(this), this._onError.bind(this));
            }
            this._nativeCreated = true;
        }
        const ffmpegCodec = (0, codec_registry_1.getFFmpegVideoDecoder)(config.codec);
        const codecParams = { codec: ffmpegCodec };
        // Parse H.264 codec string for profile/level
        if (config.codec.startsWith('avc1.')) {
            const avcInfo = (0, codec_registry_1.parseAvcCodecString)(config.codec);
            if (avcInfo) {
                codecParams.profile = avcInfo.profile;
                codecParams.level = avcInfo.level;
            }
        }
        if (config.codedWidth)
            codecParams.width = config.codedWidth;
        if (config.codedHeight)
            codecParams.height = config.codedHeight;
        if (config.optimizeForLatency)
            codecParams.optimizeForLatency = true;
        if (config.description) {
            // Convert BufferSource to Buffer
            let desc;
            if (config.description instanceof ArrayBuffer) {
                desc = new Uint8Array(config.description);
            }
            else {
                desc = new Uint8Array(config.description.buffer, config.description.byteOffset, config.description.byteLength);
            }
            codecParams.extradata = Buffer.from(desc);
        }
        this._native.configure(codecParams);
        this._config = config;
        this._state = 'configured';
    }
    decode(chunk) {
        if (this._state !== 'configured') {
            throw new types_1.DOMException('Decoder is not configured', 'InvalidStateError');
        }
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        this._decodeQueueSize++;
        this._pendingCallbacks++;
        this._native.decode(Buffer.from(data), chunk.type === 'key', chunk.timestamp, chunk.duration ?? 0);
        // Per WebCodecs spec, dequeue fires when input is consumed from queue
        // Use setImmediate to ensure decodeQueueSize > 0 when decode() returns
        setImmediate(() => {
            this._pendingCallbacks--;
            this._decodeQueueSize = Math.max(0, this._decodeQueueSize - 1);
            this._dispatchEvent('dequeue');
        });
    }
    async flush() {
        if (this._state !== 'configured') {
            throw new types_1.DOMException('Decoder is not configured', 'InvalidStateError');
        }
        return new Promise((resolve, reject) => {
            this._native.flush(async (err) => {
                if (err) {
                    reject(new types_1.DOMException(err.message, 'EncodingError'));
                }
                else {
                    // Wait for any pending setImmediate callbacks to complete
                    while (this._pendingCallbacks > 0) {
                        await new Promise(r => setImmediate(r));
                    }
                    resolve();
                }
            });
        });
    }
    reset() {
        if (this._state === 'closed') {
            throw new types_1.DOMException('Decoder is closed', 'InvalidStateError');
        }
        if (this._native) {
            this._native.reset();
        }
        this._decodeQueueSize = 0;
        this._state = 'unconfigured';
        this._config = null;
    }
    close() {
        if (this._state === 'closed')
            return;
        if (this._native) {
            this._native.close();
        }
        this._state = 'closed';
        this._decodeQueueSize = 0;
        this._config = null;
    }
    _onFrame(nativeFrame, timestamp, duration) {
        // Output frames are delivered asynchronously
        // Queue size management and dequeue events are handled in decode()
        try {
            // Each callback gets a freshly wrapped AVFrame, so adopt it zero-copy
            const frame = VideoFrame_1.VideoFrame._adopt(nativeFrame, timestamp, duration > 0 ? duration : undefined);
            this._outputCallback(frame);
        }
        catch (e) {
            // Don't propagate callback errors, but report as error
            console.error('VideoDecoder output callback error:', e);
        }
    }
    _onError(message) {
        try {
            this._errorCallback(new types_1.DOMException(message, 'EncodingError'));
        }
        catch (e) {
            // Don't propagate callback errors
        }
    }
}
exports.VideoDecoder = VideoDecoder;
//# sourceMappingURL=VideoDecoder.js.map