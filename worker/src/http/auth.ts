// Fails closed: if the secret isn't set, every request is rejected.
export function hasValidToken(request: Request, token: string | undefined): boolean {
    if (!token) {
        return false;
    }
    const encoder = new TextEncoder();
    const given = encoder.encode(request.headers.get("Authorization") ?? "");
    const expected = encoder.encode(`Bearer ${token}`);
    return given.byteLength === expected.byteLength && crypto.subtle.timingSafeEqual(given, expected);
}
