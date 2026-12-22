# Repo Conventions

## Issues Tracking

Issues need to be opened before working on any new feature or large change. An issue is opened before work begins, not afterward or while the pull request is being made.

Contributors may not work on issues that are not assigned to them. Work on an issue assigned to someone else requires communicating with the assignee first.

---

## Pull Requests

### Limits

Each contributor can have no more than 5 PRs open at a time. Opening more than that may result in PRs being closed without review.

### Reviews

Pull requests require at least one review from someone other than the author of the pull request.

### Linked Issues

Pull requests may not close issues that are not assigned to the author of the pull request. If an issue has additional assignees other than the author, then it is recommended to request reviews from co-assignees.

---

## Branches

### Feature Branches

All branches besides ```main``` and dev branches must follow the following format:

```  <layer>/<type>/<description> ```

* **layer**: "docs", "backend", "frontend", "middleware", "firmware"

* **type**: "fix", "feature", "perf", "chore"

* **description**: only lowercase letters, numbers, and hyphens; hyphens must not be leading, trailing, or consecutive (issue ticket numbers are not descriptions)

### Dev Branches

Changes made to a dev branch cannot be directly merged into 'main'. If a contributor wants to merge changes that have been made to a dev branch, then a feature branch needs to be made from the dev branch before opening a pull request from the feature branch.

---

## Commits

Each commit can only implement one change at a time. In other words, logical changes must be grouped into separate commits.

### Commit Messages

Commit messages must follow the following rules:

* In imperative present tense, no past tense, continuous present tense, or future tense 
(i.e. "Did ___", "Doing ___" "Will do ____" are examples of invalid commit messages). In other words, commit messages
must be written like a command or directive.

* First letter must be capitalized.

---

## Code Style

Code follows Google's style guides. C and C++ follow the [C++ Style Guide](https://google.github.io/styleguide/cppguide.html), TypeScript follows the [TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html), and shell scripts follow the [Shell Style Guide](https://google.github.io/styleguide/shellguide.html).

Formatters handle layout. Format C and C++ with `clang-format -i <files>`, which reads `.clang-format` at the repository root. Format TypeScript with `npm run format` in `frontend`, which reads that folder's `biome.json`.

Formatters do not rename anything, so names follow the guides by hand. In C++, for example, functions are `PascalCase`, class data members end in an underscore, and source files end in `.cc` and `.h`.

---

## Fork Contributions Prohibited

No pull requests made from a fork of the repository will be approved.
