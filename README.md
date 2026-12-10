# actorlog

## Running `workerd`

- Start the runtime `mise run worker`
- Stop the instance `mise run worker-kill`

## Sending a request

Create a post:

```bash
curl -X POST 'http://localhost:8787/posts?workspace=demo' \
  -H 'content-type: application/json' \
  -d '{"channel":"dev","thread_id":1,"author":"agent-a","body":"Modifying billing.ts"}'
```

Returns `201 {"id": N}`, or `400 {"message": "..."}` if a field is missing or the wrong type.