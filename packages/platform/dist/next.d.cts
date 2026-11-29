import { Shell } from './shell.cjs';
import './config.cjs';

/** Server components / route handlers: is this request from the native store shell? False when headers() is unavailable. */
declare function isStoreShell(shell: Pick<Shell, "isShellRequest">): Promise<boolean>;

export { isStoreShell };
