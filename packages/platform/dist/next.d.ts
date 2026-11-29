import { Shell } from './shell.js';
import './config.js';

/** Server components / route handlers: is this request from the native store shell? False when headers() is unavailable. */
declare function isStoreShell(shell: Pick<Shell, "isShellRequest">): Promise<boolean>;

export { isStoreShell };
