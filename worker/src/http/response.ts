export function badRequest(message: string): Response {
    return Response.json({ message }, { status: 400 });
}

export function created(body: unknown): Response {
    return Response.json(body, { status: 201 });
}

export function success(body: unknown): Response {
    return Response.json(body, { status: 200 });
}

export function notFound(message: string): Response {
    return Response.json({ message }, { status: 404 });
}

export function conflict(message: string): Response {
    return Response.json({ message }, { status: 409 });
}

export function unauthorized(): Response {
    return Response.json(
        { message: "missing or wrong bearer token: send Authorization: Bearer <token>" },
        { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
}

export function methodNotAllowed(): Response {
    return Response.json({ message: "method not allowed" }, { status: 405 });
}

export function serverError(): Response {
    return Response.json({ message: "unexpected server error" }, { status: 500 });
}
