# Contributing

This is how the team moves work from the Jira backlog into `main`.

## 1. Pick a Jira issue

Every piece of work starts as a Jira issue in project **SHA** (for example `SHA-12`). Move it to **In Progress** and assign it to yourself.

## 2. Create a branch

Branch from the latest `main`, named after the Jira issue:

```
SHA-<number>-short-description
```

Examples: `SHA-12-login-api`, `SHA-27-intrusion-alerts`, `SHA-31-srs-update`.

```bash
git checkout main
git pull
git checkout -b SHA-12-login-api
```

Including the Jira key in the branch name lets the GitHub for Jira app link the branch, commits and PR to the issue automatically.

## 3. Commit

Start every commit message with the Jira key, then a short summary in the imperative:

```
SHA-12: add bcrypt password hashing
SHA-27: raise alert after 5 failed logins
SHA-31: docs: describe authentication requirements
```

Keep commits small and focused. Never commit secrets (passwords, keys, `.env` files).

## 4. Open a pull request

- Push your branch and open a PR into `main`.
- Put the Jira key in the PR title, for example `SHA-12: Login API`.
- Fill in the PR template, including how you tested the change.
- CI (lint + tests) must pass.

## 5. Review and merge

- At least **one approval** from another team member is required.
- The author merges after approval, using **Squash and merge**.
- Delete the branch after merging and move the Jira issue to **Done**.

## Definition of Done

- [ ] Code reviewed and approved
- [ ] CI passing
- [ ] Tests added or updated
- [ ] Documentation updated where needed
- [ ] Jira issue moved to Done

## Code style

- Python 3.11+, formatted and linted with `ruff`.
- Tests with `pytest` in the `tests/` folder.
