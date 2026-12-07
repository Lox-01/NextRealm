# NextRealm

## Getting started

- ui layer
  - install nodejs
  - `yarn install`
  - If yarn is not found, run `npm install -g yarn` then run `yarn install`
  - `yarn run build` (or `yarn run watch` during development)
- python
  - Create a Python virtual environment then install the Pip dependencies.

    ```sh
    python3 -m venv .venv
    source .venv/bin/activate
    pip install -r requirements.txt
    ```

    ```ps1
    python -m venv .venv
    .venv/Scripts/Activate.ps1
    pip install -r requirements.txt
    ```

  - Start the server with `python main.py` (serves on `http://localhost:6052`).
- tests
  - Backend: `python -m unittest discover -s tests -v`
  - Frontend: `yarn test:unit` (or `yarn test:coverage`)

  - Make sure you have the Python extension installed in VS Code. You can find it in the Extensions Marketplace.
  - Open the Command Palette (Ctrl+Shift+P or Cmd+Shift+P on macOS) and type Python: Select Interpreter
  - vscode debugger "Python Debugger: Current File".

## Project Conventions

### Branch Names
Branch off `master` using `<type>/<kebab-case-summary>`:
- `feat/<name>` — new gameplay or UI features (e.g. `feat/hud-minimap`)
- `fix/<name>` — bug or security fixes (e.g. `fix/socket-auth`)
- `docs/<name>` — documentation-only updates
- `refactor/<name>` — internal code cleanup with no behavior change
- `test/<name>` — test additions or fixes
- `chore/<name>` — dependency, build, or tooling updates

### Commit Messages
Follow [Conventional Commits](https://www.conventionalcommits.org/):
`<type>(<optional-scope>): <imperative lowercase summary>`
- Types: `feat`, `fix`, `docs`, `refactor`, `test`, `style`, `build`, `chore`
- Keep the subject line under 72 characters without a trailing period (e.g. `feat(hud): integrate minimap and target frame`).
- Add `!` after the type/scope (e.g. `feat(auth)!: require passwords on login`) for breaking changes.

### Version Numbers
Follow [Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`) and tag releases as `vMAJOR.MINOR.PATCH` (keeping `version` in `package.json` in sync):
- **MAJOR** (`2.0.0`): breaking protocol, save-format, or API changes
- **MINOR** (`1.1.0`): backward-compatible new features
- **PATCH** (`1.0.1`): backward-compatible bug fixes or dependency patches
- Pre-releases use `-alpha.N`, `-beta.N`, or `-rc.N` (e.g. `v1.1.0-alpha.1`).

### Pre-Commit Checks
Before committing or merging into `master`, verify:
1. `yarn run build` (`tsc && vite build` passes cleanly)
2. `yarn test:unit` (Vitest suite passes)
3. `python -m unittest discover -s tests -v` (Python test suite passes)

