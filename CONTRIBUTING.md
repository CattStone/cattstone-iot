# Repo Conventions

## Issues Tracking

Issues need to be opened before working on any new feature or large change. Open the issue before you start work, not afterward or while making the pull request.

Do not work on an issue that is not assigned to you. If you want to work on an issue assigned to someone else, communicate with the assignee first and get their agreement before starting.

---

## Pull Requests

### PR Reviews

Pull requests require at least one review from someone other than the author of the pull request.

### Linked Issues

Pull requests may not close issues that are not assigned to the author of the pull request. If an issue has additional assignees other than the author, then it is recommended to request reviews from co-assignees.

---

## Branches

### Feature Branches

All branches besides ```main``` and dev branches must follow the following format:

```  <layer>/<feature-type>/<dev-name>/<feature>/<sub-feature>  ```

* **layer**: "documentation", "backend", "frontend", "middleware", "firmware"

* **feature-type**: "bug-fix", "feature", "hotfix", "optimization", "task"

* **dev-name**: only lowercase letters

* **feature**: only lowercase letters and hyphens

* **sub-feature**: only lowercase letters and hyphens

### Dev Branches

Changes made to a dev branch cannot be directly merged into 'main'. A feature branch must be created from a dev branch
before opening a pull request from the feature branch. Dev branches can only be pushed to by the owner of the dev branch.

---

## Commits

Each commit can only implement one change at a time. In other words, logical changes must be grouped into separate commits.

### Commit Messages

Commit messages must follow the following rules:

* In _imperative present tense_, no past tense, continuous present tense, or future tense 
(i.e. "Did ___", "Doing ___" "Will do ____" are examples of invalid commit messages). In other words, commit messages
must be written like a command or directive.

* First letter must be _capitalized_.

---

## Code Style

Code follows Google's style guides. C and C++ follow the [C++ Style Guide](https://google.github.io/styleguide/cppguide.html), TypeScript follows the [TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html), and shell scripts follow the [Shell Style Guide](https://google.github.io/styleguide/shellguide.html).

Formatters handle layout. Format C and C++ with `clang-format -i <files>`, which reads `.clang-format` at the repository root. Format TypeScript with `npm run format` in `frontend/mitty-dashboard`, which reads that folder's `.prettierrc`.

Formatters do not rename anything, so names follow the guides by hand. In C++, for example, functions are `PascalCase`, class data members end in an underscore, and source files end in `.cc` and `.h`.

---

## Fork Contributions Prohibited

No pull requests made from a fork of the repository will be approved.
