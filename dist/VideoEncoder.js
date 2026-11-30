"use strict";
/**
 * VideoEncoder - Encodes VideoFrame to encoded video data
 * Implements the W3C WebCodecs VideoEncoder interface
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.VideoEncoder = void 0;
const EncodedVideoChunk_1 = require("./EncodedVideoChunk");
const codec_registry_1 = require("./codec-registry");
const types_1 = require("./types");
// Load native addon
const native_1 = require("./native");
/**
 * VideoEncoder encodes VideoFrame objects into EncodedVideoChunk objects
 *
 * This class implements the W3C WebCodecs VideoEncoder interface, providing
 * hardware-accelerated video encoding via FFmpeg.
 *
 * @example Basic Usage
 * ```ts
 * import { VideoEncoder, VideoFrame } from 'node-webcodecs';
 *
 * const encoder = new VideoEncoder({
 *   output: (chunk, metadata) => {
 *     console.log(`Encoded ${chunk.byteLength} bytes`);
 *     // Save chunk to file or stream
 *   },
 *   error: (err) => console.error('Encoding error:', err)
 * });
 *
 * encoder.configure({
 *   codec: 'avc1.42E01E',
 *   width: 1920,
 *   height: 1080,
 *   bitrate: 5_000_000
 * });
 *
 * const frame = new VideoFrame(buffer, {
 *   format: 'RGBA',
 *   codedWidth: 1920,
 *   codedHeight: 1080,
 *   timestamp: 0
 * });
 *
 * encoder.encode(frame);
 * frame.close();  // Important: prevent memory leaks
 *
 * await encoder.flush();
 * encoder.close();
 * ```
 *
 * @example Hardware Acceleration
 * ```ts
 * encoder.configure({
 *   codec: 'h264_videotoolbox',  // macOS VideoToolbox
 *   // codec: 'h264_nvenc',       // NVIDIA NVENC
 *   // codec: 'h264_qsv',         // Intel QuickSync
 *   width: 1920,
 *   height: 1080
 * });
 * ```
 *
 * @see https://w3c.github.io/webcodecs/#videoencoder
 */
