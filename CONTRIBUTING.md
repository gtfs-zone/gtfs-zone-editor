# Contributing to edit.gtfs.zone

<!-- project-files:start -->
This Project welcomes contributions, suggestions, and feedback. All
contributions, suggestions, and feedback you submitted are accepted under the
[Project's license](./LICENSE.txt). You represent that if you do not own
copyright in the code that you have the authority to submit it under the
[Project's license](./LICENSE.txt). All feedback, suggestions, or contributions
are not confidential.

## Becoming a maintainer

Maintainers review and merge pull requests and decide on the direction of the
Project, as described in the [Governance document](./GOVERNANCE.md). Anyone
who contributes regularly through pull requests and shares the goal of simple,
reliable tools for transit operators can ask to become one, by opening an
issue or by writing to a maintainer listed in
[MAINTAINERS.md](./MAINTAINERS.md). The current maintainers decide by
consensus, and the new maintainer adds their name to MAINTAINERS.md in a pull
request.

Based on [GitHub's Minimum Viable Governance (MVG)](https://github.com/github/MVG).
Licensed under the [CC-BY 4.0 License](https://creativecommons.org/licenses/by/4.0/).
<!-- project-files:end -->

## Commit Message Guidelines

This project uses [Conventional Commits](https://www.conventionalcommits.org/) to automate versioning and changelog generation.

### Using Commitizen

Instead of `git commit`, use:

```bash
pnpm commit
```

This will prompt you to fill out the commit message following the conventional format. `git commit` also works, as long as the message is valid.

`cz` is the Python [Commitizen](https://commitizen-tools.github.io/commitizen/), not the npm package. Install it with:

```bash
pipx install commitizen
```

### Sign-off

Every commit is signed off (`git commit -s`), certifying the [Developer Certificate of Origin](https://developercertificate.org/) as in other OpenRail Association projects. To sign off commits already on a branch, run `git rebase --signoff main`.

### Commit Message Format

Each commit message consists of a **type**, an optional **scope**, and a **subject**:

```
<type>(<scope>): <subject>
```

#### Types

- `feat`: A new feature (triggers minor version bump)
- `fix`: A bug fix (triggers patch version bump)
- `docs`: Documentation only changes
- `style`: Changes that don't affect the meaning of the code (white-space, formatting, etc)
- `refactor`: A code change that neither fixes a bug nor adds a feature
- `perf`: A performance improvement
- `test`: Adding missing tests or correcting existing tests
- `build`: Changes that affect the build system or external dependencies
- `ci`: Changes to CI configuration files and scripts
- `chore`: Other changes that don't modify src or test files
- `revert`: Reverts a previous commit

#### Breaking Changes

Add `BREAKING CHANGE:` in the commit body or add `!` after the type/scope to trigger a major version bump:

```bash
feat!: remove support for old API
```

### Examples

```bash
feat(stop-view): add trip creation button
fix(gtfs-parser): handle null arrival times correctly
docs: update installation instructions
refactor(utils): simplify field component logic
```

## Versioning

Releases are made with [release-please](https://github.com/googleapis/release-please). On every push to `main` it opens or updates a release PR that bumps the version in `package.json` and `.release-please-manifest.json` from the Conventional Commits since the last release, and adds them to `CHANGELOG.md`.

Merging the release PR tags the release (`v0.51.0`). The tag push starts `.github/workflows/deploy.yml`, which deploys the app, and `.github/workflows/screenshots.yml`.

The deploy serves the release at https://edit.gtfs.zone and rebuilds the older releases of the last three minors from their tags under `/v/<version>/` (`scripts/build-site.sh`). To roll back, run the Deploy workflow by hand with an older tag:

```bash
gh workflow run deploy.yml -f tag=v0.51.0
```

Each pull request gets a preview, linked from a comment on it, that is removed when it closes.

## Development Workflow

1. Create a feature branch from `main`
2. Make your changes
3. Commit with `git commit -s` (see [Sign-off](#sign-off))
4. Push your branch and create a pull request
5. After merge to `main`, merge the release PR when ready to release

## Changing gtfs-zone-web-common

Modules shared with the other gtfs.zone apps live in [gtfs-zone-web-common](https://github.com/gtfs-zone/gtfs-zone-web-common) and are not edited here. A shared change is:

1. A commit in gtfs-zone-web-common
2. A new tag in gtfs-zone-web-common, pushed to GitHub
3. A bump of the `gtfs-zone-web-common` tag in `package.json` here (and in each other consumer), then `pnpm install`

Restart the dev server after the bump: Vite does not watch `node_modules`, so a running server can keep serving the old copy.

To try a web-common change here before tagging it, link a sibling checkout in place of the pinned tag:

```bash
pnpm common:local   # node_modules/gtfs-zone-web-common -> ../gtfs-zone-web-common
pnpm common:tag     # back to the pinned tag
```

Restart the dev server after each switch. While the link is local, edits in `../gtfs-zone-web-common/src` reload the page, and `pnpm build` and `git push` fail.

## Git Hooks

Hooks are defined in `.pre-commit-config.yaml` and run by [prek](https://github.com/j178/prek). Install them once per clone:

```bash
uv tool install prek
prek install
```

- **pre-commit**: Runs the repo's checks
- **commit-msg**: Validates commit message format using commitizen
- **pre-push**: Fails while gtfs-zone-web-common is linked locally (`pnpm common:local`)

If your commit message doesn't follow the conventional format, the commit will be rejected with a helpful error message.
