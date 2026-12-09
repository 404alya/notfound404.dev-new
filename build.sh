#!/usr/bin/env bash
# Usage: ./build.sh source.c... [clang args] [--dev | --prod]
#   ./build.sh ./deps/htmc/htm.c main.c          development build (default)
#   ./build.sh ./deps/htmc/htm.c main.c --prod   production build (+ out/nginx.conf)
# --dev / --prod go to the generator, everything else to clang.
#
# First the site's CSS is compiled from css/site.css into build/tailwind.css
# by the standalone Tailwind CLI, which main.c then inlines on every page.
# The CLI is downloaded once into build/ and checked against the SHA-256 the
# Tailwind release publishes (sha256sums.txt); visitors never run Tailwind.

set -e

mode=()
cc_args=()
for arg in "$@"; do
    case $arg in
        --dev | --prod) mode=("$arg") ;;
        *) cc_args+=("$arg") ;;
    esac
done

tailwind_version=4.3.3
case "$(uname -s)-$(uname -m)" in
    Linux-x86_64)  tailwind_target=linux-x64   tailwind_sha256=dc61b3ac6b8c9ca874c0cc4c57b2409791a64c5540404ca5f5367360babc313a ;;
    Linux-aarch64) tailwind_target=linux-arm64 tailwind_sha256=55fd0b241214eff3de1e8ee4f22796662f2d2e7a49bcfca7477cfd0bac398195 ;;
    Darwin-arm64)  tailwind_target=macos-arm64 tailwind_sha256=cdf646702987a743464dff4d9c60fd4480d1c1e73dd819a9a67f1078815dce9d ;;
    Darwin-x86_64) tailwind_target=macos-x64   tailwind_sha256=7922e0953f2110c05976e3bf58f14e643d90427575e766b7d433f5f80cbee7e1 ;;
    *) echo "build.sh: no Tailwind CLI build for $(uname -s)-$(uname -m)" >&2; exit 1 ;;
esac
tailwind=build/tailwindcss-$tailwind_version-$tailwind_target

if [ ! -x "$tailwind" ]; then
    mkdir -p build
    curl -fL --retry 3 -o "$tailwind.part" \
        "https://github.com/tailwindlabs/tailwindcss/releases/download/v$tailwind_version/tailwindcss-$tailwind_target"
    if command -v sha256sum > /dev/null; then
        echo "$tailwind_sha256  $tailwind.part" | sha256sum -c -
    else
        echo "$tailwind_sha256  $tailwind.part" | shasum -a 256 -c -
    fi
    chmod +x "$tailwind.part"
    mv "$tailwind.part" "$tailwind"
fi

set -x
# Not --minify: it rounds numbers (line-height 1.3333333 to 1.33333), which
# moves .prose text by fractions of a pixel; unminified costs ~1 KB gzipped.
"$tailwind" -i css/site.css -o build/tailwind.css
clang -Wall -Wextra "${cc_args[@]}" -o output.o && ./output.o "${mode[@]}"
