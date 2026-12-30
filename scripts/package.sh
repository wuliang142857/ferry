#!/bin/sh
set -eu

version=$(node -p "require('./package.json').version")
revision=$(git rev-parse --verify HEAD)
if [ -n "$(git status --porcelain --untracked-files=normal)" ]; then
    echo "Commit or set aside local changes before packaging a revision." >&2
    exit 1
fi
output=build/release
rm -rf "$output"
mkdir -p "$output"
printf 'Ferry v%s\nFerry Downloads v%s\nGit %s\n' "$version" "$version" "$revision" > "$output/SOURCE.txt"

for os in darwin linux windows; do
    for arch in amd64 arm64; do
        binary=build/client/ferry-$os-$arch
        if [ "$os" = windows ]; then binary="$binary.exe"; fi
        test -s "$binary"
        zip -q -j -X "$output/ferry-v$version-$os-$arch.zip" "$binary" LICENSE NOTICE THIRD_PARTY_NOTICES
    done
done
for browser in chrome firefox; do
    archive="$output/ferry-downloads-v$version-$browser.zip"
    cp "build/extensions/ferry-$browser.zip" "$archive"
    actual=$(unzip -p "$archive" manifest.json | node -p "JSON.parse(require('fs').readFileSync(0, 'utf8')).version")
    if [ "$actual" != "$version" ]; then
        echo "$browser manifest version $actual does not match $version." >&2
        exit 1
    fi
done

# Run the actual packaged executable on the host platform.
host=$(go env GOOS)-$(go env GOARCH)
name=ferry-$host
case "$host" in windows-*) name=$name.exe ;; esac
unzip -q "$output/ferry-v$version-$host.zip" "$name" -d "$output"
test "$("$output/$name" --version)" = "Ferry v$version"
help=$("$output/$name" -help 2>&1)
printf '%s\n' "$help" | grep -q -- '-worker'
rm "$output/$name"

cd "$output"
for file in *.zip; do
    unzip -tq "$file"
    for notice in LICENSE NOTICE; do
        unzip -p "$file" "$notice" | cmp - "../../$notice"
    done
done
shasum -a 256 *.zip SOURCE.txt > SHA256SUMS
shasum -a 256 -c SHA256SUMS
