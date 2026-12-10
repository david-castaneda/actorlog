// Returns the parsed body, or undefined if it isn't valid JSON.
export async function readJson(request: Request): Promise<unknown> {
    try {
        return await request.json();
    } catch {
        return undefined;
    }
}
