/** Loads the binding compiled by this package's install script. */

import path from 'path';

export type NativeVariant = 'dynamic' | 'static' | 'source';

let native: any;
let loadedVariant: NativeVariant | undefined;
try {
  native = require(path.join(__dirname, '..', 'build', 'Release', 'webcodecs_node.node'));
  loadedVariant = 'source';
} catch (cause) {
  const error = new Error(
    'node-webcodecs: the fork needs its local source build. Install FFmpeg development ' +
    'libraries and allow the package install script. ' + (cause as Error).message,
  );
  native = new Proxy({}, {
    get() {
      throw error;
    }
  });
}

/** Which binding variant is serving this process (undefined if load failed). */
export function getNativeVariant(): NativeVariant | undefined {
  return loadedVariant;
}

export { native };
