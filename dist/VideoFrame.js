"use strict";
/**
 * VideoFrame - Represents a single frame of video
 * Implements the W3C WebCodecs VideoFrame interface
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.VideoFrame = void 0;
const VideoColorSpace_1 = require("./VideoColorSpace");
const types_1 = require("./types");
// Load native addon
const native_1 = require("./native");
class VideoFrame {
    // Per WebCodecs spec, after close() these should return null/0
    // Note: timestamp is preserved after close per spec
    get format() {
        return this._closed ? null : this._format;
    }
    get codedWidth() {
        return this._closed ? 0 : this._codedWidth;
    }
    get codedHeight() {
        return this._closed ? 0 : this._codedHeight;
    }
    get displayWidth() {
        return this._closed ? 0 : this._displayWidth;
    }
    get displayHeight() {
        return this._closed ? 0 : this._displayHeight;
    }
    get timestamp() {
        return this._timestamp; // Preserved after close
    }
    get duration() {
        return this._closed ? null : this._duration;
    }
    get colorSpace() {
        return this._colorSpace;
    }
    get visibleRect() {
        return this._closed ? null : this._visibleRect;
    }
    constructor(dataOrImage, init) {
        this._closed = false;
        this._buffer = null;
        if (dataOrImage instanceof VideoFrame) {
            // Clone from existing frame
            if (dataOrImage._closed) {
                throw new types_1.DOMException('Source VideoFrame is closed', 'InvalidStateError');
            }
            this._native = dataOrImage._native ? dataOrImage._native.clone() : null;
            this._buffer = dataOrImage._buffer ? new Uint8Array(dataOrImage._buffer) : null;
            this._format = dataOrImage._format;
            this._codedWidth = dataOrImage._codedWidth;
            this._codedHeight = dataOrImage._codedHeight;
            this._displayWidth = init?.displayWidth ?? dataOrImage._displayWidth;
            this._displayHeight = init?.displayHeight ?? dataOrImage._displayHeight;
            this._timestamp = init?.timestamp ?? dataOrImage._timestamp;
            this._duration = init?.duration ?? dataOrImage._duration;
            this._colorSpace = dataOrImage._colorSpace;
            this._visibleRect = dataOrImage._visibleRect;
        }
        else {
            // Create from buffer
            const bufferInit = init;
            if (!bufferInit?.format || !bufferInit.codedWidth || !bufferInit.codedHeight) {
                throw new TypeError('format, codedWidth, and codedHeight are required');
            }
            if (bufferInit.timestamp === undefined) {
                throw new TypeError('timestamp is required');
            }
            // Convert BufferSource to Uint8Array
            let buffer;
            if (dataOrImage instanceof ArrayBuffer) {
                buffer = new Uint8Array(dataOrImage);
            }
            else {
                buffer = new Uint8Array(dataOrImage.buffer, dataOrImage.byteOffset, dataOrImage.byteLength);
            }
            // Try to create native frame if available
            if (native_1.native) {
                try {
                    this._native = native_1.native.createVideoFrame(Buffer.from(buffer), bufferInit.format, bufferInit.codedWidth, bufferInit.codedHeight);
                }
                catch (e) {
                    // Fall back to JS-only mode
                    this._native = null;
                }
            }
            // Buffer copy only needed as a fallback when there's no native frame
            this._buffer = this._native ? null : new Uint8Array(buffer);
            this._format = bufferInit.format;
            this._codedWidth = bufferInit.codedWidth;
            this._codedHeight = bufferInit.codedHeight;
            this._displayWidth = bufferInit.displayWidth ?? bufferInit.codedWidth;
            this._displayHeight = bufferInit.displayHeight ?? bufferInit.codedHeight;
            this._timestamp = bufferInit.timestamp;
            this._duration = bufferInit.duration ?? null;
            // Set default color space based on pixel format per WebCodecs spec
            // RGB formats default to sRGB, YUV formats default to BT.709
            const isRgbFormat = ['RGBA', 'RGBX', 'BGRA', 'BGRX'].includes(bufferInit.format);
            const defaultColorSpace = isRgbFormat
                ? { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'rgb', fullRange: true }
                : { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };
            this._colorSpace = new VideoColorSpace_1.VideoColorSpace({
                primaries: bufferInit.colorSpace?.primaries ?? defaultColorSpace.primaries,
                transfer: bufferInit.colorSpace?.transfer ?? defaultColorSpace.transfer,
                matrix: bufferInit.colorSpace?.matrix ?? defaultColorSpace.matrix,
                fullRange: bufferInit.colorSpace?.fullRange ?? defaultColorSpace.fullRange,
            });
            this._visibleRect = bufferInit.visibleRect
                ? new types_1.DOMRectReadOnly(bufferInit.visibleRect.x, bufferInit.visibleRect.y, bufferInit.visibleRect.width, bufferInit.visibleRect.height)
                : new types_1.DOMRectReadOnly(0, 0, bufferInit.codedWidth, bufferInit.codedHeight);
        }
    }
    /**
     * Wrap a decoder-owned native frame without copying (internal use only).
     * The native frame owns its AVFrame; the returned VideoFrame takes ownership.
     */
    static _adopt(nativeFrame, timestamp, duration) {
        const frame = Object.create(VideoFrame.prototype);
        frame._native = nativeFrame;
        frame._buffer = null;
        frame._closed = false;
        frame._format = nativeFrame.format || 'I420';
        frame._codedWidth = nativeFrame.width;
        frame._codedHeight = nativeFrame.height;
        frame._displayWidth = nativeFrame.width;
        frame._displayHeight = nativeFrame.height;
        frame._timestamp = timestamp;
        frame._duration = duration ?? null;
        frame._colorSpace = new VideoColorSpace_1.VideoColorSpace({
            primaries: 'bt709',
            transfer: 'bt709',
            matrix: 'bt709',
            fullRange: false,
        });
        frame._visibleRect = new types_1.DOMRectReadOnly(0, 0, nativeFrame.width, nativeFrame.height);
        return frame;
    }
    /**
     * Scale to new dimensions with FFmpeg's threaded scaler, preserving pixel
     * format and color space (internal use only).
     */
    _scale(width, height) {
        this._assertNotClosed();
        if (!this._native) {
            throw new types_1.DOMException('No native frame to scale', 'InvalidStateError');
        }
        const scaled = VideoFrame._adopt(this._native.scale(width, height), this._timestamp, this._duration ?? undefined);
        scaled._colorSpace = this._colorSpace;
        scaled._format = this._format;
        return scaled;
    }
    /**
     * Get the native frame handle (internal use only)
     */
    _getNative() {
        this._assertNotClosed();
        return this._native;
    }
    /**
     * Calculate the size in bytes needed to hold the frame data
     */
    allocationSize(options) {
        this._assertNotClosed();
        // Calculate size based on target format and dimensions
        const width = options?.rect?.width ?? this.codedWidth;
        const height = options?.rect?.height ?? this.codedHeight;
        const targetFormat = options?.format ?? this.format;
        return this._calculateFormatSize(targetFormat, width, height);
    }
    _calculateFormatSize(format, width, height) {
        switch (format) {
            case 'RGBA':
            case 'RGBX':
            case 'BGRA':
            case 'BGRX':
                return width * height * 4;
            case 'I420':
                return Math.floor(width * height * 1.5);
            case 'I420A':
                return width * height * 2;
            case 'I422':
                return width * height * 2;
            case 'I444':
                return width * height * 3;
            case 'NV12':
                return Math.floor(width * height * 1.5);
            default:
                return width * height * 4;
        }
    }
    /**
     * Copy the frame data to a destination buffer
     */
    async copyTo(destination, options) {
        this._assertNotClosed();
        let dest;
        if (destination instanceof ArrayBuffer) {
            dest = new Uint8Array(destination);
        }
        else {
            dest = new Uint8Array(destination.buffer, destination.byteOffset, destination.byteLength);
        }
        if (this._native) {
            this._native.copyTo(Buffer.from(dest.buffer, dest.byteOffset, dest.byteLength), options);
        }
        else if (this._buffer) {
            // Copy from stored buffer
            const size = Math.min(dest.byteLength, this._buffer.byteLength);
            dest.set(this._buffer.subarray(0, size));
        }
        // Return plane layouts based on format
        return this._getPlaneLayouts(options);
    }
    /**
     * Create a clone of this frame
     */
    clone() {
        this._assertNotClosed();
        return new VideoFrame(this);
    }
    /**
     * Close the frame and release resources
     */
    close() {
        if (!this._closed) {
            if (this._native) {
                this._native.close();
                this._native = null;
            }
            this._buffer = null;
            this._closed = true;
        }
    }
    _assertNotClosed() {
        if (this._closed) {
            throw new types_1.DOMException('VideoFrame is closed', 'InvalidStateError');
        }
    }
    _getPlaneLayouts(options) {
        const width = options?.rect?.width ?? this.codedWidth;
        const height = options?.rect?.height ?? this.codedHeight;
        const targetFormat = options?.format ?? this.format;
        switch (targetFormat) {
            case 'RGBA':
            case 'RGBX':
            case 'BGRA':
            case 'BGRX':
                return [{ offset: 0, stride: width * 4 }];
            case 'I420': {
                const ySize = width * height;
                const uvSize = Math.floor((width / 2) * (height / 2));
                return [
                    { offset: 0, stride: width },
                    { offset: ySize, stride: Math.floor(width / 2) },
                    { offset: ySize + uvSize, stride: Math.floor(width / 2) },
                ];
            }
            case 'I420A': {
                const ySize = width * height;
                const uvSize = Math.floor((width / 2) * (height / 2));
                return [
                    { offset: 0, stride: width },
                    { offset: ySize, stride: Math.floor(width / 2) },
                    { offset: ySize + uvSize, stride: Math.floor(width / 2) },
                    { offset: ySize + 2 * uvSize, stride: width },
                ];
            }
            case 'I422': {
                const ySize = width * height;
                const uvSize = Math.floor((width / 2) * height);
                return [
                    { offset: 0, stride: width },
                    { offset: ySize, stride: Math.floor(width / 2) },
                    { offset: ySize + uvSize, stride: Math.floor(width / 2) },
                ];
            }
            case 'I444': {
                const planeSize = width * height;
                return [
                    { offset: 0, stride: width },
                    { offset: planeSize, stride: width },
                    { offset: planeSize * 2, stride: width },
                ];
            }
            case 'NV12': {
                const ySize = width * height;
                return [
                    { offset: 0, stride: width },
                    { offset: ySize, stride: width },
                ];
            }
            default:
                return [{ offset: 0, stride: width * 4 }];
        }
    }
}
exports.VideoFrame = VideoFrame;
//# sourceMappingURL=VideoFrame.js.map