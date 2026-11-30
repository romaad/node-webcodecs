"use strict";
/** Loads the binding compiled by this package's install script. */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.native = void 0;
exports.getNativeVariant = getNativeVariant;
const path_1 = __importDefault(require("path"));
let native;
let loadedVariant;
try {
    exports.native = native = require(path_1.default.join(__dirname, '..', 'build', 'Release', 'webcodecs_node.node'));
    loadedVariant = 'source';
}
catch (cause) {
    const error = new Error('node-webcodecs: the fork needs its local source build. Install FFmpeg development ' +
        'libraries and allow the package install script. ' + cause.message);
    exports.native = native = new Proxy({}, {
        get() {
            throw error;
        }
    });
}
/** Which binding variant is serving this process (undefined if load failed). */
function getNativeVariant() {
    return loadedVariant;
}
//# sourceMappingURL=native.js.map