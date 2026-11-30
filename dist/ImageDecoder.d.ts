/**
 * ImageDecoder - Decodes still images to VideoFrame
 * Implements the W3C WebCodecs ImageDecoder interface
 */
import { VideoFrame } from './VideoFrame';
import { BufferSource } from './types';
export interface ImageDecodeResult {
    image: VideoFrame;
    complete: boolean;
}
export interface ImageDecodeOptions {
    frameIndex?: number;
    completeFramesOnly?: boolean;
}
export interface ImageDecoderInit {
    data: BufferSource | ReadableStream<BufferSource>;
    type: string;
    colorSpaceConversion?: 'default' | 'none';
    desiredWidth?: number;
    desiredHeight?: number;
    preferAnimation?: boolean;
}
export declare class ImageDecoder {
    private _native;
    private _type;
    private _complete;
    private _closed;
    private _completedPromise;
    private _completedResolve;
    private _completedReject;
    private _streamReader?;
    /**
     * Check if a MIME type is supported for decoding
     */
    static isTypeSupported(type: string): Promise<boolean>;
    constructor(init: ImageDecoderInit);
    /**
     * Handle ReadableStream input by reading all chunks and concatenating them
     */
    private _handleReadableStream;
    /**
     * Initialize the native decoder with buffer data
     */
    private _initNative;
    /**
     * Whether all image data has been received
     */
    get complete(): boolean;
    /**
     * Promise that resolves when complete becomes true
     */
    get completed(): Promise<void>;
    /**
     * The MIME type of the image
     */
    get type(): string;
    /**
     * Decode an image frame
     */
    decode(options?: ImageDecodeOptions): Promise<ImageDecodeResult>;
    /**
     * Reset the decoder state
     */
    reset(): void;
    /**
     * Close the decoder and release resources
     */
    close(): void;
}
//# sourceMappingURL=ImageDecoder.d.ts.map