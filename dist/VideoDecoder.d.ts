/**
 * VideoDecoder - Decodes encoded video data to VideoFrame
 * Implements the W3C WebCodecs VideoDecoder interface
 */
import { VideoFrame } from './VideoFrame';
import { EncodedVideoChunk } from './EncodedVideoChunk';
import { CodecState, DOMException, BufferSource } from './types';
export interface VideoDecoderConfig {
    codec: string;
    codedWidth?: number;
    codedHeight?: number;
    displayAspectWidth?: number;
    displayAspectHeight?: number;
    colorSpace?: {
        primaries?: string;
        transfer?: string;
        matrix?: string;
        fullRange?: boolean;
    };
    hardwareAcceleration?: 'no-preference' | 'prefer-hardware' | 'prefer-software';
    optimizeForLatency?: boolean;
    description?: BufferSource;
    /**
     * Use async (non-blocking) decoder. Defaults to true.
     * Set to false to use synchronous decoder (blocks event loop during decoding).
     */
    useWorkerThread?: boolean;
}
export interface VideoDecoderInit {
    output: (frame: VideoFrame) => void;
    error: (error: DOMException) => void;
}
export interface VideoDecoderSupport {
    supported: boolean;
    config: VideoDecoderConfig;
}
export declare class VideoDecoder {
    private _native;
    private _state;
    private _outputCallback;
    private _errorCallback;
    private _decodeQueueSize;
    private _pendingCallbacks;
    private _config;
    private _listeners;
    private _useAsync;
    private _nativeCreated;
    private _ondequeue;
    static isConfigSupported(config: VideoDecoderConfig): Promise<VideoDecoderSupport>;
    constructor(init: VideoDecoderInit);
    get state(): CodecState;
    get decodeQueueSize(): number;
    /**
     * Event handler for dequeue events
     */
    get ondequeue(): ((event: Event) => void) | null;
    set ondequeue(handler: ((event: Event) => void) | null);
    /**
     * Minimal EventTarget-style API for 'dequeue' events.
     * Enables compatibility with MediaBunny and browser WebCodecs code.
     */
    addEventListener(type: string, listener: () => void, options?: {
        once?: boolean;
    }): void;
    removeEventListener(type: string, listener: () => void): void;
    private _dispatchEvent;
    configure(config: VideoDecoderConfig): void;
    decode(chunk: EncodedVideoChunk): void;
    flush(): Promise<void>;
    reset(): void;
    close(): void;
    private _onFrame;
    private _onError;
}
//# sourceMappingURL=VideoDecoder.d.ts.map