class VideoEncoder {
    /**
     * Check if a VideoEncoder configuration is supported
     *
     * Tests whether the specified codec and parameters can be encoded on this platform.
     * This method probes the native FFmpeg installation for codec availability.
     *
     * @param config - Configuration to test
     * @returns Promise resolving to support status and normalized config
     *
     * @example
     * ```ts
     * const result = await VideoEncoder.isConfigSupported({
     *   codec: 'avc1.42E01E',
     *   width: 1920,
     *   height: 1080
     * });
     *
     * if (result.supported) {
     *   console.log('H.264 encoding is supported');
     * } else {
     *   console.log('H.264 encoding is NOT supported');
     * }
     * ```
     *
     * @example Check hardware encoder
     * ```ts
     * const hwSupport = await VideoEncoder.isConfigSupported({
     *   codec: 'h264_videotoolbox',
     *   width: 3840,
     *   height: 2160,
     *   hardwareAcceleration: 'prefer-hardware'
     * });
     *
     * if (!hwSupport.supported) {
     *   // Fallback to software encoder
     *   encoder.configure({ codec: 'avc1.42E01E', ... });
     * }
     * ```
     */
    static async isConfigSupported(config) {
        // Basic validation first
        if (!config.codec || config.width <= 0 || config.height <= 0) {
            return { supported: false, config };
        }
        // Check codec string format
        if (!(0, codec_registry_1.isVideoCodecSupported)(config.codec)) {
            return { supported: false, config };
        }
        // If native probing is available, use it to actually test codec support
        if (native_1.native?.CapabilityProbe?.probeVideoEncoder) {
            try {
                const ffmpegCodec = (0, codec_registry_1.getFFmpegVideoCodec)(config.codec);
                const result = native_1.native.CapabilityProbe.probeVideoEncoder({
                    codec: ffmpegCodec,
                    width: config.width,
                    height: config.height,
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
    /**
     * Create a new VideoEncoder
     *
     * @param init - Initialization callbacks for output and errors
     * @throws TypeError if callbacks are not functions
     *
     * @example
     * ```ts
     * const encoder = new VideoEncoder({
     *   output: (chunk, metadata) => {
     *     // Handle encoded chunk
     *     if (metadata?.decoderConfig) {
     *       console.log('Received decoder config:', metadata.decoderConfig);
     *     }
     *   },
     *   error: (err) => {
     *     console.error('Encoding failed:', err.message);
     *   }
     * });
     * ```
     */
    constructor(init) {
        this._state = 'unconfigured';
        this._encodeQueueSize = 0;
        this._pendingCallbacks = 0; // Track pending setImmediate callbacks
        this._config = null;
        this._sentDecoderConfig = false;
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
    /**
     * Current encoder state
     * - `unconfigured`: Not configured yet, or reset() was called
     * - `configured`: Ready to encode frames
     * - `closed`: Encoder has been closed and cannot be used
     */
    get state() {
        return this._state;
    }
    /**
     * Number of pending encode operations
     * Useful for backpressure management in async mode
     *
     * @example Backpressure handling
     * ```ts
     * for (const frame of frames) {
     *   encoder.encode(frame);
     *
     *   // Wait if queue gets too large
     *   if (encoder.encodeQueueSize > 10) {
     *     await new Promise(resolve => {
     *       encoder.addEventListener('dequeue', resolve, { once: true });
     *     });
     *   }
     * }
     * ```
     */
    get encodeQueueSize() {
        return this._encodeQueueSize;
    }
    /**
     * Event handler for dequeue events
     *
     * Called when an item is removed from the encode queue. Useful for backpressure
     * management. This is an alternative to using addEventListener('dequeue', ...).
     *
     * @example
     * ```ts
     * encoder.ondequeue = () => {
     *   console.log('Queue size:', encoder.encodeQueueSize);
     * };
     * ```
     */
    get ondequeue() {
        return this._ondequeue;
    }
    set ondequeue(handler) {
        this._ondequeue = handler;
    }
    /**
     * Add an event listener
     * Currently supports 'dequeue' events fired when encode queue decreases
     *
     * @param type - Event type ('dequeue')
     * @param listener - Callback to invoke
     * @param options - Event listener options
     *
     * @example Wait for queue to drain
     * ```ts
     * encoder.addEventListener('dequeue', () => {
     *   console.log('Queue size:', encoder.encodeQueueSize);
     * });
     * ```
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
    /**
     * Remove an event listener
     *
     * @param type - Event type ('dequeue')
     * @param listener - Callback to remove
     */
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
    /**
     * Configure the encoder with codec parameters
     *
     * Must be called before encoding frames. Can be called multiple times to
     * reconfigure (e.g., to change bitrate or resolution).
     *
     * @param config - Encoder configuration
     * @throws DOMException if encoder is closed
     * @throws DOMException if codec is not supported
     * @throws DOMException if dimensions are invalid
     *
     * @example Basic H.264
     * ```ts
     * encoder.configure({
     *   codec: 'avc1.42E01E',
     *   width: 1920,
     *   height: 1080,
     *   bitrate: 5_000_000,
     *   framerate: 30
     * });
     * ```
     *
     * @example Hardware acceleration
     * ```ts
     * encoder.configure({
     *   codec: 'h264_videotoolbox',  // macOS
     *   width: 1920,
     *   height: 1080,
     *   hardwareAcceleration: 'prefer-hardware'
     * });
     * ```
     *
     * @example VP9 with HDR
     * ```ts
     * encoder.configure({
     *   codec: 'vp09.00.10.08',
     *   width: 3840,
     *   height: 2160,
     *   bitrate: 20_000_000,
     *   colorSpace: {
     *     primaries: 'bt2020',
     *     transfer: 'pq',
     *     matrix: 'bt2020-ncl'
     *   }
     * });
     * ```
     */
    configure(config) {
        if (this._state === 'closed') {
            throw new types_1.DOMException('Encoder is closed', 'InvalidStateError');
        }
        if (!(0, codec_registry_1.isVideoCodecSupported)(config.codec)) {
            throw new types_1.DOMException(`Unsupported codec: ${config.codec}`, 'NotSupportedError');
        }
        if (config.width <= 0 || config.height <= 0) {
            throw new types_1.DOMException('Invalid dimensions', 'NotSupportedError');
        }
        // Validate latencyMode
        if (config.latencyMode && !['quality', 'realtime'].includes(config.latencyMode)) {
            throw new types_1.DOMException(`Invalid latencyMode: ${config.latencyMode}. Must be 'quality' or 'realtime'.`, 'TypeError');
        }
        // Validate bitrateMode
        if (config.bitrateMode && !['constant', 'variable', 'quantizer'].includes(config.bitrateMode)) {
            throw new types_1.DOMException(`Invalid bitrateMode: ${config.bitrateMode}. Must be 'constant', 'variable', or 'quantizer'.`, 'TypeError');
        }
        if (!native_1.native) {
            throw new types_1.DOMException('Native addon not available', 'NotSupportedError');
        }
        // Determine whether to use async (non-blocking) encoder
        // Default to async unless explicitly disabled
        this._useAsync = config.useWorkerThread !== false && !!native_1.native.VideoEncoderAsync;
        // Create native encoder if not already created, or if switching mode
        if (!this._nativeCreated) {
            if (this._useAsync) {
                this._native = new native_1.native.VideoEncoderAsync(this._onChunk.bind(this), this._onError.bind(this));
            }
            else {
                this._native = new native_1.native.VideoEncoderNative(this._onChunk.bind(this), this._onError.bind(this));
            }
            this._nativeCreated = true;
        }
        const ffmpegCodec = (0, codec_registry_1.getFFmpegVideoCodec)(config.codec);
        const codecParams = {
            codec: ffmpegCodec,
            width: config.width,
            height: config.height,
        };
        // Parse H.264 codec string for profile/level
        if (config.codec.startsWith('avc1.')) {
            const avcInfo = (0, codec_registry_1.parseAvcCodecString)(config.codec);
            if (avcInfo) {
                codecParams.profile = avcInfo.profile;
                codecParams.level = avcInfo.level;
            }
            codecParams.avcFormat = config.avc?.format ?? 'annexb';
        }
        if (config.bitrate)
            codecParams.bitrate = config.bitrate;
        if (config.framerate)
            codecParams.framerate = config.framerate;
        if (config.bitrateMode)
            codecParams.bitrateMode = config.bitrateMode;
        if (config.latencyMode)
            codecParams.latencyMode = config.latencyMode;
        if (config.colorSpace)
            codecParams.colorSpace = config.colorSpace;
        if (config.hardwareAcceleration)
            codecParams.hardwareAcceleration = config.hardwareAcceleration;
        if (config.alpha)
            codecParams.alpha = config.alpha;
        if (config.scalabilityMode)
            codecParams.scalabilityMode = config.scalabilityMode;
        this._native.configure(codecParams);
        this._config = config;
        this._state = 'configured';
        this._sentDecoderConfig = false;
    }
    /**
     * Encode a video frame
     *
     * Queues a frame for encoding. In async mode (default), encoding happens in
     * a worker thread and the output callback is invoked when complete.
     *
     * **IMPORTANT**: Always call `frame.close()` after encoding to prevent memory leaks.
     *
     * @param frame - VideoFrame to encode
     * @param options - Encoding options (keyFrame)
     * @throws DOMException if encoder is not configured
     * @throws DOMException if frame is invalid
     *
     * @example Basic encoding
     * ```ts
     * const frame = new VideoFrame(buffer, {
     *   format: 'RGBA',
     *   codedWidth: 1920,
     *   codedHeight: 1080,
     *   timestamp: 0
     * });
     *
     * encoder.encode(frame);
     * frame.close();  // MUST close to prevent memory leak
     * ```
     *
     * @example Force keyframe
     * ```ts
     * // Force first frame to be keyframe
     * encoder.encode(frame, { keyFrame: true });
     * frame.close();
     *
     * // Keyframe every 2 seconds at 30fps
     * for (let i = 0; i < frames.length; i++) {
     *   encoder.encode(frames[i], { keyFrame: i % 60 === 0 });
     *   frames[i].close();
     * }
     * ```
     */
    encode(frame, options) {
        if (this._state !== 'configured') {
            throw new types_1.DOMException('Encoder is not configured', 'InvalidStateError');
        }
        const nativeFrame = frame._getNative();
        if (!nativeFrame) {
            throw new types_1.DOMException('VideoFrame has no native handle', 'InvalidStateError');
        }
        const keyFrame = options?.keyFrame ?? false;
        this._encodeQueueSize++;
        this._pendingCallbacks++;
        this._native.encode(nativeFrame, frame.timestamp, keyFrame);
        // Per WebCodecs spec, dequeue fires when input is consumed from queue
        // Use setImmediate to ensure encodeQueueSize > 0 when encode() returns
        setImmediate(() => {
            this._pendingCallbacks--;
            this._encodeQueueSize = Math.max(0, this._encodeQueueSize - 1);
            this._dispatchEvent('dequeue');
        });
    }
    /**
     * Wait for all pending encodes to complete
     *
     * Flushes the internal encode queue and returns a promise that resolves when
     * all frames have been encoded. Call this before closing the encoder to ensure
     * no frames are lost.
     *
     * @returns Promise that resolves when flush is complete
     * @throws DOMException if encoder is not configured
     * @throws DOMException if encoding fails
     *
     * @example
     * ```ts
     * // Encode all frames
     * for (const frame of frames) {
     *   encoder.encode(frame);
     *   frame.close();
     * }
     *
     * // Wait for encoding to finish
     * await encoder.flush();
     *
     * console.log('All frames encoded!');
     * encoder.close();
     * ```
     */
    async flush() {
        if (this._state !== 'configured') {
            throw new types_1.DOMException('Encoder is not configured', 'InvalidStateError');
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
    /**
     * Reset the encoder to unconfigured state
     *
     * Aborts all pending encode operations and resets to unconfigured state.
     * You must call `configure()` again before encoding more frames.
     *
     * @throws DOMException if encoder is closed
     *
     * @example
     * ```ts
     * encoder.configure({ codec: 'avc1.42E01E', width: 1920, height: 1080 });
     * encoder.encode(frame1);
     *
     * // Abort and reconfigure with different settings
     * encoder.reset();
     * encoder.configure({ codec: 'vp09.00.10.08', width: 1280, height: 720 });
     * encoder.encode(frame2);
     * ```
     */
    reset() {
        if (this._state === 'closed') {
            throw new types_1.DOMException('Encoder is closed', 'InvalidStateError');
        }
        if (this._native) {
            this._native.reset();
        }
        this._encodeQueueSize = 0;
        this._state = 'unconfigured';
        this._sentDecoderConfig = false;
        this._config = null;
    }
    /**
     * Close the encoder and release resources
     *
     * Closes the encoder and frees all native resources. The encoder cannot be
     * used after calling close(). Any pending encode operations are aborted.
     *
     * @example
     * ```ts
     * // Encode frames
     * for (const frame of frames) {
     *   encoder.encode(frame);
     *   frame.close();
     * }
     *
     * await encoder.flush();
     * encoder.close();  // Release resources
     *
     * // encoder.encode() will now throw
     * ```
     */
    close() {
        if (this._state === 'closed')
            return;
        if (this._native) {
            this._native.close();
        }
        this._state = 'closed';
        this._encodeQueueSize = 0;
        this._config = null;
    }
    _onChunk(data, isKeyframe, timestamp, duration, extradata) {
        // Copy data immediately since native buffer may be recycled
        const dataCopy = new Uint8Array(data);
        const extradataCopy = extradata ? new Uint8Array(extradata) : undefined;
        // Output chunks are delivered asynchronously
        // Queue size management and dequeue events are handled in encode()
        const chunk = new EncodedVideoChunk_1.EncodedVideoChunk({
            type: isKeyframe ? 'key' : 'delta',
            timestamp,
            duration: duration > 0 ? duration : undefined,
            data: dataCopy,
        });
        let metadata;
        // Send decoder config with first keyframe
        if (isKeyframe && !this._sentDecoderConfig && this._config) {
            // Default color space for encoded video - use sRGB for RGBA source
            const colorSpace = this._config.colorSpace ?? {
                primaries: 'bt709',
                transfer: 'iec61966-2-1',
                matrix: 'rgb',
                fullRange: true,
            };
            metadata = {
                decoderConfig: {
                    codec: this._config.codec,
                    codedWidth: this._config.width,
                    codedHeight: this._config.height,
                    description: extradataCopy ? extradataCopy.buffer : undefined,
                    colorSpace,
                },
            };
            this._sentDecoderConfig = true;
        }
        try {
            this._outputCallback(chunk, metadata);
        }
        catch (e) {
            // Don't propagate callback errors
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
exports.VideoEncoder = VideoEncoder;
//# sourceMappingURL=VideoEncoder.js.map