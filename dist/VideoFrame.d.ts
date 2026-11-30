/**
 * VideoFrame - Represents a single frame of video
 * Implements the W3C WebCodecs VideoFrame interface
 */
import { VideoColorSpace, VideoColorSpaceInit } from './VideoColorSpace';
import { BufferSource, DOMRectReadOnly } from './types';
export type VideoPixelFormat = 'I420' | 'I420A' | 'I422' | 'I444' | 'NV12' | 'RGBA' | 'RGBX' | 'BGRA' | 'BGRX';
export interface PlaneLayout {
    offset: number;
    stride: number;
}
export interface VideoFrameInit {
    timestamp: number;
    duration?: number;
    format?: VideoPixelFormat;
    codedWidth?: number;
    codedHeight?: number;
    displayWidth?: number;
    displayHeight?: number;
    visibleRect?: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    colorSpace?: VideoColorSpaceInit;
}
export interface VideoFrameBufferInit extends VideoFrameInit {
    format: VideoPixelFormat;
    codedWidth: number;
    codedHeight: number;
}
export interface VideoFrameCopyToOptions {
    rect?: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    layout?: PlaneLayout[];
    format?: VideoPixelFormat;
}
export declare class VideoFrame {
    private _native;
    private _closed;
    private _buffer;
    private _format;
    private _codedWidth;
    private _codedHeight;
    private _displayWidth;
    private _displayHeight;
    private _timestamp;
    private _duration;
    private _colorSpace;
    private _visibleRect;
    get format(): VideoPixelFormat | null;
    get codedWidth(): number;
    get codedHeight(): number;
    get displayWidth(): number;
    get displayHeight(): number;
    get timestamp(): number;
    get duration(): number | null;
    get colorSpace(): VideoColorSpace;
    get visibleRect(): DOMRectReadOnly | null;
    constructor(data: BufferSource, init: VideoFrameBufferInit);
    constructor(image: VideoFrame, init?: VideoFrameInit);
    /**
     * Wrap a decoder-owned native frame without copying (internal use only).
     * The native frame owns its AVFrame; the returned VideoFrame takes ownership.
     */
    static _adopt(nativeFrame: any, timestamp: number, duration?: number): VideoFrame;
    /**
     * Scale to new dimensions with FFmpeg's threaded scaler, preserving pixel
     * format and color space (internal use only).
     */
    _scale(width: number, height: number): VideoFrame;
    /**
     * Get the native frame handle (internal use only)
     */
    _getNative(): any;
    /**
     * Calculate the size in bytes needed to hold the frame data
     */
    allocationSize(options?: VideoFrameCopyToOptions): number;
    private _calculateFormatSize;
    /**
     * Copy the frame data to a destination buffer
     */
    copyTo(destination: BufferSource, options?: VideoFrameCopyToOptions): Promise<PlaneLayout[]>;
    /**
     * Create a clone of this frame
     */
    clone(): VideoFrame;
    /**
     * Close the frame and release resources
     */
    close(): void;
    private _assertNotClosed;
    private _getPlaneLayouts;
}
//# sourceMappingURL=VideoFrame.d.ts.map