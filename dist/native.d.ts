/** Loads the binding compiled by this package's install script. */
export type NativeVariant = 'dynamic' | 'static' | 'source';
declare let native: any;
/** Which binding variant is serving this process (undefined if load failed). */
export declare function getNativeVariant(): NativeVariant | undefined;
export { native };
//# sourceMappingURL=native.d.ts.map