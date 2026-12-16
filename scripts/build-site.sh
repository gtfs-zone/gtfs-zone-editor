#!/bin/sh
# Builds the site that the deploy workflow uploads, into site/.
#
#   build-site.sh preview <base>   the checkout, built with base <base> (/edit-pr-12/)
#   build-site.sh production [tag] the release <tag> (default the newest) at the
#                                  root, and the kept releases under /v/<version>/
#
# Kept releases are the older release tags of the newest KEEP_MINORS minors,
# from FIRST_KEPT on. Each one is rebuilt from its tag, with that tag's
# toolchain and lockfile, so the deploy needs no store of past builds.
# Production also writes /versions.json, read by web-common's app shell.
set -eu

KEEP_MINORS=3
FIRST_KEPT=0.51.0
URL=https://edit.gtfs.zone
SITE=site

# .htaccess for Uberspace's Apache: the 404 page, revalidation for everything
# but Vite's content-hashed assets, which never change.
write_htaccess() {
  cat > "$1/.htaccess" <<EOF
ErrorDocument 404 ${2}404.html
Header set Cache-Control "no-cache"
<If "%{REQUEST_URI} =~ m#/assets/#">
  Header set Cache-Control "public, max-age=31536000, immutable"
</If>
EOF
}

# Builds tag $1 with base $2 into directory $3, in a worktree of its own.
build_tag() {
  tree=$(mktemp -d)
  echo "[build-site] building $1 with base $2"
  git worktree add -q --detach "$tree" "$1"
  (
    cd "$tree"
    mise trust .mise.toml
    mise install
    mise exec -- pnpm install --frozen-lockfile
    BASE_PATH="$2" mise exec -- pnpm build
  )
  mkdir -p "$(dirname "$3")"
  mv "$tree/dist" "$3"
  git worktree remove --force "$tree"
}

# Release tags, oldest first, without the v. Prereleases are left out.
releases() {
  git tag -l 'v*' | sed 's/^v//' | grep -Ev -- '-' | sort -V
}

# True when version $1 sorts before version $2.
older() {
  [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1)" = "$1" ]
}

rm -rf "$SITE"

case "${1:-}" in
  preview)
    base=${2:?usage: build-site.sh preview <base>}
    pnpm install --frozen-lockfile
    BASE_PATH="$base" pnpm build
    mv dist "$SITE"
    write_htaccess "$SITE" "$base"
    ;;

  production)
    tag=${2:-}
    if [ -z "$tag" ]; then
      tag=v$(releases | tail -1)
    fi
    root=${tag#v}
    if ! releases | grep -qx "$root"; then
      echo "[build-site] $tag is not a release tag" >&2
      exit 1
    fi

    minors=$(releases | while read -r v; do
      if older "$v" "$root"; then echo "$v"; fi
    done | cut -d. -f1,2 | sort -uV | tail -n "$KEEP_MINORS")
    kept=$(releases | while read -r v; do
      if ! older "$v" "$root" || older "$v" "$FIRST_KEPT"; then continue; fi
      if echo "$minors" | grep -qx "$(echo "$v" | cut -d. -f1,2)"; then echo "$v"; fi
    done)
    echo "[build-site] root $root, kept:" $kept

    build_tag "$tag" / "$SITE"
    entries=$(jq -nc --arg v "$root" --arg u "$URL/" '{version: $v, url: $u, track: "stable"}')
    for v in $(echo "$kept" | sort -rV); do
      build_tag "v$v" "/v/$v/" "$SITE/v/$v"
      entries="$entries
$(jq -nc --arg v "$v" --arg u "$URL/v/$v/" '{version: $v, url: $u}')"
    done
    printf '%s\n' "$entries" | jq -s '{versions: .}' > "$SITE/versions.json"
    write_htaccess "$SITE" /
    ;;

  *)
    echo "usage: build-site.sh preview <base> | production [tag]" >&2
    exit 1
    ;;
esac

echo "[build-site] built $SITE/"
