# AI usage

| Tool | Used for |
|---|---|
| Claude (Anthropic) | Building the original frontend |
| Claude Code (Anthropic) | Frontend changes, most of the backend, the Python ingestion and training code, tests, deployment files and first drafts of these documents. It also ran the training, evaluation and load test |
| Qwen2.5-7B-Instruct | Writing the training question and answer pairs (on Kaggle) |
| Qwen2.5-1.5B-Instruct | The base model; also drafts examples when files are uploaded |

## Reviewed or changed by me

- Chose the setup: Colima instead of Docker Desktop, and Kaggle for training the shared model.
- Tested chat as the organisation admin, including answers with sources and questions that were declined.
- Uploaded my own files and checked how they were processed and answered.
- Added two training examples by hand.
- Started a Quick training run, compared it with the published version and left it unpublished because
  it failed the quality check.
