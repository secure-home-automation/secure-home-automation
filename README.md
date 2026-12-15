# Secure Home Automation System

A software engineering capstone project: a system for **remote control of home devices** with **encrypted communication**, **intrusion detection** and **user authentication**.

The focus of this project is on the software engineering process (requirements, design, agile workflow, testing and documentation), backed by a working prototype.

## Features (planned)

| Area | What it does |
| --- | --- |
| Remote device control | Turn lights, locks, cameras and other devices on/off and check their status from a web or mobile client |
| Encrypted communication | TLS for client to server traffic, encrypted and authenticated messages between server and devices |
| Intrusion detection | Detect suspicious events (repeated failed logins, unusual commands, sensor triggers) and raise alerts |
| User authentication | Secure login with hashed passwords, sessions/tokens, role-based access (owner, family member, guest) |

## Repository layout

```
docs/            SRS, design documents, sprint notes, test plans
src/secure_home/ Application source code (Python)
tests/           Automated tests (pytest)
.github/         Issue and PR templates, CI workflow
```

## How we work

- **Backlog and sprints:** Jira, project key `SHA` (for example `SHA-12`). GitHub is used for code and reviews only.
- **Branches:** `SHA-<issue number>-short-description`, for example `SHA-12-login-api`.
- **Commits:** start with the Jira key, for example `SHA-12: add password hashing`.
- **Pull requests:** every change goes through a PR into `main` and needs one approving review.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow.

## Getting started

```bash
git clone https://github.com/secure-home-automation/secure-home-automation.git
cd secure-home-automation
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
pytest
```

## Documentation

| Document | Location |
| --- | --- |
| Software Requirements Specification | [docs/requirements/SRS.md](docs/requirements/SRS.md) |
| System design | [docs/design/design.md](docs/design/design.md) |
| Sprint notes | [docs/sprints/](docs/sprints/) |
| Test plan | [docs/testing/test-plan.md](docs/testing/test-plan.md) |

## Team

| Name | Role |
| --- | --- |
| _TBD_ | Scrum Master |
| _TBD_ | Product Owner |
| _TBD_ | Developer |
| _TBD_ | Developer |
