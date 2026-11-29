export function shellHeaders(shell, platform, token, json = false) {
    const h = { [shell.shellHeader]: platform };
    if (json)
        h["Content-Type"] = "application/json";
    if (token) {
        h.Authorization = `Bearer ${token}`;
        if (shell.sendXAuthToken)
            h["x-auth-token"] = token;
    }
    return h;
}
/** fetch(`${apiUrl}${path}`) with the shell + auth headers. */
export async function shellFetch(shell, platform, path, init = {}) {
    const token = init.token !== undefined ? init.token : await shell.auth.getAccessToken().catch(() => null);
    const hasBody = init.body !== undefined;
    return fetch(`${shell.apiUrl}${path}`, {
        method: init.method ?? (hasBody ? "POST" : "GET"),
        headers: shellHeaders(shell, platform, token, hasBody),
        body: hasBody ? JSON.stringify(init.body) : undefined,
    });
}
