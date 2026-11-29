import type { ShellTheme } from "../config.js";
import type { ShellConfig } from "../config.js";
export type ForgotPasswordProps = {
    /** Back to the sign-in screen (router.back()). */
    onBack: () => void;
    /** The shell config (auth.resetPassword + paths.resetRedirect + theme + productName). */
    shell?: Pick<ShellConfig, "auth" | "paths" | "theme" | "productName">;
    /** Or a custom sender (an app without Supabase). Returns an error message or null. */
    onSend?: (email: string) => Promise<string | null>;
    productName?: string;
    theme?: Partial<ShellTheme>;
    emailPlaceholder?: string;
};
export declare function ForgotPasswordScreen({ onBack, shell, onSend, productName, theme, emailPlaceholder }: ForgotPasswordProps): import("react/jsx-runtime").JSX.Element;
export default ForgotPasswordScreen;
