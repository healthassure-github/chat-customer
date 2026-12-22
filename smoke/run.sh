#!/usr/bin/env bash
set -euo pipefail

package_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) throw Error("Node.js 22+ is required")'
command -v firebase >/dev/null || { echo "Install Firebase CLI before running the smoke test." >&2; exit 1; }

work_dir=$(mktemp -d "${TMPDIR:-/tmp}/ha-chat-smoke.XXXXXXXX")
trap 'rm -rf "$work_dir"' EXIT
mkdir -p "$work_dir/package" "$work_dir/consumer"
cp -R "$package_dir/src" "$work_dir/package/"
cp "$package_dir/"{package.json,vite.config.js,postcss.config.cjs,tailwind.config.js} "$work_dir/package/"
cp "$package_dir/smoke/"{firebase.json,firestore.rules,database.rules.json,fixture-server.mjs,index.html,main.jsx} "$work_dir/consumer/"
export GCLOUD_PROJECT=demo-chat-package-smoke
export XDG_CONFIG_HOME="$work_dir/config"
for key in GOOGLE_APPLICATION_CREDENTIALS GOOGLE_CLOUD_PROJECT FIREBASE_CONFIG FIREBASE_TOKEN; do
  unset "$key"
done

cd "$work_dir/package"
# Match the host's Firebase SDK while preserving the package's published peer range.
npm install --no-save --no-audit --no-fund firebase@11.10.0 react@19.2.3 react-dom@19.2.3
npm run build
npm pack --ignore-scripts --pack-destination "$work_dir"
tarballs=("$work_dir"/*.tgz)
test "${#tarballs[@]}" -eq 1 && test -f "${tarballs[0]}"
tarball=${tarballs[0]##*/}

cd "$work_dir/consumer"
printf '%s\n' '{"name":"chat-customer-smoke","private":true,"type":"module"}' > package.json
npm install --no-audit --no-fund "../$tarball" firebase@11.10.0 react@19.2.3 react-dom@19.2.3 vite@6.3.5
./node_modules/.bin/vite build
firebase emulators:exec --project "$GCLOUD_PROJECT" --only auth,firestore,database --config firebase.json 'node fixture-server.mjs'
