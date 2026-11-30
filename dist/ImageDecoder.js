"use strict";
/**
 * ImageDecoder - Decodes still images to VideoFrame
 * Implements the W3C WebCodecs ImageDecoder interface
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.ImageDecoder = void 0;
const VideoFrame_1 = require("./VideoFrame");
const types_1 = require("./types");
// Load native addon
const native_1 = require("./native");
/**
 * Check if a value is a ReadableStream
 */
function isReadableStream(value) {
    return (typeof value === 'object' &&
        value !== null &&
        typeof value.getReader === 'function');
}
class ImageDecoder {
    /**
     * Check if a MIME type is supported for decoding
     */
    static isTypeSupported(type) {
        if (!native_1.native || !native_1.native.ImageDecoderNative) {
            return Promise.resolve(false);
        }
        return Promise.resolve(native_1.native.ImageDecoderNative.isTypeSupported(type));
    }
    constructor(init) {
        this._complete = false;
        this._closed = false;
        if (!init.data) {
            throw new TypeError('data is required');
        }
        if (!init.type) {
            throw new TypeError('type is required');
        }
        if (!native_1.native || !native_1.native.ImageDecoderNative) {
            throw new types_1.DOMException('Native addon not available', 'NotSupportedError');
        }
        this._type = init.type;
        this._completedPromise = new Promise((resolve, reject) => {
            this._completedResolve = resolve;
            this._completedReject = reject;
        });
        // Handle ReadableStream
        if (isReadableStream(init.data)) {
            this._handleReadableStream(init.data);
            return;
        }
        // Handle BufferSource
        let dataBuffer;
        if (init.data instanceof ArrayBuffer) {
            dataBuffer = Buffer.from(init.data);
        }
        else if (ArrayBuffer.isView(init.data)) {
            dataBuffer = Buffer.from(init.data.buffer, init.data.byteOffset, init.data.byteLength);
        }
        else {
            throw new TypeError('Invalid data type: expected BufferSource or ReadableStream');
        }
        this._initNative(dataBuffer);
    }
    /**
     * Handle ReadableStream input by reading all chunks and concatenating them
     */
    async _handleReadableStream(stream) {
        this._streamReader = stream.getReader();
        const chunks = [];
        try {
            while (true) {
                const { done, value } = await this._streamReader.read();
                if (done)
                    break;
                // Convert BufferSource to Uint8Array
                let chunk;
                if (value instanceof ArrayBuffer) {
                    chunk = new Uint8Array(value);
                }
                else if (ArrayBuffer.isView(value)) {
                    chunk = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
                }
                else {
                    throw new TypeError('ReadableStream yielded invalid chunk type');
                }
                chunks.push(chunk);
            }
            // Concatenate all chunks
            const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
            const fullData = new Uint8Array(totalLength);
            let offset = 0;
            for (const chunk of chunks) {
                fullData.set(chunk, offset);
                offset += chunk.length;
            }
            this._initNative(Buffer.from(fullData));
        }
        catch (error) {
            this._completedReject(error instanceof Error ? error : new Error(String(error)));
        }
    }
    /**
     * Initialize the native decoder with buffer data
     */
    _initNative(dataBuffer) {
        try {
            this._native = new native_1.native.ImageDecoderNative({
                data: dataBuffer,
                type: this._type,
            });
            this._complete = this._native.complete;
            if (this._complete) {
                this._completedResolve();
            }
        }
        catch (e) {
            const error = new types_1.DOMException(e.message || 'Failed to create ImageDecoder', 'NotSupportedError');
            this._completedReject(error);
            throw error;
        }
    }
    /**
     * Whether all image data has been received
     */
    get complete() {
        return this._complete;
    }
    /**
     * Promise that resolves when complete becomes true
     */
    get completed() {
        return this._completedPromise;
    }
    /**
     * The MIME type of the image
     */
    get type() {
        return this._type;
    }
    /**
     * Decode an image frame
     */
    async decode(options) {
        if (this._closed) {
            throw new types_1.DOMException('ImageDecoder is closed', 'InvalidStateError');
        }
        if (!this._complete) {
            throw new types_1.DOMException('Image data is not complete', 'InvalidStateError');
        }
        try {
            const result = this._native.decode(options?.frameIndex ?? 0);
            // The native decode returns an object with image (native VideoFrameNative) and complete
            // We need to wrap the native frame in a VideoFrame
            const videoFrame = new VideoFrame_1.VideoFrame(result.image);
            return {
                image: videoFrame,
                complete: result.complete,
            };
        }
        catch (e) {
            throw new types_1.DOMException(e.message || 'Failed to decode image', 'EncodingError');
        }
    }
    /**
     * Reset the decoder state
     */
    reset() {
        if (!this._closed) {
            this._native.reset();
        }
    }
    /**
     * Close the decoder and release resources
     */
    close() {
        if (!this._closed) {
            this._closed = true;
            this._native.close();
        }
    }
}
exports.ImageDecoder = ImageDecoder;
//# sourceMappingURL=ImageDecoder.js.map