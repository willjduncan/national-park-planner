#!/usr/bin/env bash
# Runs the API on http://localhost:7071 (`npm run api`). Needs the .NET 10 SDK and
# Azure Functions Core Tools: npm install -g azure-functions-core-tools@4
set -euo pipefail
cd "$(dirname "$0")/.."

has_net10() { "$1" --list-sdks 2>/dev/null | grep -q '^10\.'; }

# On Macs that have had an Intel .NET, `dotnet` can still be the old one.
if ! has_net10 dotnet && has_net10 /usr/local/share/dotnet/dotnet; then
  export DOTNET_ROOT=/usr/local/share/dotnet
  export PATH="$DOTNET_ROOT:$PATH"
fi
has_net10 dotnet || { echo "✖ The .NET 10 SDK isn't installed. Get it from https://dotnet.microsoft.com/download" >&2; exit 1; }

# npm's global tools aren't always on the PATH.
command -v func >/dev/null || PATH="$PATH:$(npm prefix -g)/bin"
command -v func >/dev/null || { echo "✖ Azure Functions Core Tools isn't installed. Run: npm install -g azure-functions-core-tools@4" >&2; exit 1; }

npm run content
cd api/src/Api
dotnet build -o bin/output
cd bin/output
exec func start --port 7071 --no-build
