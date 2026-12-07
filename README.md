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
