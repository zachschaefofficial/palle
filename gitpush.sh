
#!/bin/bash

set -e

# Make sure we're in the repository root
cd "$(git rev-parse --show-toplevel)"

# Check for changes
if [ -z "$(git status --porcelain)" ]; then
    echo "Nothing to push."
    exit 0
fi

# Automatically increment patch version
python3 - <<'PY'
import re

path = "server/version.js"

with open(path, "r") as f:
    content = f.read()

match = re.search(r'(\d+)\.(\d+)\.(\d+)', content)

if not match:
    raise SystemExit("Could not find version number in version.js")

major, minor, patch = map(int, match.groups())
new_version = f"{major}.{minor}.{patch + 1}"

content = content[:match.start()] + new_version + content[match.end():]

with open(path, "w") as f:
    f.write(content)

print(f"Version updated: {new_version}")
PY

# Stage changes
git add -A

# Generate commit message from changed files
FILES=$(git diff --cached --name-only | head -5)
MESSAGE="${1:-Update: $(echo "$FILES" | tr '\n' ', ')}"

# Commit and push
git commit -m "$MESSAGE, version bump to $(python3 -c "import re; print(re.search(r'(\d+\.\d+\.\d+)', open('server/version.js').read()).group(1))")"
git push origin main

echo "Successfully pushed!"
