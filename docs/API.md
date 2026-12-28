# API

JSON over HTTP with a session cookie. Field names and shapes are defined in [frontend/src/types/api.ts](../frontend/src/types/api.ts), which both sides compile against.

Errors: `{"error": {"code", "message", "request_id"}}`. Every response carries `X-Request-Id`.

| Method | Path | Who |
|---|---|---|
| GET | `/api/admin/usage` | Admin; platform paths: platform team |
| GET | `/api/admin/customers` | Admin; platform paths: platform team |
| GET | `/api/admin/platform/training` | Admin; platform paths: platform team |
| GET | `/api/admin/activity` | Admin; platform paths: platform team |
| GET | `/api/messages/:id/trace` | Admin; platform paths: platform team |
| GET | `/api/feedback` | Admin; platform paths: platform team |
| POST | `/api/feedback/:id/to-example` | Admin; platform paths: platform team |
| GET | `/api/conversations` | Any user |
| POST | `/api/conversations` | Any user |
| GET | `/api/conversations/:id` | Any user |
| POST | `/api/conversations/:id/messages` | Any user |
| POST | `/api/messages/:id/feedback` | Any user |
| GET | `/api/datasets` | Customer admin |
| POST | `/api/datasets` | Customer admin |
| GET | `/api/datasets/:id` | Customer admin |
| GET | `/api/datasets/:id/versions` | Customer admin |
| POST | `/api/datasets/:id/files` | Customer admin |
| GET | `/api/datasets/:id/examples` | Customer admin |
| POST | `/api/datasets/:id/examples` | Customer admin |
| PATCH | `/api/examples/:id` | Customer admin |
| GET | `/api/files/:id/content` | View: anyone with access; delete: admin |
| GET | `/api/files/:id/view` | View: anyone with access; delete: admin |
| GET | `/api/files/:id/raw` | View: anyone with access; delete: admin |
| GET | `/api/files/:id/delete-impact` | View: anyone with access; delete: admin |
| DELETE | `/api/files/:id` | View: anyone with access; delete: admin |
| GET | `/api/demo-users` | Anyone (sign-in) |
| POST | `/api/session` | Anyone: `{email, password}` |
| POST | `/api/session/password` | Signed in: `{current, next}` |
| DELETE | `/api/session` | Anyone (sign-in) |
| GET | `/api/me` | Anyone (sign-in) |
| GET | `/api/training-estimate` | Admin (GET /models: any user) |
| GET | `/api/training-jobs` | Admin (GET /models: any user) |
| POST | `/api/training-jobs` | Admin (GET /models: any user) |
| GET | `/api/training-jobs/:id` | Admin (GET /models: any user) |
| POST | `/api/training-jobs/:id/cancel` | Admin (GET /models: any user) |
| POST | `/api/training-jobs/:id/resume` | Admin (GET /models: any user) |
| GET | `/api/models` | Admin (GET /models: any user) |
| GET | `/api/models/:id/comparison` | Admin (GET /models: any user) |
| POST | `/api/models/:id/publish` | Admin (GET /models: any user) |
| POST | `/api/models/:id/retire` | Admin (GET /models: any user) |

## Samples

Start training (send an `Idempotency-Key` header):

```http
POST /api/training-jobs
Idempotency-Key: 7c1e
{"dataset_id":"ds_org01_library","dataset_version":1,"preset":"quick","settings":{}}

200 {"id":"job_…","name":"org01-esg-v1","status":"queued","progress":0,…}
```

Ask a question (server-sent events):

```http
POST /api/conversations/{id}/messages
{"content":"By when must monthly ESG data be entered?"}

data: {"type":"stage","stage":"writing"}
data: {"type":"token","text":"Monthly "}
data: {"type":"done","message":{"status":"answered","model_version":"esg-shared-v2",
  "content":"Monthly ESG data must be entered by the 7th working day of the following month. [1]",
  "sources":[{"id":1,"file":"ESG_Data_Collection_SOP.pdf","page":2,"quote":"…","open_url":"/api/files/f_…/view?page=2","checked":true}]}}
```
